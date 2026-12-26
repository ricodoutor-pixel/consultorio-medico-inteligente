// Supabase de mentira com as funções SQL de verdade: atende as mesmas rotas para o aplicativo Android e para a página,
// sobre um banco descartável. Só escuta em 127.0.0.1 e aceita qualquer token: nunca use fora de testes.
//   node local-server.mjs [porta]      e depois, no aplicativo: MIRROR_TEST_URL=http://127.0.0.1:<porta>
import http from "node:http";
import { pathToFileURL } from "node:url";
import { openTestDatabase } from "./db.mjs";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "*, authorization, apikey, content-type, x-client-info, prefer, accept-profile, content-profile, x-supabase-api-version",
  "access-control-allow-methods": "*",
};

const part = value => Buffer.from(JSON.stringify(value)).toString("base64url");
const tokenFor = who => `${part({ alg: "none", typ: "JWT" })}.${part({ sub: who.sub, session_id: who.login, role: "authenticated", aud: "authenticated", exp: Math.floor(Date.now() / 1000) + 3600 })}.teste`;

function whoIs(authorization = "") {
  try {
    const { sub, session_id } = JSON.parse(Buffer.from(authorization.split(".")[1], "base64url").toString());
    return sub ? { sub, login: session_id } : null;
  } catch { return null; }
}

async function readBody(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const text = Buffer.concat(chunks).toString();
  return text ? JSON.parse(text) : {};
}

export async function startLocalServer(port = 0) {
  const db = await openTestDatabase();
  const users = new Map();

  /** Conta de teste já com login, no formato que o supabase-js guarda no navegador. */
  async function account(options = { doctor: true }) {
    const who = await db.person(options);
    const user = { id: who.sub, aud: "authenticated", role: "authenticated", email: `pessoa-${who.sub.slice(0, 6)}@exemplo.test`, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() };
    users.set(who.sub, user);
    return { who, session: { access_token: tokenFor(who), refresh_token: "teste", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user } };
  }

  async function handle(request) {
    const { pathname } = new URL(request.url, "http://local");
    const who = whoIs(request.headers.authorization);
    if (request.method === "OPTIONS") return [204];
    if (pathname === "/teste/sessao") {
      const { who: doctor } = await account();
      return [200, await db.rpc(doctor, "phone_mirror_create")];
    }
    const rpc = pathname.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/)?.[1];
    if (rpc?.startsWith("phone_mirror_")) {
      try {
        return [200, await db.rpc(who, rpc, await readBody(request))];
      } catch (error) {
        if (error.code === "42883") return [404, { code: "PGRST202", message: error.message }];
        return [400, { code: error.code, message: error.message }];
      }
    }
    if (rpc === "has_role") return [200, false];
    if (pathname === "/auth/v1/user") {
      const { rowCount } = who ? await db.pool.query("SELECT 1 FROM auth.sessions WHERE id = $1", [who.login]) : { rowCount: 0 };
      return rowCount ? [200, users.get(who.sub)] : [403, { code: 403, error_code: "session_not_found", msg: "Session not found" }];
    }
    if (pathname === "/auth/v1/logout") {
      if (who) await db.pool.query("DELETE FROM auth.sessions WHERE id = $1", [who.login]);
      return [204];
    }
    // O resto do site só precisa de respostas vazias para abrir.
    return [200, rpc || pathname.startsWith("/functions/") ? null : []];
  }

  const server = http.createServer(async (request, response) => {
    const [status, body] = await handle(request).catch(error => [500, { message: String(error) }]);
    response.writeHead(status, { ...CORS, "content-type": "application/json" });
    response.end(status === 204 ? undefined : JSON.stringify(body));
  });
  await new Promise(resolve => server.listen(port, "127.0.0.1", resolve));
  return {
    db, account,
    url: `http://127.0.0.1:${server.address().port}`,
    /** Derruba as conexões abertas; quem ainda alcança o servidor abre outra. */
    drop: () => server.closeAllConnections(),
    async close() {
      server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
      await db.close();
    },
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const local = await startLocalServer(Number(process.argv[2]) || 0);
  console.log(`Servidor de teste em ${local.url}`);
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => local.close().then(() => process.exit(0)));
}
