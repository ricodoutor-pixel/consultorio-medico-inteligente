import { useCallback, useEffect, useRef, useState } from "react";
import { MAX_PASTED, OrderLine, typedParts, type Order, type OrderResult, type PictureSize, type Question } from "@/lib/mirror-control";
import { addToLog, clearLog, readLog, type LogEntry } from "@/lib/mirror-log";

const RESULT_TEXT: Record<Extract<OrderResult, string>, string> = {
  done: "Feito no celular.",
  failed: "O celular não conseguiu executar. Para escrever, toque antes no campo.",
  invalid: "O celular recusou este comando. Se o aplicativo dele é de uma versão anterior, atualize.",
  replay: "O celular recusou este comando.",
  expired: "O comando demorou demais e foi descartado. Tente de novo.",
  turned: "A tela do celular girou. Espere a imagem nova e tente de novo.",
  sensitive: "Faça no celular. Senha, banco, pagamento, código de verificação, permissão e configurações só funcionam com o dedo, no próprio aparelho.",
  button: "Assim enviaria ou pagaria sem perguntar. Clique no próprio botão, na imagem.",
  oneline: "Este campo do celular só tem uma linha.",
  noapp: "Não achei este aplicativo no celular.",
  busy: "O celular ainda está executando os comandos anteriores. Espere um instante.",
  cancelled: "Os comandos foram desligados e este foi cancelado.",
  off: "Os comandos foram desligados no celular.",
  silent: "O celular não confirmou. Olhe a imagem antes de repetir.",
  blind: "Sem imagem ao vivo, o comando não foi enviado.",
};

export type SendOrder = (order: Order, picture?: PictureSize) => Promise<OrderResult>;
/** `quiet`: a rodinha e o teclado mandam muitos em seguida; só o que deu errado é avisado. */
export type Command = (order: Order, picture?: PictureSize, quiet?: boolean) => Promise<OrderResult>;
type Tap = Extract<Order, { do: "tap" }>;
interface Asked { question: Question; tap: Tap; picture?: PictureSize }
/** O que aconteceu com uma pergunta: a pessoa confirmou e o celular fez, ela desistiu, ou o celular não fez. */
export type Answer = "done" | "cancelled" | "failed";

/** O que o próximo clique na imagem será. Depois dele, volta ao toque comum. */
export type Touch = "tap" | "hold" | "twice";

/** A chave que a pessoa liga no celular é a autorização. Aqui os comandos já começam ligados, e dá para desligar sem ir até ele. */
export function useCommanding(userId: string, allowed: boolean, send: SendOrder) {
  const [on, setOn] = useState(false);
  const [notice, setNotice] = useState("");
  const [touch, setTouch] = useState<Touch>("tap");
  const [log, setLog] = useState<LogEntry[]>([]);
  const [asked, setAsked] = useState<Asked | null>(null);
  // A pergunta que vale neste instante: a resposta do celular pode chegar antes de o React a desenhar.
  const open = useRef<Asked | null>(null);
  const show = useCallback((next: Asked | null) => { open.current = next; setAsked(next); }, []);
  /** Quem espera a pessoa responder à pergunta: a Enfª Brisa, que não responde por ela. */
  const expecting = useRef<((answer: Answer) => void)[]>([]);
  const settle = useCallback((answer: Answer) => expecting.current.splice(0).forEach(tell => tell(answer)), []);

  /** Tira a pergunta da tela sem que a pessoa tenha confirmado. */
  const giveUp = useCallback(() => {
    if (!open.current) return;
    setLog(addToLog(userId, { ...open.current.question, result: "cancelled" }));
    show(null);
    settle("cancelled");
  }, [userId, show, settle]);

  useEffect(() => setLog(readLog(userId)), [userId]);
  useEffect(() => setOn(allowed), [allowed]);

  const run = async (order: Order, picture: PictureSize | undefined, quiet: boolean, late: boolean) => {
    // O segundo clique de quem deu dois num botão que pergunta: a pergunta já está na tela.
    if (open.current && order.do === "tap" && order.again) return "done";
    setNotice("");
    // Qualquer outro comando, menos a própria resposta, desiste da pergunta.
    giveUp();
    const result = late ? "expired" : await send(order, picture);
    if (typeof result === "string") {
      if (!quiet || result !== "done") setNotice(RESULT_TEXT[result] ?? RESULT_TEXT.silent);
    } else if ("ask" in result) show({ question: result.ask, tap: order as Tap, picture });
    else if ("finger" in result) setNotice(`Falta o seu toque: responda no celular se pode tocar em “${result.finger}”.`);
    return result;
  };
  const latest = useRef(run);
  useEffect(() => { latest.current = run; });
  const [line] = useState(() => new OrderLine((...order) => latest.current(...order)));
  useEffect(() => {
    if (on) return;
    line.clear();
    giveUp();
  }, [on, line, giveUp]);

  const command: Command = (order, picture, quiet) => {
    if (order.do !== "tap" || order.again || order.sure || touch === "tap") return line.push(order, picture, quiet);
    setTouch("tap");
    const { x, y } = order;
    return line.push(touch === "hold" ? { do: "tap", x, y, hold: true } : { do: "tap", x, y, twice: true }, picture, quiet);
  };

  /** Uma confirmação, um toque. Se o que estava na tela mudou desde a pergunta, o celular não toca e pergunta de novo. */
  const confirm = async () => {
    if (!open.current) return;
    const { question, tap, picture } = open.current;
    show(null);
    const result = await command({ ...tap, again: undefined, sure: question.sure }, picture);
    // Outra pergunta, porque o que estava na tela mudou: quem espera, continua esperando.
    if (typeof result !== "string" && "ask" in result) return;
    const done = result === "done";
    settle(done ? "done" : "failed");
    if (typeof result !== "string") return;
    setLog(addToLog(userId, { ...question, result: done ? "done" : "failed" }));
    if (done) setNotice(`Feito: o celular tocou em “${question.label}”. Confira na imagem.`);
  };

  /** Escreve no campo selecionado, em partes seguidas; se uma não entrar, as outras não vão. Devolve se entrou tudo. */
  const write = async (text: string, into: "end" | "all") => {
    if (text.length > MAX_PASTED) {
      setNotice(`É texto demais para uma vez. O limite é de ${MAX_PASTED} letras.`);
      return false;
    }
    const parts = typedParts(text).map((part, i) => command({ do: "type", text: part, into: i === 0 ? into : "end" }));
    return parts.length > 0 && (await Promise.all(parts)).every(result => result === "done");
  };

  return {
    on: allowed && on, setOn, notice, setNotice, touch, setTouch, command, write,
    question: asked && { question: asked.question, confirm, cancel: giveUp },
    /** Desiste da pergunta que estiver aberta neste instante, desenhada ou não. */
    dismiss: giveUp,
    /** O mesmo caminho do mouse, para a Enfª Brisa: sem o "próximo clique" que a pessoa tiver escolhido. */
    direct: useCallback((order: Order, picture?: PictureSize) => line.push(order, picture), [line]),
    /** A resposta que a pessoa der à pergunta que está na tela. */
    answered: useCallback(() => new Promise<Answer>(resolve => { if (open.current) expecting.current.push(resolve); else resolve("cancelled"); }), []),
    log, clearLog: () => setLog(clearLog(userId)),
  };
}
