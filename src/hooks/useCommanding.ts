import { useEffect, useState } from "react";
import type { Order, OrderResult, PictureSize } from "@/lib/mirror-control";

const RESULT_TEXT: Record<Extract<OrderResult, string>, string> = {
  done: "Feito no celular.",
  failed: "O celular não conseguiu executar. Para escrever, toque antes no campo.",
  invalid: "O celular recusou este comando.",
  replay: "O celular recusou este comando.",
  expired: "O comando demorou demais e foi descartado. Tente de novo.",
  turned: "A tela do celular girou. Espere a imagem nova e tente de novo.",
  sensitive: "Isto só pode ser feito com o dedo, no próprio celular.",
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

/** A chave que a pessoa liga no celular é a autorização. Aqui os comandos já começam ligados, e dá para desligar sem ir até ele. */
export function useCommanding(allowed: boolean, send: SendOrder) {
  const [on, setOn] = useState(false);
  const [notice, setNotice] = useState("");
  const [asked, setAsked] = useState<{ label: string; tap: Tap; picture?: PictureSize } | null>(null);
  useEffect(() => setOn(allowed), [allowed]);
  useEffect(() => { if (!on) setAsked(null); }, [on]);

  const command: Command = async (order, picture, quiet) => {
    setNotice("");
    setAsked(null);
    const result = await send(order, picture);
    if (typeof result === "string") {
      if (!quiet || result !== "done") setNotice(RESULT_TEXT[result] ?? RESULT_TEXT.silent);
    } else if ("ask" in result) setAsked({ label: result.ask, tap: order as Tap, picture });
    else setNotice(`Falta o seu toque: responda no celular se pode tocar em “${result.finger}”.`);
    return result;
  };
  /** O celular quer uma confirmação para aquele botão. Se outro tiver tomado o lugar dele, o celular pergunta de novo. */
  const question = asked && {
    label: asked.label,
    confirm: () => void command({ ...asked.tap, sure: asked.label }, asked.picture),
    cancel: () => setAsked(null),
  };
  return { on: allowed && on, setOn, notice, command, question };
}
