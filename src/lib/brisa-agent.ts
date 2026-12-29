import type { Order, OrderResult, PictureSize } from "@/lib/mirror-control";

/**
 * A Enfª Brisa trabalhando no celular: olha a tela, pergunta ao servidor o que fazer, faz e olha de novo.
 * Ela usa as mesmas mãos do mouse. O que o celular recusa, recusa também para ela, e o que ele pergunta antes de fazer
 * (enviar, ligar, publicar, excluir) quem responde é a pessoa, na janela sobre a imagem: a Brisa só espera.
 * A conversa fica na memória desta página.
 */
export type Step = { type: string } & Record<string, unknown>;
interface Call extends Step { id: string; name: string; arguments?: Record<string, unknown> }

export type Thought = { steps: Step[]; charged: number } | { error: string; code?: string; charged?: number };
/** O que ela vê agora: a imagem, ou por que não há imagem. */
export type Sight = { image: string; size: PictureSize } | { hidden: "sensitive" | "gone" };

export interface Hands {
  think(steps: Step[]): Promise<Thought>;
  /** Espera a tela parar de mexer e a fotografa. Tela de senha, banco ou configurações não sai do celular. */
  look(): Promise<Sight>;
  act(order: Order, picture?: PictureSize): Promise<OrderResult>;
  /** Escreve depois do que já está no campo. */
  write(text: string): Promise<OrderResult>;
  /** O que a pessoa respondeu à pergunta do celular. */
  answered(): Promise<"done" | "cancelled" | "failed">;
  /** Toca o alarme até alguém atender. */
  alarm(why: string): void;
  /** A resposta de quem fica no lugar da pessoa enquanto ela descansa; nulo se recusa. Indefinido: é ela quem responde. */
  away(waiting: Waiting): string | null | undefined;
  pause(ms: number): Promise<void>;
}

export type Line =
  | { from: "person" | "brisa" | "action"; text: string }
  | { from: "notice"; text: string; urgent?: true };

export interface Waiting {
  /**
   * `help`: só a pessoa pode fazer; `allow`: o Gemini pede que ela autorize esta ação; `confirm`: a pergunta está sobre a
   * imagem; `more`: já trabalhou ou gastou bastante; `error`: algo falhou e dá para tentar de novo.
   */
  kind: "help" | "allow" | "confirm" | "more" | "error";
  text: string;
  urgent?: true;
  /** Com `error`: o que o servidor respondeu. */
  code?: string;
}

export interface BrisaState {
  lines: Line[];
  busy: boolean;
  waiting: Waiting | null;
}
export const BRISA_START: BrisaState = { lines: [], busy: false, waiting: null };

/** Quantas ações, ou quanto dinheiro (em milionésimos de real), antes de perguntar se continua. */
export const MAX_ACTIONS = 40;
export const MAX_SPENT = 5_000_000;
/** Imagens que vão a cada passo: ao passar do máximo, as mais antigas saem de uma vez. */
const MAX_IMAGES = 6;
const KEPT_IMAGES = 3;
/** O servidor aceita até 240 passos de conversa. */
const MAX_HISTORY = 200;
const KEPT_HISTORY = 90;
const MAX_LINES = 400;

/** Para ela tentar outro caminho, ou parar. */
const RESULT_NOTE: Partial<Record<Extract<OrderResult, string>, string>> = {
  failed: "O celular não conseguiu. Para escrever, toque antes no campo. Se um aplicativo não abriu, procure o ícone dele no início.",
  invalid: "O celular não aceita esta ação.",
  turned: "A tela do celular girou. Olhe a imagem nova.",
  sensitive: "Protegido: senha, banco, pagamento, código, permissão e configurações só funcionam com o dedo da pessoa. Não tente por outro caminho.",
  button: "Assim enviaria sem perguntar à pessoa. Toque no próprio botão de enviar.",
  oneline: "Este campo só tem uma linha.",
  noapp: "Não há aplicativo com esse nome. Vá ao início e procure o ícone.",
  silent: "O celular não confirmou. Confira na imagem antes de repetir.",
};
const LABELS: Record<string, string> = {
  open_app: "Abrindo um aplicativo", click: "Tocando na tela", long_press: "Segurando o dedo na tela", drag_and_drop: "Rolando a tela", type: "Escrevendo",
  press_key: "Apertando uma tecla", go_back: "Voltando", wait: "Esperando", take_screenshot: "Olhando a tela", limpar_campo: "Limpando o campo",
};
const KEYS: Record<string, Order> = {
  enter: { do: "key", key: "enter" }, return: { do: "key", key: "enter" },
  backspace: { do: "key", key: "erase" }, delete: { do: "key", key: "erase" }, del: { do: "key", key: "erase" },
  back: { do: "go", to: "back" }, escape: { do: "go", to: "back" }, esc: { do: "go", to: "back" },
  home: { do: "go", to: "home" },
  recents: { do: "go", to: "recents" }, recent_apps: { do: "go", to: "recents" }, overview: { do: "go", to: "recents" }, app_switch: { do: "go", to: "recents" },
  notifications: { do: "go", to: "notifications" }, notification: { do: "go", to: "notifications" },
};

const words = (value: unknown) => (typeof value === "string" ? value.trim() : "");
/** O Gemini divide a tela em 1000 partes de cada lado. */
const part = (value: unknown) => {
  const place = Number(value);
  return value !== null && value !== "" && Number.isFinite(place) && place >= 0 && place <= 1000 ? Math.min(place, 999) / 1000 : null;
};

/** A ação que o Gemini pediu, como ordem para o celular. Nulo se não existe aqui ou veio malformada. */
export function orderFor(name: string, args: Record<string, unknown> = {}): Order | null {
  const [x, y] = [part(args.x), part(args.y)];
  switch (name) {
    case "click": return x === null || y === null ? null : { do: "tap", x, y };
    case "long_press": return x === null || y === null ? null : { do: "tap", x, y, hold: true };
    case "drag_and_drop": {
      const [fromX, fromY, toX, toY] = [args.start_x, args.start_y, args.end_x, args.end_y].map(part);
      if (fromX === null || fromY === null || toX === null || toY === null) return null;
      // Devagar o bastante para a lista parar perto de onde ela quis.
      return { do: "swipe", x: fromX, y: fromY, toX, toY, ms: Math.round(Math.min(900, 300 + 700 * Math.hypot(toX - fromX, toY - fromY))) };
    }
    case "go_back": return { do: "go", to: "back" };
    case "press_key": return KEYS[words(args.key).toLowerCase().replace(/^key(code)?_/, "").replace(/[\s-]+/g, "_")] ?? null;
    case "open_app": return words(args.app_name) ? { do: "open", app: words(args.app_name).slice(0, 60) } : null;
    case "limpar_campo": return { do: "key", key: "clear" };
    default: return null;
  }
}

const isImage = (item: unknown) => (item as { type?: string })?.type === "image";
const contentOf = (step: Step) => (step.type === "user_input" ? step.content : step.type === "function_result" ? step.result : []) as { type: string }[];

const FORGOTTEN = { type: "text", text: "(Uma parte do que já foi feito neste pedido não aparece mais aqui.)" };

/** Conversa comprida demais: fica o pedido atual e, dele, o começo e o fim, sem separar uma ação da resposta dela. */
function shorten(steps: Step[]): Step[] {
  if (steps.length <= MAX_HISTORY) return steps;
  const current = steps.slice(steps.map(step => step.type).lastIndexOf("user_input"));
  if (current.length <= MAX_HISTORY) return current;
  let from = current.length - KEPT_HISTORY;
  while (current[from].type === "function_result" || current[from - 1].type !== "function_result") from++;
  const request = contentOf(current[0]).filter(item => item.type !== "image" && item !== FORGOTTEN);
  return [{ type: "user_input", content: [...request, FORGOTTEN] }, ...current.slice(from)];
}

/** Só as últimas imagens seguem no próximo passo. Saem várias de uma vez: mexer no começo da conversa a cada passo custa caro. */
export function prune(all: Step[]): Step[] {
  const steps = shorten(all);
  let extra = steps.flatMap(contentOf).filter(isImage).length;
  if (extra <= MAX_IMAGES) return steps;
  extra -= KEPT_IMAGES;
  return steps.map(step => {
    if (extra === 0 || !contentOf(step).some(isImage)) return step;
    const slim = contentOf(step).map(item => (isImage(item) && extra > 0 ? (extra--, { type: "text", text: "(imagem antiga retirada)" }) : item));
    return { ...step, [step.type === "user_input" ? "content" : "result"]: slim };
  });
}

type Outcome = Record<string, unknown>;

export class BrisaAgent {
  private state = BRISA_START;
  private history: Step[] = [];
  /** As ações do último passo ainda sem resposta para o Gemini. */
  private batch: { call: Call; outcome?: Outcome }[] = [];
  /** Muda a cada pedido e a cada parada: o que ficou esperando de antes não continua. */
  private turn = 0;
  private reply: ((answer: string | null) => void) | null = null;
  private seen: PictureSize | undefined;

  constructor(private readonly hands: Hands, private readonly onState: (state: BrisaState) => void) {}

  /** Um pedido da pessoa. Se ela estava sendo esperada para ajudar, é a resposta. `note` aparece no lugar de um pedido que não é dela. */
  ask(text: string, note?: string): void {
    this.say(note ? { from: "notice", text: note } : { from: "person", text });
    if (this.state.waiting?.kind === "help") return this.answer(text);
    this.halt("A pessoa mudou de assunto antes desta ação.");
    void this.work(++this.turn, text);
  }

  /** "Continuar", "Pode fazer" ou "Tentar de novo". */
  resume(): void {
    this.answer("");
  }

  /** "Não faça". */
  refuse(): void {
    this.answer(null);
  }

  /** Para na hora. Uma ação que já foi para o celular pode ainda terminar. */
  stop(why?: string): void {
    if (!this.state.busy) return;
    this.turn++;
    this.halt("A pessoa parou o trabalho antes desta ação.");
    this.update({ busy: false, waiting: null });
    if (why) this.say({ from: "notice", text: why });
  }

  clear(): void {
    this.stop();
    this.history = [];
    this.update({ lines: [] });
  }

  private update(change: Partial<BrisaState>): void {
    this.state = { ...this.state, ...change };
    this.onState(this.state);
  }

  private say(line: Line): void {
    this.update({ lines: [...this.state.lines, line].slice(-MAX_LINES) });
  }

  private answer(text: string | null): void {
    const reply = this.reply;
    this.reply = null;
    reply?.(text);
  }

  /** O Gemini exige uma resposta para cada ação que pediu, inclusive as que não aconteceram. */
  private halt(why: string): void {
    this.answer(null);
    this.close({ ok: false, erro: why });
  }

  private close(missing: Outcome, sight?: Sight): void {
    const batch = this.batch.splice(0);
    batch.forEach(({ call, outcome = missing }, i) => {
      const picture = i === batch.length - 1 && sight ? this.picture(sight) : [];
      this.history.push({ type: "function_result", call_id: call.id, name: call.name, result: [{ type: "text", text: JSON.stringify(outcome) }, ...picture] });
    });
  }

  private picture(sight: Sight): { type: string }[] {
    if ("image" in sight) return [{ type: "image", data: sight.image } as { type: string }];
    return [{ type: "text", text: "(A tela agora é protegida e a imagem não foi enviada. Volte com go_back ou chame pedir_ajuda.)" } as { type: string }];
  }

  /** Espera a pessoa. Nulo se ela recusou ou parou tudo. */
  private wait(waiting: Waiting): Promise<string | null> {
    if (waiting.urgent) this.hands.alarm(waiting.text);
    const reply = this.hands.away(waiting);
    if (reply !== undefined) return Promise.resolve(reply);
    this.update({ waiting });
    return new Promise(resolve => {
      this.reply = answer => {
        this.update({ waiting: null });
        resolve(answer);
      };
    });
  }

  private async work(turn: number, text: string): Promise<void> {
    const over = () => this.turn !== turn;
    this.update({ busy: true, waiting: null });
    try {
      const sight = await this.sight(over);
      if (!sight) return;
      this.history.push({ type: "user_input", content: [{ type: "text", text }, ...this.picture(sight)] });

      for (let actions = 0, spent = 0; ;) {
        if (actions >= MAX_ACTIONS || spent >= MAX_SPENT) {
          if (await this.wait({ kind: "more", text: actions >= MAX_ACTIONS ? `Já fiz ${actions} ações neste pedido. Continuo?` : "Este pedido já gastou mais de R$ 5. Continuo?" }) === null) return;
          if (over()) return;
          actions = spent = 0;
        }
        this.history = prune(this.history);
        const thought = await this.hands.think(this.history);
        if (over()) return;
        spent += thought.charged ?? 0;
        if ("error" in thought) {
          // O Gemini se cala diante de certos assuntos, e um deles é alguém falando em se matar.
          const urgent = thought.code === "refused";
          if (await this.wait({ kind: "error", text: thought.error, code: thought.code, ...(urgent && { urgent }) }) === null || over()) return;
          continue;
        }
        this.history.push(...thought.steps);
        for (const step of thought.steps) if (step.type === "model_output") this.speak(step);
        const calls = thought.steps.filter((step): step is Call => step.type === "function_call");
        if (!calls.length) return;

        this.batch = calls.map(call => ({ call }));
        for (const item of [...this.batch]) {
          item.outcome = await this.perform(item.call, over);
          if (over()) return;
          actions += 1;
        }
        const after = await this.sight(over);
        if (!after) return;
        this.close({ ok: false }, after);
      }
    } finally {
      if (!over()) this.update({ busy: false, waiting: null });
    }
  }

  /** A tela agora. Se a imagem caiu, espera a pessoa resolver. Nulo se o trabalho acabou. */
  private async sight(over: () => boolean): Promise<Sight | null> {
    for (;;) {
      const sight = await this.hands.look();
      if (over()) return null;
      this.seen = "image" in sight ? sight.size : undefined;
      if (!("hidden" in sight) || sight.hidden === "sensitive") return sight;
      if (await this.wait({ kind: "error", text: "A imagem do celular parou de chegar. Confira a conexão dele." }) === null || over()) return null;
    }
  }

  private speak(step: Step): void {
    const said = (Array.isArray(step.content) ? step.content : []).map(item => words((item as { text?: string })?.text)).filter(Boolean).join("\n");
    if (said) this.say({ from: "brisa", text: said });
  }

  private async perform({ name, arguments: args = {} }: Call, over: () => boolean): Promise<Outcome> {
    if (name === "pedir_ajuda") return this.help(words(args.motivo) || "Preciso da sua ajuda neste ponto.", args.urgente === true);
    this.say({ from: "action", text: words(args.intent) || LABELS[name] || "Trabalhando na tela" });

    const { explanation, decision } = (args.safety_decision ?? {}) as Record<string, unknown>;
    let allowed: Outcome = {};
    if (decision === "require_confirmation") {
      const answer = await this.wait({ kind: "allow", text: words(explanation) || "Esta ação precisa da sua autorização." });
      if (answer === null) return { ok: false, erro: "A pessoa não autorizou esta ação. Pergunte o que mudar." };
      allowed = { safety_acknowledgement: true };
    }

    if (name === "take_screenshot") return { ok: true, ...allowed };
    if (name === "wait") {
      await this.hands.pause(1_000 * Math.min(5, Math.max(1, Number(args.seconds) || 1)));
      return { ok: true, ...allowed };
    }
    if (name === "type") {
      const text = typeof args.text === "string" ? args.text : "";
      const wrote = text ? await this.hands.write(text) : "done";
      if (over() || wrote !== "done" || args.press_enter !== true) return { ...this.outcome(wrote), ...allowed };
      return { ...this.outcome(await this.hands.act({ do: "key", key: "enter" })), ...allowed };
    }
    const order = orderFor(name, args);
    if (!order) return { ok: false, erro: "Esta ação não existe neste celular." };
    const result = await this.hands.act(order, order.do === "tap" || order.do === "swipe" ? this.seen : undefined);
    if (over()) return { ok: false };
    if (typeof result === "string") return { ...this.outcome(result), ...allowed };

    if ("finger" in result) {
      const answer = await this.wait({ kind: "help", text: `O celular está perguntando se pode tocar em “${result.finger}”. Responda nele e clique em Continuar.` });
      return { ok: true, nota: `A pessoa respondeu no celular. Confira na imagem o que aconteceu.${answer ? ` Ela disse: ${answer}` : ""}` };
    }
    this.update({ waiting: { kind: "confirm", text: "Leia a pergunta sobre a imagem do celular e responda lá." } });
    const answer = await this.hands.answered();
    if (over()) return { ok: false };
    this.update({ waiting: null });
    if (answer === "done") return { ok: true, nota: "A pessoa confirmou e o celular tocou no botão." };
    return { ok: false, erro: answer === "cancelled" ? "A pessoa cancelou. Não tente de novo: pergunte o que mudar." : "A pessoa confirmou, mas o celular não tocou. Olhe a imagem." };
  }

  private async help(why: string, urgent: boolean): Promise<Outcome> {
    this.say({ from: "notice", text: why, ...(urgent && { urgent }) });
    const answer = await this.wait({ kind: "help", text: why, ...(urgent && { urgent }) });
    return { ok: true, resposta: answer || "Pronto. Pode continuar a partir desta tela." };
  }

  private outcome(result: OrderResult): Outcome {
    if (result === "done") return { ok: true };
    return { ok: false, erro: (typeof result === "string" && RESULT_NOTE[result]) || "Não aconteceu. Olhe a imagem e tente de novo." };
  }
}
