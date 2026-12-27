/**
 * Comandos do computador para o celular. Só existem com a versão do aplicativo instalada por cabo e só enquanto a pessoa
 * mantém a chave ligada nele. Quem aprova, recusa, mede a validade e cancela é o celular (CommandGate.kt); aqui se monta
 * o pedido e se espera a resposta. Cada um nasce de um clique ou de uma tecla nesta página. Um agente que opere o
 * navegador clica como a pessoa, e daqui não dá para distinguir: por isso o que é sensível se decide no celular.
 */
export type Order =
  /** `sure` é o nome do botão que a pessoa confirmou depois de o celular perguntar; `again`, o segundo clique de um clique duplo. */
  | { do: "tap"; x: number; y: number; hold?: true; again?: true; sure?: string }
  | { do: "swipe"; x: number; y: number; toX: number; toY: number; ms: number }
  | { do: "type"; text: string }
  | { do: "key"; key: "erase" | "enter" }
  | { do: "go"; to: "back" | "home" | "recents" };

export type OrderResult =
  // Respostas do celular.
  | "done" | "failed" | "invalid" | "replay" | "expired" | "turned" | "sensitive" | "busy" | "cancelled" | "off"
  /** Enviar, excluir, confirmar e afins: falta a pessoa confirmar este botão, pelo nome. */
  | { ask: string }
  /** O mesmo, com a confirmação reservada ao dedo dela: o celular já está perguntando. */
  | { finger: string }
  /** O celular não respondeu: não dá para saber se executou. */
  | "silent"
  /** Sem imagem ao vivo nada é enviado: seria comandar às cegas. */
  | "blind";

export interface PictureSize { width: number; height: number }
type Box = { left: number; top: number } & PictureSize;
interface Point { x: number; y: number }
interface Moment extends Point { at: number }

export const MAX_TYPED = 200;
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
    if (message.t === "ack") {
      const label = String(message.label);
      this.waiting.get(message.seq)?.(message.result === "ask" ? { ask: label } : message.result === "finger" ? { finger: label } : message.result as OrderResult);
    }
    if (message.t !== "control") return;
    // Também é o primeiro aviso de um aplicativo que aceita comandos, com a chave ainda desligada.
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
