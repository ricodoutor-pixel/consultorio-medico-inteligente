import type { Waiting } from "@/lib/brisa-agent";

/**
 * Modo noite: a pessoa descansa e a Enfª Brisa confere as mensagens. Ela deixa as respostas escritas, sem enviar, e toca o
 * alarme se algo parecer grave. Só trabalha quando a imagem do celular muda: tela parada não gasta nada.
 */
export interface NightState {
  on: boolean;
  rounds: number;
  /** Em milionésimos de real, como o saldo. */
  spent: number;
  budget: number;
  /** Por que terminou. */
  note: string;
}
export const NIGHT_OFF: NightState = { on: false, rounds: 0, spent: 0, budget: 0, note: "" };
/** Quanto gastar numa noite, em reais. */
export const NIGHT_BUDGETS = [10, 20, 40];

/** Quem escreve costuma mandar várias mensagens seguidas. */
const LULL_MS = 45_000;
/** Terminada uma volta, a tela ainda se acomoda. */
const SETTLE_MS = 5_000;
/** A pessoa mexeu no celular ou falou com a Brisa: a noite espera. */
const PERSON_MS = 5 * 60_000;
const RETRY_MS = 5 * 60_000;
const MAX_FAILURES = 3;
/** Mesmo sem ver nada mudar. */
const AT_LEAST_EVERY_MS = 60 * 60_000;
const LOST_MS = 5 * 60_000;

const ROUND = `VOLTA DO MODO NOITE. A pessoa está descansando e não vai responder agora.
Confira o que chegou desde a última volta no WhatsApp Business e no WhatsApp, e abra a barra de avisos para ver os outros aplicativos de mensagem. Se não chegou nada, não abra nada.
Em cada conversa particular com mensagem nova: abra, leia, deixe a resposta escrita no campo, sem tocar em enviar, e volte para a lista. Não abra grupos. Não envie, não publique, não ligue e não apague nada.
Se uma mensagem indicar risco à saúde ou à vida de alguém, chame na hora pedir_ajuda com urgente verdadeiro, dizendo de quem é e em que aplicativo, e não escreva nada nessa conversa.
Termine com a lista de conversas do WhatsApp Business na tela. No fim, diga em uma linha por conversa o que deixou pronto e o que precisa da pessoa.`;

/** Quem encerrou a transmissão estava acordado: não há por que chamar. */
const BY_PERSON = new Set(["computer_stopped", "phone_stopped", "signed_out", "replaced"]);

interface World<View> {
  now(): number;
  /** A tela agora, em miniatura. Nulo sem imagem ao vivo ou sem os comandos: não há como cuidar de nada. */
  glance(): View | null;
  differs(before: View, now: View): boolean;
  /** Começa uma volta. */
  round(text: string): void;
  alarm(why: string): void;
  /** A noite terminou: o celular e o servidor voltam ao normal. */
  ended(): void;
}

export class NightWatch<View> {
  private state = NIGHT_OFF;
  private wake = true;
  /** Quando começa a próxima volta. */
  private due = 0;
  /** Até quando a pessoa está usando o celular. */
  private quiet = 0;
  /** A tela parada com que se compara. */
  private still: View | null = null;
  private seenAt = 0;
  private restedAt = 0;
  private failures = 0;
  /** O trabalho em andamento é uma volta, e não um pedido da pessoa. */
  working = false;

  constructor(private readonly world: World<View>, private readonly onState: (state: NightState) => void) {}

  /** `wake`: tocar o alarme também se o modo noite parar sozinho. */
  start(budget: number, wake: boolean): void {
    this.wake = wake;
    this.due = this.seenAt = this.world.now();
    this.quiet = this.failures = 0;
    this.still = null;
    this.update({ ...NIGHT_OFF, on: true, budget });
  }

  finish(note = "", wake = false): void {
    if (!this.state.on) return;
    this.working = false;
    this.update({ on: false, note });
    this.world.ended();
    if (wake && this.wake) this.world.alarm(`O modo noite parou. ${note}`);
  }

  /** A transmissão acabou. */
  over(reason: string): void {
    if (reason === "time_limit") return this.finish("A noite chegou ao limite de 10 horas.");
    this.finish("A transmissão do celular terminou.", !BY_PERSON.has(reason));
  }

  /** A pessoa está aqui. Uma volta interrompida recomeça quando ela terminar. */
  person(): void {
    const now = this.world.now();
    if (this.working) this.due = now;
    this.working = false;
    this.quiet = now + PERSON_MS;
  }

  paid(amount: number): void {
    if (!this.state.on || !amount) return;
    this.update({ spent: this.state.spent + amount });
  }

  /** De tempos em tempos. `busy`: a Brisa está trabalhando. */
  tick(busy: boolean): void {
    if (!this.state.on) return;
    const now = this.world.now();
    const view = this.world.glance();
    if (view) this.seenAt = now;
    else if (now - this.seenAt > LOST_MS) return this.finish("O celular parou de responder.", true);
    if (busy) {
      this.restedAt = now;
      this.still = null;
      return;
    }
    this.working = false;
    if (this.state.spent >= this.state.budget) return this.finish("O valor separado para esta noite acabou.", true);
    if (!view || now < this.quiet) {
      this.still = null;
      return;
    }
    if (now >= this.due) return this.work(now);
    if (now - this.restedAt < SETTLE_MS) return;
    this.still ??= view;
    if (this.world.differs(this.still, view)) this.due = Math.min(this.due, now + LULL_MS);
  }

  /** O que se responde à Brisa no lugar da pessoa. Nulo: não autoriza, ou a volta acaba aqui. */
  away({ kind, urgent, code }: Waiting): string | null {
    if (kind === "help") {
      return urgent
        ? "O alarme está tocando para a pessoa. Não escreva nada nessa conversa e siga com as outras."
        : "A pessoa está descansando e não pode ajudar agora. Deixe isto de lado, siga com as outras conversas e conte no fim.";
    }
    if (kind === "more") return this.state.spent < this.state.budget ? "" : null;
    if (kind !== "error") return null;
    this.failures += 1;
    if (code === "no_credit") this.finish("O saldo acabou.", true);
    else if (this.failures >= MAX_FAILURES) this.finish("A Brisa não conseguiu trabalhar.", true);
    else this.due = this.world.now() + RETRY_MS;
    return null;
  }

  /** O Gemini respondeu: as falhas de antes passaram. */
  worked(): void {
    this.failures = 0;
  }

  private work(now: number): void {
    this.due = now + AT_LEAST_EVERY_MS;
    this.still = null;
    this.working = true;
    this.update({ rounds: this.state.rounds + 1 });
    this.world.round(ROUND);
  }

  private update(change: Partial<NightState>): void {
    this.state = { ...this.state, ...change };
    this.onState(this.state);
  }
}
