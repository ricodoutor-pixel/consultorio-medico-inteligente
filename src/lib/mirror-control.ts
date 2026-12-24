/**
 * Comandos do computador para o celular. Só existem com a variante interna de teste do aplicativo e só enquanto a pessoa
 * mantém a chave ligada nele. Quem aprova, recusa, mede a validade e cancela é o celular (CommandGate.kt); aqui se monta
 * o pedido e se espera a resposta. Cada um nasce de um gesto da pessoa: o Claude não tem caminho até aqui.
 */
export type Order =
  | { do: "tap"; x: number; y: number }
  | { do: "swipe"; x: number; y: number; toX: number; toY: number; ms: number }
  | { do: "type"; text: string }
  | { do: "go"; to: "back" | "home" | "recents" };

export type OrderResult =
  // Respostas do celular.
  | "done" | "failed" | "invalid" | "replay" | "expired" | "turned" | "sensitive" | "busy" | "cancelled" | "off"
  /** O celular não respondeu: não dá para saber se executou. */
  | "silent"
  /** Sem imagem ao vivo nada é enviado: seria comandar às cegas. */
  | "blind";

export interface PictureSize { width: number; height: number }
interface Point { x: number; y: number }
interface Moment extends Point { at: number }

export const MAX_TYPED = 200;
/** No celular, um comando vale por 3 segundos e tem mais 3 para executar. */
const ANSWER_LIMIT_MS = 8_000;
/** Depois de um giro, o vídeo ainda mostra por um instante a tela de antes. */
const SETTLE_MS = 1_000;
const DRAG_PX = 8;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const upright = ({ width, height }: PictureSize) => height >= width;

/** Do apertar ao soltar o mouse: parado é toque, arrastado é deslize. Fora da imagem, nas faixas pretas, não é nada. */
export function orderFromPointer(down: Moment, up: Moment, box: { left: number; top: number } & PictureSize, picture: PictureSize): Order | null {
  const scale = Math.min(box.width / picture.width, box.height / picture.height);
  // A imagem fica centralizada na janela: 0 e 1 são as bordas dela.
  const place = ({ x, y }: Point) => ({
    x: 0.5 + (x - box.left - box.width / 2) / (picture.width * scale),
    y: 0.5 + (y - box.top - box.height / 2) / (picture.height * scale),
  });
  const from = place(down);
  if (Math.abs(from.x - 0.5) > 0.5 || Math.abs(from.y - 0.5) > 0.5) return null;
  if (Math.hypot(up.x - down.x, up.y - down.y) < DRAG_PX) return { do: "tap", ...from };
  const to = place(up);
  return { do: "swipe", ...from, toX: clamp(to.x, 0, 1), toY: clamp(to.y, 0, 1), ms: Math.round(clamp(up.at - down.at, 80, 1_000)) };
}

/** Conversa com o porteiro do celular pelo canal cifrado da transmissão. */
export class ControlLine {
  private grant: { session: unknown; epoch: unknown; geometry: unknown } | null = null;
  private screen: PictureSize = { width: 0, height: 0 };
  private turnedAt = 0;
  private tick: unknown = 0;
  private seq = 0;
  private readonly waiting = new Map<unknown, (result: OrderResult) => void>();

  constructor(private readonly send: (message: object) => boolean, private readonly onAllowed: (allowed: boolean) => void) {}

  hear(message: Record<string, unknown>): void {
    if (message.t === "tick") this.tick = message.n;
    if (message.t === "ack") this.waiting.get(message.seq)?.(message.result as OrderResult);
    if (message.t !== "control") return;
    if (message.on !== true) return this.close();
    if (this.grant && this.grant.geometry !== message.geometry) this.turnedAt = Date.now();
    this.grant = { session: message.session, epoch: message.epoch, geometry: message.geometry };
    this.screen = { width: Number(message.width), height: Number(message.height) };
    this.tick = message.tick;
    this.onAllowed(true);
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
    this.onAllowed(false);
  }
}
