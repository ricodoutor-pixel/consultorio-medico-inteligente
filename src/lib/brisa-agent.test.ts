import { describe, expect, it, vi } from "vitest";
import { BrisaAgent, MAX_ACTIONS, orderFor, prune, type BrisaState, type Hands, type Sight, type Step, type Thought } from "@/lib/brisa-agent";
import type { Order, OrderResult, Question } from "@/lib/mirror-control";

type Answer = Awaited<ReturnType<Hands["answered"]>>;

const SIZE = { width: 576, height: 1280 };
const question: Question = { kind: "send", label: "Enviar", app: "WhatsApp Business", title: "Ana", chat: true, text: "Oi, Ana", more: false, sure: "b1" };
let ids = 0;
const wants = (...actions: [string, Record<string, unknown>?][]): Thought => ({ charged: 1_000, steps: [{ type: "thought", signature: "s" }, ...actions.map(([name, args = {}]) => ({ type: "function_call", id: `c${++ids}`, name, arguments: args }))] });
const says = (text: string): Thought => ({ charged: 1_000, steps: [{ type: "model_output", content: [{ type: "text", text }] }] });

/** Um celular que obedece e um Gemini que segue o roteiro. O que não estiver no roteiro é "Pronto.". */
function stage(script: Thought[], phone: { results?: OrderResult[]; sights?: Sight[]; answers?: ("done" | "cancelled" | "failed")[] } = {}) {
  const { results = [], sights = [], answers = [] } = phone;
  const asked: Step[][] = [];
  const done: (Order | string)[] = [];
  let state!: BrisaState;
  let shots = 0;
  const hands: Hands = {
    think: vi.fn(async steps => { asked.push(structuredClone(steps)); return script.shift() ?? says("Pronto."); }),
    look: vi.fn(async () => sights.shift() ?? { image: `tela${++shots}`, size: SIZE }),
    act: vi.fn(async order => { done.push(order); return results.shift() ?? "done"; }),
    write: vi.fn(async text => { done.push(text); return results.shift() ?? "done"; }),
    answered: vi.fn(async () => answers.shift() ?? "cancelled"),
    alarm: vi.fn(),
    away: vi.fn(() => undefined),
    pause: vi.fn(async () => {}),
  };
  const agent = new BrisaAgent(hands, next => { state = next; });
  const texts = (from: string) => state.lines.filter(line => line.from === from).map(line => line.text);
  /** As respostas que foram ao Gemini no último passo. */
  const outcomes = () => asked.at(-1)!.filter(step => step.type === "function_result").map(step => JSON.parse((step.result as { text: string }[])[0].text));
  return { agent, hands, asked, done, texts, outcomes, state: () => state, rest: () => vi.waitFor(() => expect(state.busy).toBe(false)), waits: (kind: string) => vi.waitFor(() => expect(state.waiting?.kind).toBe(kind)) };
}

describe("do Gemini para o celular", () => {
  it("coordenadas de 0 a 999 viram partes da tela", () => {
    expect(orderFor("click", { x: 500, y: 250 })).toEqual({ do: "tap", x: 0.5, y: 0.25 });
    expect(orderFor("long_press", { x: 0, y: 1000 })).toEqual({ do: "tap", x: 0, y: 0.999, hold: true });
    expect(orderFor("drag_and_drop", { start_x: 500, start_y: 800, end_x: 500, end_y: 300 })).toEqual({ do: "swipe", x: 0.5, y: 0.8, toX: 0.5, toY: 0.3, ms: 650 });
    for (const bad of [{}, { x: 500 }, { x: null, y: 1 }, { x: -1, y: 5 }, { x: 1001, y: 5 }, { x: "a", y: 5 }]) expect(orderFor("click", bad)).toBeNull();
  });

  it("teclas e nomes conhecidos, e nada além deles", () => {
    expect(orderFor("press_key", { key: "Enter" })).toEqual({ do: "key", key: "enter" });
    expect(orderFor("press_key", { key: "KEYCODE_HOME" })).toEqual({ do: "go", to: "home" });
    expect(orderFor("press_key", { key: "recent apps" })).toEqual({ do: "go", to: "recents" });
    expect(orderFor("press_key", { key: "power" })).toBeNull();
    expect(orderFor("open_app", { app_name: " Instagram " })).toEqual({ do: "open", app: "Instagram" });
    expect(orderFor("open_app", {})).toBeNull();
    expect(orderFor("shell", { command: "rm" })).toBeNull();
  });
});

describe("a Brisa trabalhando", () => {
  it("olha, age, olha de novo e termina com o recado dela", async () => {
    const s = stage([wants(["open_app", { app_name: "Gmail", intent: "Abrindo o Gmail" }]), wants(["click", { x: 100, y: 200 }]), says("Há dois e-mails para responder.")]);
    s.agent.ask("Veja meus e-mails");
    await s.rest();
    expect(s.done).toEqual([{ do: "open", app: "Gmail" }, { do: "tap", x: 0.1, y: 0.2 }]);
    expect(s.asked[0]).toEqual([{ type: "user_input", content: [{ type: "text", text: "Veja meus e-mails" }, { type: "image", data: "tela1" }] }]);
    expect(s.asked[1].at(-1)).toMatchObject({ type: "function_result", name: "open_app", result: [{ type: "text", text: '{"ok":true}' }, { type: "image", data: "tela2" }] });
    expect(s.texts("action")).toEqual(["Abrindo o Gmail", "Tocando na tela"]);
    expect(s.texts("brisa")).toEqual(["Há dois e-mails para responder."]);
  });

  it("o toque leva a medida da imagem que ela viu, para o celular recusar se a tela girou", async () => {
    const s = stage([wants(["click", { x: 1, y: 1 }])], { results: ["turned"] });
    s.agent.ask("Toque ali");
    await s.rest();
    expect(s.hands.act).toHaveBeenCalledWith({ do: "tap", x: 0.001, y: 0.001 }, SIZE);
    expect(s.outcomes()[0]).toEqual({ ok: false, erro: "A tela do celular girou. Olhe a imagem nova." });
  });

  it("várias ações num passo: cada uma com a sua resposta, e a imagem só na última", async () => {
    const s = stage([wants(["click", { x: 500, y: 900 }], ["type", { text: "Olá", press_enter: true }])]);
    s.agent.ask("Escreva olá");
    await s.rest();
    expect(s.done).toEqual([{ do: "tap", x: 0.5, y: 0.9 }, "Olá", { do: "key", key: "enter" }]);
    const results = s.asked[1].filter(step => step.type === "function_result");
    expect(results.map(step => (step.result as Step[]).map(item => item.type))).toEqual([["text"], ["text", "image"]]);
  });

  it("o que é protegido volta para ela como aviso, e uma tela protegida nunca vira imagem", async () => {
    const s = stage([wants(["click", { x: 1, y: 1 }]), wants(["go_back"])], { results: ["sensitive"], sights: [{ image: "a", size: SIZE }, { hidden: "sensitive" }] });
    s.agent.ask("Abra o banco");
    await s.rest();
    expect(s.asked[1].at(-1)!.result).toEqual([{ type: "text", text: expect.stringContaining("Protegido") }, { type: "text", text: expect.stringContaining("a imagem não foi enviada") }]);
    expect(s.done.at(-1)).toEqual({ do: "go", to: "back" });
  });

  it("enviar espera a pessoa: a Brisa não responde por ela e recebe só o resultado", async () => {
    let answer!: (value: Answer) => void;
    const s = stage([wants(["click", { x: 900, y: 900 }]), says("Enviei.")], { results: [{ ask: question }] });
    s.hands.answered = vi.fn(() => new Promise<Answer>(resolve => { answer = resolve; }));
    s.agent.ask("Responda a Ana");
    await s.waits("confirm");
    expect(s.hands.think).toHaveBeenCalledTimes(1);
    expect(s.hands.act).toHaveBeenCalledTimes(1);
    answer("done");
    await s.rest();
    expect(s.outcomes()[0]).toMatchObject({ ok: true, nota: expect.stringContaining("confirmou") });
  });

  it("se a pessoa cancela, ela fica sabendo e não repete sozinha", async () => {
    const s = stage([wants(["click", { x: 900, y: 900 }]), says("O que eu mudo no texto?")], { results: [{ ask: question }], answers: ["cancelled"] });
    s.agent.ask("Responda a Ana");
    await s.rest();
    expect(s.outcomes()[0]).toMatchObject({ ok: false, erro: expect.stringContaining("cancelou") });
    expect(s.done).toHaveLength(1);
  });

  it("confirmação com o dedo: espera a pessoa responder no celular", async () => {
    const s = stage([wants(["click", { x: 900, y: 900 }])], { results: [{ finger: "Enviar" }] });
    s.agent.ask("Envie");
    await s.waits("help");
    expect(s.state().waiting!.text).toContain("Enviar");
    s.agent.resume();
    await s.rest();
    expect(s.outcomes()[0].ok).toBe(true);
  });

  it("pede ajuda, avisa se é urgente, e o que a pessoa escreve é a resposta", async () => {
    const s = stage([wants(["pedir_ajuda", { motivo: "Ana diz que está com dor no peito.", urgente: true }])]);
    s.agent.ask("Veja o que chegou");
    await s.waits("help");
    expect(s.state()).toMatchObject({ busy: true, waiting: { urgent: true, text: "Ana diz que está com dor no peito." } });
    expect(s.hands.alarm).toHaveBeenCalledWith("Ana diz que está com dor no peito.");
    s.agent.ask("Já liguei para ela");
    await s.rest();
    expect(s.outcomes()[0]).toEqual({ ok: true, resposta: "Já liguei para ela" });
    expect(s.asked[1].filter(step => step.type === "user_input")).toHaveLength(1);
  });

  it("se o Gemini se cala diante da tela, pode ser coisa grave: também toca o alarme", async () => {
    const s = stage([{ error: "Recusou", code: "refused" }, { error: "Cheio", code: "brisa_busy" }]);
    s.agent.ask("Veja o que chegou");
    await s.waits("error");
    expect(s.state().waiting).toMatchObject({ urgent: true, code: "refused" });
    expect(s.hands.alarm).toHaveBeenCalledTimes(1);
    s.agent.resume();
    await vi.waitFor(() => expect(s.state().waiting?.code).toBe("brisa_busy"));
    expect(s.hands.alarm, "uma falha comum não toca nada").toHaveBeenCalledTimes(1);
  });

  it("enquanto a pessoa descansa, quem responde é o modo noite, e o trabalho não para", async () => {
    const s = stage([wants(["pedir_ajuda", { motivo: "Ana está passando mal.", urgente: true }]), wants(["click", { x: 1, y: 1, safety_decision: { decision: "require_confirmation" } }]), says("Terminei a volta.")]);
    s.hands.away = vi.fn(waiting => (waiting.kind === "help" ? "O alarme está tocando." : null));
    s.agent.ask("Confira as mensagens", "Volta das 03:00");
    await s.rest();
    expect(s.hands.alarm).toHaveBeenCalledTimes(1);
    expect(s.outcomes()).toEqual([{ ok: true, resposta: "O alarme está tocando." }, { ok: false, erro: expect.stringContaining("não autorizou") }]);
    expect(s.done, "nada se autoriza sozinho").toEqual([]);
    expect([s.texts("person"), s.texts("notice")]).toEqual([[], ["Volta das 03:00", "Ana está passando mal."]]);
  });

  it("quando o Gemini pede autorização, só age com o sim", async () => {
    const risky = { x: 5, y: 5, safety_decision: { decision: "require_confirmation", explanation: "Aceitar os termos?" } };
    const s = stage([wants(["click", risky]), wants(["click", risky])]);
    s.agent.ask("Siga");
    await s.waits("allow");
    expect(s.done).toEqual([]);
    s.agent.refuse();
    await vi.waitFor(() => expect(s.asked).toHaveLength(2));
    expect(s.outcomes()[0].ok).toBe(false);
    await s.waits("allow");
    s.agent.resume();
    await s.rest();
    expect(s.done).toHaveLength(1);
    expect(s.outcomes()[1]).toEqual({ ok: true, safety_acknowledgement: true });
  });

  it("parar interrompe na hora; o pedido seguinte continua a conversa sem ações penduradas", async () => {
    let finish!: (thought: Thought) => void;
    const s = stage([wants(["click", { x: 1, y: 1 }], ["click", { x: 2, y: 2 }])]);
    s.hands.act = vi.fn(async () => { s.agent.stop("Parei."); return "done" as const; });
    s.agent.ask("Toque duas vezes");
    await vi.waitFor(() => expect(s.texts("notice")).toEqual(["Parei."]));
    expect(s.hands.act).toHaveBeenCalledTimes(1);
    expect(s.state().busy).toBe(false);
    s.agent.ask("Faça outra coisa");
    await s.rest();
    const sent = s.asked[1];
    expect(sent.map(step => step.type)).toEqual(["user_input", "thought", "function_call", "function_call", "function_result", "function_result", "user_input"]);
    expect(sent.filter(step => step.type === "function_result").every(step => JSON.stringify(step).includes("parou"))).toBe(true);

    // Parar enquanto o Gemini pensa: a resposta que chega depois não vale.
    s.hands.think = vi.fn(() => new Promise<Thought>(resolve => { finish = resolve; }));
    s.agent.ask("Mais uma");
    await vi.waitFor(() => expect(s.hands.think).toHaveBeenCalled());
    s.agent.stop();
    finish(wants(["click", { x: 3, y: 3 }]));
    await Promise.resolve();
    expect(s.hands.act).toHaveBeenCalledTimes(1);
  });

  it("um pedido novo no meio do trabalho troca o anterior", async () => {
    let finish!: (thought: Thought) => void;
    const s = stage([]);
    s.hands.think = vi.fn().mockImplementationOnce(() => new Promise<Thought>(resolve => { finish = resolve; })).mockImplementation(async () => says("Certo, é a outra Ana."));
    s.agent.ask("Responda a Ana");
    await vi.waitFor(() => expect(s.hands.think).toHaveBeenCalledTimes(1));
    s.agent.ask("Não, a outra Ana");
    finish(wants(["click", { x: 1, y: 1 }]));
    await s.rest();
    expect(s.hands.act).not.toHaveBeenCalled();
    expect(s.texts("brisa")).toEqual(["Certo, é a outra Ana."]);
  });

  it("falha do servidor: avisa e tenta de novo com a mesma conversa", async () => {
    const s = stage([{ error: "Sem internet" }, says("Agora foi.")]);
    s.agent.ask("Oi");
    await s.waits("error");
    s.agent.resume();
    await s.rest();
    expect(s.asked[1]).toEqual(s.asked[0]);
    expect(s.texts("brisa")).toEqual(["Agora foi."]);
  });

  it("depois de muitas ações, pergunta se continua", async () => {
    const s = stage(Array.from({ length: MAX_ACTIONS + 1 }, () => wants(["go_back"])));
    s.agent.ask("Volte muito");
    await s.waits("more");
    expect(s.done).toHaveLength(MAX_ACTIONS);
    s.agent.resume();
    await s.rest();
    expect(s.done).toHaveLength(MAX_ACTIONS + 1);
  });

  it("sem imagem ao vivo ela não age: espera a pessoa", async () => {
    const s = stage([], { sights: [{ hidden: "gone" }] });
    s.agent.ask("Oi");
    await s.waits("error");
    expect(s.hands.think).not.toHaveBeenCalled();
    s.agent.resume();
    await s.rest();
    expect(s.asked).toHaveLength(1);
  });
});

describe("o que segue no próximo passo", () => {
  const act = (i: number): Step[] => [{ type: "thought", signature: `s${i}` }, { type: "function_call", id: `c${i}`, name: "click" }, { type: "function_result", call_id: `c${i}`, name: "click", result: [{ type: "text", text: "{}" }, { type: "image", data: `t${i}` }] }];
  const request = (text: string): Step => ({ type: "user_input", content: [{ type: "text", text }, { type: "image", data: "t" }] });
  const images = (steps: Step[]) => JSON.stringify(steps).match(/"data":"t\d*"/g)!.length;

  it("só as últimas imagens, retiradas de várias em várias", () => {
    let steps: Step[] = [request("Oi")];
    const counts: number[] = [];
    for (let i = 0; i < 12; i++) counts.push(images(steps = prune([...steps, ...act(i)])));
    expect(counts).toEqual([2, 3, 4, 5, 6, 3, 4, 5, 6, 3, 4, 5]);
    expect(JSON.stringify(steps.at(-1))).toContain('"data":"t11"');
    // O que o Gemini escreveu não muda.
    expect(steps.filter(step => step.type === "thought")).toEqual(Array.from({ length: 12 }, (_, i) => ({ type: "thought", signature: `s${i}` })));
  });

  it("numa conversa comprida, cada resposta continua junto da ação dela", () => {
    const long = prune([request("Antigo"), ...act(900), request("Pedido atual"), ...Array.from({ length: 90 }, (_, i) => act(i)).flat()]);
    expect(long.length).toBeLessThanOrEqual(200);
    expect(JSON.stringify(long[0])).toContain("Pedido atual");
    const calls = long.filter(step => step.type === "function_call").map(step => step.id);
    expect(long.filter(step => step.type === "function_result").map(step => step.call_id)).toEqual(calls);
    expect(calls.at(-1)).toBe("c89");
    expect(long[1].type).toBe("thought");
    const again = prune([...long, ...Array.from({ length: 60 }, (_, i) => act(100 + i)).flat()]);
    expect(JSON.stringify(again[0]).match(/não aparece mais/g)).toHaveLength(1);
  });
});
