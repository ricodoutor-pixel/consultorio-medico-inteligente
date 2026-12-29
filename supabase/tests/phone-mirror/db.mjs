// Banco descartável por arquivo de teste. Dependência: o pacote "pg", fora do projeto para não mexer nos lockfiles.
//   MIRROR_TEST_DEPS = pasta com node_modules/pg      MIRROR_TEST_PG = postgres://postgres@127.0.0.1:55460/postgres
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));
const pg = createRequire(path.join(process.env.MIRROR_TEST_DEPS || process.cwd(), "package.json"))("pg");
const ADMIN_URL = process.env.MIRROR_TEST_PG || "postgres://postgres@127.0.0.1:55460/postgres";
/** Na ordem em que vão para o banco. MIRROR_TEST_MIGRATIONS=1 usa só a primeira: o site novo antes de o banco oficial mudar. */
export const MIGRATION = ["20261224200000_phone_mirror", "20261227220000_phone_mirror_reconnect", "20261228120000_brisa_no_celular", "20261229120000_phone_locate"]
  .slice(0, Number(process.env.MIRROR_TEST_MIGRATIONS ?? 4))
  .map(name => readFileSync(path.join(here, `../../migrations/${name}.sql`), "utf8")).join("\n");
export const SERVICE = { service: true };
const STUB = readFileSync(path.join(here, "supabase-stub.sql"), "utf8");

export async function openTestDatabase() {
  const name = `mirror_${randomUUID().slice(0, 8)}`;
  const admin = new pg.Client(ADMIN_URL);
  await admin.connect();
  await admin.query(`CREATE DATABASE ${name}`);
  const pool = new pg.Pool({ connectionString: ADMIN_URL.replace(/\/[^/]*$/, `/${name}`), max: 24 });
  // Os papéis são do servidor inteiro: dois arquivos de teste criando ao mesmo tempo colidem sem esta trava.
  await admin.query("SELECT pg_advisory_lock(7265)");
  await pool.query(STUB);
  await admin.query("SELECT pg_advisory_unlock(7265)");
  await pool.query(MIGRATION);

  /** Chama uma função como o PostgREST faria: papel e JWT só dentro da transação. SERVICE é a chave de serviço das funções. */
  async function rpc(who, fn, args = {}) {
    const role = who === SERVICE ? "service_role" : who?.sub ? "authenticated" : "anon";
    if (!/^[a-z_]+$/.test(fn)) throw new Error("nome de função inválido");
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(`SET LOCAL ROLE ${role}`);
      await client.query("SELECT set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: who?.sub, session_id: who?.login, role })]);
      const names = Object.keys(args);
      if (names.some(n => !/^p_[a-z_]+$/.test(n))) throw new Error("argumento inválido");
      const { rows } = await client.query(
        `SELECT public.${fn}(${names.map((n, i) => `${n} => $${i + 1}`).join(", ")}) AS r`,
        names.map(n => (args[n] !== null && typeof args[n] === "object" ? JSON.stringify(args[n]) : args[n])),
      );
      await client.query("COMMIT");
      return rows[0].r;
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  }

  async function person({ doctor = false, admin: isAdmin = false, suspended = false, email } = {}) {
    const who = { sub: randomUUID(), login: randomUUID() };
    await pool.query("INSERT INTO auth.users VALUES ($1, $2)", [who.sub, email || `pessoa-${who.sub.slice(0, 6)}@exemplo.test`]);
    await pool.query("INSERT INTO auth.sessions VALUES ($1, $2)", [who.login, who.sub]);
    if (doctor) await pool.query("INSERT INTO public.doctors (user_id, suspended_at) VALUES ($1, $2)", [who.sub, suspended ? new Date() : null]);
    if (isAdmin) await pool.query("INSERT INTO public.user_roles VALUES ($1, 'admin')", [who.sub]);
    return who;
  }

  return {
    pool, rpc, person,
    async close() {
      pool.on("error", () => {}); // o DROP ... FORCE abaixo derruba conexões que ainda estavam fechando
      await pool.end();
      await admin.query(`DROP DATABASE ${name} WITH (FORCE)`);
      await admin.end();
    },
  };
}
