/**
 * Comandos do computador para o celular. Só existem com a versão do aplicativo instalada por cabo e só enquanto a pessoa
 * mantém a chave ligada nele. Quem aprova, recusa, mede a validade e cancela é o celular (CommandGate.kt); aqui se monta
 * o pedido e se espera a resposta. Cada um nasce de um clique ou de uma tecla nesta página. Um agente que opere o
 * navegador clica como a pessoa, e daqui não dá para distinguir: por isso o que é sensível se decide no celular.
 */
export type Order =
  /**
   * `twice` são dois toques seguidos; `again`, o segundo clique de um clique duplo; `sure` vem da pergunta do celular que a
   * pessoa respondeu aqui.
   */
  | { do: "tap"; x: number; y: number; hold?: true; twice?: true; again?: true; sure?: string }
  | { do: "swipe"; x: number; y: number; toX: number; toY: number; ms: number }
  /** Sem `into`, o texto entra no cursor; com ele, depois de tudo que já está no campo ou no lugar de tudo. */
  | { do: "type"; text: string; into?: "end" | "all" }
  | { do: "key"; key: "erase" | "word" | "clear" | "line" | "enter" }
  | { do: "go"; to: "back" | "home" | "recents" | "notifications" | "lock" }
  /** Abre um aplicativo pelo nome que aparece embaixo do ícone. */
  | { do: "open"; app: string }
  /** Não faz nada: pergunta o que, na tela, não pode ser mostrado à Enfª Brisa. */
  | { do: "look" }
  /** Toca no celular como um despertador, ou para de tocar. */
  | { do: "alarm"; on: boolean }
  /** Modo noite: a tela fica acesa, o aviso do celular diz que ele está ligado, e o celular conta quando a pessoa o pega. */
  | { do: "night"; on: boolean };

export type OrderResult =
  // Respostas do celular.
  | "done" | "failed" | "invalid" | "replay" | "expired" | "turned" | "sensitive" | "button" | "oneline" | "noapp" | "busy" | "cancelled" | "off"
  /** Enviar, ligar, excluir, confirmar e afins: falta a pessoa responder. */
  | { ask: Question }
  /** O mesmo, com a confirmação reservada ao dedo dela: o celular já está perguntando por este botão. */
  | { finger: string }
  /** Resposta a `look`: a tela pode ser mostrada, com estas partes cobertas. */
  | { cover: Part[] }
  /** O celular não respondeu: não dá para saber se executou. */
  | "silent"
  /** Sem imagem ao vivo nada é enviado: seria comandar às cegas. */
  | "blind";

/** O que a pessoa precisa ler antes de responder, como o celular leu na tela dele. */
export interface Question {
  /** O que o botão faz: envia a alguém, liga ou muda alguma coisa. */
  kind: "send" | "call" | "change";
  /** O nome do botão. */
  label: string;
  app: string;
  /** Com quem é a conversa, se `chat`; senão, o título da tela. Vazio quando não dá para saber. */
  title: string;
  chat: boolean;
  /** O que está escrito no campo. */
  text: string;
  /** O texto é maior do que o que veio. */
  more: boolean;
  /** Volta na resposta. Vale para um toque só, e só se nada do que está acima tiver mudado na tela. */
  sure: string;
}

/** O campo de texto selecionado no celular. Em campo de senha ou de código, `secret`, o celular não manda o que está escrito. */
export interface PhoneField { hint: string; text: string; more: boolean; lines: boolean; secret: boolean }

export interface PictureSize { width: number; height: number }
/** Um pedaço da imagem, de 0 a 1. */
export type Part = [x: number, y: number, width: number, height: number];
type Box = { left: number; top: number } & PictureSize;
interface Point { x: number; y: number }
interface Moment extends Point { at: number }

export const MAX_TYPED = 500;
/** De uma vez, em partes. */
export const MAX_PASTED = 5_000;
/** No celular, um comando vale por 3 segundos e tem mais 3 para executar. */
const ANSWER_LIMIT_MS = 8_000;
/** Depois de um giro, o vídeo ainda mostra por um instante a tela de antes. */
const SETTLE_MS = 1_000;
const DRAG_PX = 8;
const HOLD_MS = 500;
const WHEEL_MS = 200;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const upright = ({ width, height }: PictureSize) => height >= width;

/** A imagem fica inteira e centralizada na janela: em `place`, 0 e 1 são as bordas dela. */
function pictureIn(box: Box, picture: PictureSize) {
  const scale = Math.min(box.width / picture.width, box.height / picture.height);
  const [width, height] = [picture.width * scale, picture.height * scale];
  const place = ({ x, y }: Point) => ({ x: 0.5 + (x - box.left - box.width / 2) / width, y: 0.5 + (y - box.top - box.height / 2) / height });
  return { width, height, place };
}
const outside = ({ x, y }: Point) => Math.abs(x - 0.5) > 0.5 || Math.abs(y - 0.5) > 0.5;

/** Do apertar ao soltar o mouse: parado é toque, demorado é toque longo, arrastado é deslize. Nas faixas pretas, não é nada. */
export function orderFromPointer(down: Moment, up: Moment, box: Box, picture: PictureSize, again = false): Order | null {
  const { place } = pictureIn(box, picture);
  const from = place(down);
  if (outside(from)) return null;
  const took = up.at - down.at;
  if (Math.hypot(up.x - down.x, up.y - down.y) < DRAG_PX) return { do: "tap", ...from, ...(took >= HOLD_MS && { hold: true }), ...(again && { again }) };
  const to = place(up);
  return { do: "swipe", ...from, toX: clamp(to.x, 0, 1), toY: clamp(to.y, 0, 1), ms: Math.round(clamp(took, 80, 1_000)) };
}

/** A rodinha rola o que está debaixo do mouse: um deslize no sentido contrário, longe das bordas, que são do Android. */
export function orderFromWheel(at: Point, roll: Point, box: Box, picture: PictureSize): Order | null {
  const { width, height, place } = pictureIn(box, picture);
  const from = place(at);
  if (outside(from)) return null;
  const [x, y] = [clamp(from.x, 0.1, 0.9), clamp(from.y, 0.2, 0.8)];
  return { do: "swipe", x, y, toX: clamp(x - roll.x / width, 0.05, 0.95), toY: clamp(y - roll.y / height, 0.1, 0.9), ms: WHEEL_MS };
}

/** O texto em partes que o celular aceita, sem o que ele recusaria e sem cortar um emoji ao meio. */
export const typedParts = (text: string): string[] =>
  text.replace(/\r\n?/g, "\n").replace(/\t/g, " ").replace(/(?!\n)\p{Cc}/gu, "").match(new RegExp(`[^]{1,${MAX_TYPED}}(?![\\udc00-\\udfff])`, "g")) ?? [];

/** Tecla de apagar segurada: o que passar disto enquanto o celular responde se perde. */
const MAX_WAITING_KEYS = 8;
/** Um clique que esperou mais que isto foi feito olhando para outra tela. */
const LATE_MS = 3_000;
const isTyping = ({ do: action }: Order) => action === "type" || action === "key";

interface Waiting { order: Order; picture?: PictureSize; quiet: boolean; at: number; answer: (result: OrderResult) => void; done: Promise<OrderResult> }

/**
 * A fila de saída: um comando por vez, na ordem em que a pessoa fez. Quem escreve depressa e já clica em enviar não vê a
 * pergunta antes de as últimas letras chegarem ao celular. `quiet` é o que vem do teclado e da rodinha, muitos em seguida.
 */
export class OrderLine {
  private waiting: Waiting[] = [];
  private busy = false;

  constructor(private readonly run: (order: Order, picture: PictureSize | undefined, quiet: boolean, late: boolean) => Promise<OrderResult>) {}

  push(order: Order, picture?: PictureSize, quiet = false): Promise<OrderResult> {
    const last = this.waiting.at(-1);
    // O que se escreve enquanto o celular responde vai junto no envio seguinte.
    if (quiet && order.do === "type" && last?.quiet && last.order.do === "type" && last.order.text.length + order.text.length <= MAX_TYPED) {
      last.order = { ...last.order, text: last.order.text + order.text };
      return last.done;
    }
    if (quiet && order.do === "key" && this.waiting.length >= MAX_WAITING_KEYS) return Promise.resolve("busy");
    let answer: Waiting["answer"] = () => {};
    const done = new Promise<OrderResult>(resolve => { answer = resolve; });
    this.waiting.push({ order, picture, quiet, at: Date.now(), answer, done });
    void this.work();
    return done;
  }

  /** Nada do que esperava é enviado. */
  clear(): void {
    this.waiting.splice(0).forEach(item => item.answer("cancelled"));
  }

  private async work(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    for (let next = this.waiting.shift(); next; next = this.waiting.shift()) {
      const { order, picture, quiet, at, answer } = next;
      const result = await this.run(order, picture, quiet, !isTyping(order) && Date.now() - at > LATE_MS);
      answer(result);
      // Sem uma parte, o resto do texto não faria sentido.
      if (isTyping(order) && result !== "done") while (this.waiting[0] && isTyping(this.waiting[0].order)) this.waiting.shift()!.answer("cancelled");
    }
    this.busy = false;
  }
}

const words = (value: unknown) => (typeof value === "string" ? value : "");
const isPart = (value: unknown): value is Part => Array.isArray(value) && value.length === 4 && value.every(side => typeof side === "number" && side >= 0 && side <= 1);

function resultIn(message: Record<string, unknown>): OrderResult {
  const { result, cover } = message;
  if (result === "ask") return { ask: questionIn(message) };
  if (result === "finger") return { finger: words(message.label) };
  if (cover === undefined) return result as OrderResult;
  // Sem saber ao certo o que cobrir, nada é mostrado.
  return Array.isArray(cover) && cover.every(isPart) ? { cover } : "failed";
}

const questionIn = (message: Record<string, unknown>): Question => ({
  kind: message.kind === "send" || message.kind === "call" ? message.kind : "change",
  label: words(message.label),
  app: words(message.app),
  title: words(message.title),
  chat: message.chat === true,
  text: words(message.text),
  more: message.more === true,
  // A versão 2.1 do aplicativo só diz o nome do botão, e é por ele que reconhece a resposta.
  sure: words(message.sure) || words(message.label),
});

export interface PhoneNews {
  /** A chave de comandos do celular. */
  control?: boolean;
  /** Nulo: nenhum campo selecionado. Indefinido: o celular não diz. */
  field?: PhoneField | null;
  /** Quando a pessoa tocou no próprio celular. Ele só conta no modo noite. */
  touched?: number;
}

/** Conversa com o porteiro do celular pelo canal cifrado da transmissão. */
export class ControlLine {
  private grant: { session: unknown; epoch: unknown; geometry: unknown } | null = null;
  private screen: PictureSize = { width: 0, height: 0 };
  private turnedAt = 0;
  private tick: unknown = 0;
  private seq = 0;
  private readonly waiting = new Map<unknown, (result: OrderResult) => void>();

  constructor(private readonly send: (message: object) => boolean, private readonly onNews: (news: PhoneNews) => void) {}

  hear(message: Record<string, unknown>): void {
    if (message.t === "tick") this.tick = message.n;
    if (message.t === "ack") this.waiting.get(message.seq)?.(resultIn(message));
    if (message.t === "field" && this.grant) {
      const { on, hint, text, more, lines, secret } = message;
      this.onNews({ field: on === true ? { hint: words(hint), text: words(text), more: more === true, lines: lines === true, secret: secret !== false } : null });
    }
    if (message.t === "person" && this.grant) this.onNews({ touched: Date.now() });
    if (message.t !== "control") return;
    // Também é o primeiro aviso de um aplicativo que aceita comandos, com a chave ainda desligada.
    if (message.on !== true) return this.close();
    if (this.grant && this.grant.geometry !== message.geometry) this.turnedAt = Date.now();
    this.grant = { session: message.session, epoch: message.epoch, geometry: message.geometry };
    this.screen = { width: Number(message.width), height: Number(message.height) };
    this.tick = message.tick;
    this.onNews({ control: true });
  }

  /** `picture` é a imagem em que a pessoa mirou. Se a tela girou depois dela, o ponto já é outro e nada é enviado. */
  order(order: Order, picture?: PictureSize): Promise<OrderResult> {
    if (!this.grant) return Promise.resolve("off");
    if (picture && (Date.now() - this.turnedAt < SETTLE_MS || upright(picture) !== upright(this.screen))) return Promise.resolve("turned");
    const seq = ++this.seq;
    return new Promise(resolve => {
      const answer = (result: OrderResult) => {
        clearTimeout(timer);
        this.waiting.delete(seq);
        resolve(result);
      };
      const timer = setTimeout(() => answer("silent"), ANSWER_LIMIT_MS);
      this.waiting.set(seq, answer);
      if (!this.send({ t: "cmd", ...this.grant, seq, tick: this.tick, ...order })) answer("failed");
    });
  }

  /** Autorização retirada ou transmissão encerrada: o que esperava resposta não será executado. */
  close(): void {
    this.grant = null;
    [...this.waiting.values()].forEach(answer => answer("cancelled"));
    this.onNews({ control: false, field: undefined });
  }
}
