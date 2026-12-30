import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { useCommanding, SendOrder } from "@/hooks/useCommanding";
import { useStayAwake } from "@/hooks/useStayAwake";
import { ring } from "@/lib/alarm";
import { BRISA_START, BrisaAgent, type Hands, type Step } from "@/lib/brisa-agent";
import { NIGHT_OFF, NightWatch } from "@/lib/brisa-night";
import { callBrisa, type Model, type Pix, type Wallet } from "@/lib/brisa-wallet";
import { MAX_PASTED, typedParts, type Part } from "@/lib/mirror-control";
import { changedBelowTop, jpegOf, sketch, stillFrame, type Sketch } from "@/lib/video-frame";

const ERROR_TEXT: Record<string, string> = {
  sign_in_required: "Entre de novo na sua conta para a Brisa continuar.",
  not_found: "Esta transmissão não vale mais. Gere outro QR Code.",
  not_paired: "A transmissão terminou.",
  brisa_off: "A Brisa está desligada no servidor.",
  brisa_not_authorized: "A autorização da Brisa foi desligada no celular. Ligue nele para continuar.",
  no_credit: "O saldo não paga o próximo passo. Coloque crédito e tente de novo.",
  step_running: "A Brisa está trabalhando em outra janela desta conta.",
  brisa_busy: "A IA do Google está cheia agora. Espere um minuto e tente de novo.",
  brisa_cut: "A resposta ficou comprida demais e foi cortada. Tente de novo ou peça uma parte por vez.",
  refused: "A IA do Google se recusou a continuar a partir desta tela. Veja você mesmo o que há nela.",
  invalid_request: "Este pedido não coube. Comece uma conversa nova.",
  offline: "Não consegui falar com o servidor. Confira a internet deste computador.",
  unavailable: "O modo noite ainda não foi ativado no servidor.",
  pix_off: "A recarga por Pix está desligada no servidor.",
  invalid_amount: "Este valor não é aceito.",
  too_many_topups: "Muitos Pix gerados em pouco tempo. Tente de novo em uma hora.",
};
export const brisaError = (code: string) => ERROR_TEXT[code] ?? "A Brisa não conseguiu agora. Você não pagou por esta tentativa.";

const SIGNS_OUT = "Por segurança, contas de administrador saem sozinhas depois de 30 minutos sem uso, e a Brisa pararia junto. Para a noite, entre com uma conta de médico.";

/** Quanto a tela leva para mostrar o efeito de um toque e o de abrir um aplicativo. */
const SHOWS_MS = 700;
const OPENS_MS = 1_500;
/** O vídeo mostra a tela com atraso. Sem medida ainda, e no máximo. */
const USUAL_DELAY_MS = 300;
const MAX_DELAY_MS = 3_000;
const SETTLES_MS = 4_000;
/** Num celular lento, um aplicativo leva segundos para abrir, e até lá o celular não tem o que conferir. */
const READABLE_MS = 6_000;
const RETURNS_MS = 120_000;
const WAIT_TURN_MS = 2_500;
const PIX_CHECK_MS = 4_000;
const NIGHT_LOOK_MS = 2_000;

const pause = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));
const hour = () => new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

interface Options {
  userId: string;
  available: boolean;
  /** A sessão, enquanto a pessoa autoriza a Brisa no celular. */
  session: string | null;
  /** Por que a transmissão acabou. */
  ended: string | null;
  commanding: ReturnType<typeof useCommanding>;
  order: SendOrder;
  /** Estende a transmissão para a noite, ou desiste disso. Devolve o motivo, se não deu. */
  extend: (on: boolean) => Promise<string>;
  video: RefObject<HTMLVideoElement>;
  live: boolean;
  /** Atraso da imagem, em milissegundos. */
  delay: number | undefined;
  /** Quando a pessoa tocou no próprio celular, durante a noite. */
  touched: number | undefined;
  /** O site encerra sozinho o login desta conta quando ninguém mexe na página. */
  signsOutIdle: boolean;
}

/** Liga a Brisa a este celular: os olhos são o vídeo, as mãos são as do mouse, e quem pensa é o servidor. */
export function useBrisa(options: Options) {
  const { userId, available, session, ended, touched } = options;
  const [state, setState] = useState(BRISA_START);
  const [night, setNight] = useState(NIGHT_OFF);
  /** Por que o alarme está tocando. */
  const [calling, setCalling] = useState("");
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [model, setModel] = useState<Model>("carbon");
  const [pix, setPix] = useState<Pix | null>(null);
  /** Com os comandos ligados, ela age; sem eles, vê e explica. */
  const mode: "age" | "orienta" = options.commanding.on ? "age" : "orienta";
  const current = { ...options, mode, model, busy: state.busy, healthAlarm: wallet?.health_alarm === true };
  const latest = useRef(current);
  useEffect(() => { latest.current = current; });

  const [{ agent, watch, alarm }] = useState(() => {
    const tell = (order: Parameters<SendOrder>[0]) => { if (latest.current.mode === "age") void latest.current.order(order); };

    let silence: (() => void) | null = null;
    /** Toca aqui e no celular, e só para quando a pessoa atende: a transmissão pode até cair no meio. */
    const alarm = {
      start(why: string) {
        silence ??= ring();
        setCalling(why);
        tell({ do: "alarm", on: true });
      },
      stop() {
        if (!silence) return;
        silence();
        silence = null;
        setCalling("");
        tell({ do: "alarm", on: false });
      },
    };

    /** O celular confere a tela de agora e diz o que cobrir. Sem uma resposta clara, nenhuma imagem sai daqui. */
    const survey = async (): Promise<Part[] | "sensitive" | "gone"> => {
      for (const until = Date.now() + READABLE_MS; ; await pause(500)) {
        const result = await latest.current.order({ do: "look" });
        if (typeof result !== "string") return "cover" in result ? result.cover : "gone";
        if (result === "sensitive") return "sensitive";
        if (result === "off" || result === "cancelled") return "gone";
        // O celular respondeu que não consegue ler a tela: para a Brisa, é como se fosse protegida.
        if (Date.now() > until) return result === "failed" && latest.current.live ? "sensitive" : "gone";
      }
    };

    let opened = false;
    const hands: Hands = {
      async think(history: Step[]) {
        const ask = () => {
          const { session, mode, model } = latest.current;
          return session ? callBrisa<{ steps: Step[]; charged: number; balance?: number }>("passo", { session, mode, model, steps: history }) : { steps: [], charged: 0, balance: undefined, error: "brisa_not_authorized" };
        };
        let reply = await ask();
        // Um passo por vez em cada conta: o anterior, interrompido aqui, pode ainda estar terminando no servidor.
        for (let i = 0; i < 6 && reply.error === "step_running"; i++) {
          await pause(WAIT_TURN_MS);
          reply = await ask();
        }
        const { error, charged = 0, balance, steps } = reply;
        if (typeof balance === "number") setWallet(now => now && { ...now, balance });
        watch.paid(charged);
        if (error) {
          // O Gemini se cala diante de certos assuntos, e um deles é alguém falando em se matar.
          const urgent = error === "refused" && latest.current.healthAlarm;
          return { error: brisaError(error), code: error, charged, ...(urgent && { urgent }) };
        }
        watch.worked();
        return { steps, charged };
      },
      async look() {
        const delay = Math.min(latest.current.delay ?? USUAL_DELAY_MS, MAX_DELAY_MS);
        const least = (opened ? OPENS_MS : SHOWS_MS) + delay;
        opened = false;
        for (const until = Date.now() + RETURNS_MS; !latest.current.live;) {
          if (Date.now() > until) return { hidden: "gone" };
          await pause(500);
        }
        const video = () => latest.current.video.current;
        if (latest.current.mode === "orienta") {
          const frame = await stillFrame(video, least, SETTLES_MS);
          return frame ? { image: jpegOf(frame, []), size: frame.size } : { hidden: "gone" };
        }
        await pause(least);
        for (let attempt = 0; attempt < 3; attempt++) {
          const before = await survey();
          if (!Array.isArray(before)) return { hidden: before };
          const frame = await stillFrame(video, delay, SETTLES_MS);
          if (!frame) return { hidden: "gone" };
          // Enquanto a imagem era feita, a tela pode ter mudado, e o que é para cobrir já estaria em outro lugar.
          const after = await survey();
          if (!Array.isArray(after)) return { hidden: after };
          if (JSON.stringify(before) === JSON.stringify(after)) return { image: jpegOf(frame, after), size: frame.size };
        }
        return { hidden: "sensitive" };
      },
      act(order, picture) {
        opened = order.do === "open";
        return latest.current.commanding.direct(order, picture);
      },
      async write(text) {
        if (text.length > MAX_PASTED) return "invalid";
        for (const part of typedParts(text)) {
          const result = await latest.current.commanding.direct({ do: "type", text: part, into: "end" });
          if (result !== "done") return result;
        }
        return "done";
      },
      answered() {
        const { commanding } = latest.current;
        const answer = commanding.answered();
        // De noite não há quem confirme um envio.
        if (watch.working) commanding.dismiss();
        return answer;
      },
      alarm: alarm.start,
      away: waiting => (watch.working ? watch.away(waiting) : undefined),
      pause,
    };
    const agent = new BrisaAgent(hands, setState);

    const watch: NightWatch<Sketch> = new NightWatch<Sketch>({
      now: Date.now,
      glance() {
        const { live, video, mode } = latest.current;
        return live && mode === "age" && video.current?.videoWidth ? sketch(video.current) : null;
      },
      differs: changedBelowTop,
      round: text => agent.ask(text, `Volta das ${hour()}`),
      alarm: alarm.start,
      ended() {
        tell({ do: "night", on: false });
        void latest.current.extend(false);
      },
    }, setNight);
    return { agent, watch, alarm };
  });

  // Outra conta neste computador não vê a conversa da anterior, e quem sai da página não deixa nada tocando.
  useEffect(() => () => {
    watch.finish();
    agent.clear();
    alarm.stop();
  }, [agent, watch, alarm, userId]);
  useEffect(() => { if (ended) watch.over(ended); }, [watch, ended]);
  useEffect(() => {
    if (session) return;
    watch.finish("A autorização da Brisa foi desligada no celular.");
    agent.stop("A transmissão ou a autorização no celular terminou, então parei.");
  }, [agent, watch, session]);
  useEffect(() => {
    if (!night.on) return;
    const timer = setInterval(() => watch.tick(latest.current.busy), NIGHT_LOOK_MS);
    return () => clearInterval(timer);
  }, [night.on, watch]);
  // Quem está com o celular na mão cuida das próprias mensagens. O alarme continua: só um clique aqui diz que ela já viu.
  useEffect(() => {
    if (!touched) return;
    const { working } = watch;
    watch.person();
    if (working) agent.stop("Você pegou o celular, então parei. Volto quando você terminar.");
  }, [agent, watch, touched]);
  useStayAwake(night.on);

  const refresh = useCallback(async () => {
    const seen = await callBrisa<Wallet>("saldo");
    if (seen.error) return;
    setWallet(seen);
    // Pago, ou vencido: o QR Code do Pix sai da tela.
    setPix(open => (open && seen.pending?.topup === open.topup ? open : null));
  }, []);
  // De novo a cada vez que ela termina: o extrato mudou.
  useEffect(() => { if (available && !state.busy) void refresh(); }, [available, userId, state.busy, refresh]);
  useEffect(() => { if (!available) setWallet(null); }, [available]);
  useEffect(() => {
    if (!pix) return;
    const timer = setInterval(() => void refresh(), PIX_CHECK_MS);
    return () => clearInterval(timer);
  }, [pix, refresh]);

  /** A pessoa está aqui: o alarme cala e a noite espera. */
  const here = useCallback(() => {
    alarm.stop();
    watch.person();
  }, [alarm, watch]);

  return {
    ...state, mode, model, setModel, wallet, refresh, pix, night, calling,
    closePix: () => setPix(null),
    /** "Já vi": cala o alarme, sem mexer no que ela está fazendo. */
    seen: alarm.stop,
    ask: (text: string) => { here(); agent.ask(text); },
    resume: () => { here(); agent.resume(); },
    refuse: () => { here(); agent.refuse(); },
    clear: () => { here(); agent.clear(); },
    stop: () => {
      here();
      latest.current.commanding.dismiss();
      agent.stop("Parei.");
    },
    /** A pessoa pegou o mouse: dois ao mesmo tempo no mesmo celular dá errado. */
    interrupt: useCallback(() => {
      here();
      agent.stop("Você mexeu no celular, então parei. Diga como quer continuar.");
    }, [agent, here]),
    /** `budget` em reais. `wake`: tocar o alarme também se ela parar sozinha. Devolve o aviso, se não deu. */
    async startNight(budget: number, wake: boolean): Promise<string> {
      if (latest.current.signsOutIdle) return SIGNS_OUT;
      const error = await latest.current.extend(true);
      if (error) return brisaError(error);
      void latest.current.order({ do: "night", on: true });
      watch.start(budget * 1_000_000, wake);
      return "";
    },
    stopNight: () => {
      watch.finish("Você desligou o modo noite.");
      agent.stop("Parei.");
    },
    /** Gera o Pix. Devolve o aviso, se não deu. */
    async topUp(cents: number): Promise<string> {
      const made = await callBrisa<Pix>("recarga", { cents });
      if (made.error) return brisaError(made.error);
      setPix(made);
      return "";
    },
  };
}
