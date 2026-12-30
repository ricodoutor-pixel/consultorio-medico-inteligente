// Gemini, Mercado Pago e Banco Central de mentira, para os testes da Enfª Brisa. Nada sai deste computador e nada é cobrado.
import http from "node:http";

export const USAGE = { total_input_tokens: 6000, total_cached_tokens: 4000, total_output_tokens: 100, total_thought_tokens: 150, total_tool_use_tokens: 0, total_tokens: 6250 };
const reply = (status, steps, usage = USAGE) => [200, { id: "interacao-de-teste", object: "interaction", status, steps: [{ type: "thought", signature: "YXNzaW5hdHVyYQ==" }, ...steps], usage }];
/** A Brisa fala e termina a vez. */
export const says = text => reply("completed", [{ type: "model_output", content: [{ type: "text", text }] }]);
let calls = 0;
/** A Brisa quer agir: uma ou mais ações, cada uma com nome e argumentos. */
export const wants = (...actions) => reply("requires_action", actions.map(([name, args = {}]) => ({ type: "function_call", id: `acao-${++calls}`, name, arguments: args, signature: "YXNzaW5hdHVyYQ==" })));

/** Como começa o pedido de cada volta do modo noite. */
export const NIGHT = "VOLTA DO MODO NOITE";
export const imagesOf = body => body.input.flatMap(step => step.content ?? step.result ?? []).filter(item => item.type === "image");
/** Uma resposta do celular que foi ao Gemini: a última, ou a que vem `back` lugares contando do fim. */
export const outcome = (body, back = 1) => JSON.parse(body.input.at(-back).result[0].text);

export async function startProviders(port = 0) {
  const scripts = new Map();
  const fake = {
    /** O que chegou ao Gemini, na ordem. */
    asked: [],
    answer(body) {
      const text = body.input.findLast(step => step.type === "user_input")?.content[0].text ?? "";
      const script = scripts.get(text.startsWith(NIGHT) ? NIGHT : text);
      script?.asked.push(body);
      const next = script?.turns.shift() ?? says("Pronto.");
      return typeof next === "function" ? next() : next;
    },
    /** O que ele responde a um pedido da pessoa, na ordem. Devolve a lista do que vai chegando a ele. */
    script(request, ...turns) {
      const asked = [];
      scripts.set(request, { turns, asked });
      return asked;
    },
    payments: new Map(),
    dollar: null,
    /** O pagador pagou, ou a loja devolveu. */
    mark(id, status) { fake.payments.get(String(id)).status = status; },
  };
  const server = http.createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks)) : null;
    const [status, sent] = await handle(request, body);
    response.writeHead(status, { "content-type": "application/json" });
    response.end(JSON.stringify(sent));
  });
  async function handle({ method, url, headers }, body) {
    if (url === "/v1/interactions" && method === "POST") {
      fake.asked.push({ headers, body });
      return await fake.answer(body, fake.asked.length);
    }
    if (url === "/v1/payments" && method === "POST") {
      const id = 9000 + fake.payments.size;
      fake.payments.set(String(id), { ...body, id, status: "pending", currency_id: "BRL", headers });
      return [201, { id, status: "pending", point_of_interaction: { transaction_data: { qr_code: `pix-copia-e-cola-${id}`, qr_code_base64: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==" } } }];
    }
    const id = url.match(/^\/v1\/payments\/(\d+)$/)?.[1];
    if (id) return fake.payments.has(id) ? [200, fake.payments.get(id)] : [404, { message: "Payment not found" }];
    if (url.startsWith("/olinda/")) return [200, { value: fake.dollar ? [fake.dollar] : [] }];
    return [404, { error: { code: "not_found", message: url } }];
  }
  await new Promise(resolve => server.listen(port, "127.0.0.1", resolve));
  fake.url = `http://127.0.0.1:${server.address().port}`;
  fake.close = () => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); };
  return fake;
}
