import { useEffect, useState } from "react";
import type { Order, OrderResult, PictureSize } from "@/lib/mirror-control";

const RESULT_TEXT: Record<OrderResult, string> = {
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

/** Comandar é a terceira decisão da pessoa: depois de transmitir e de ligar a chave no celular, ela liga também no computador. */
export function useCommanding(allowed: boolean, send: SendOrder) {
  const [on, setOn] = useState(false);
  const [notice, setNotice] = useState("");
  // Chave desligada no celular ou transmissão encerrada: para voltar, só ligando aqui de novo.
  useEffect(() => { if (!allowed) setOn(false); }, [allowed]);

  const command: SendOrder = async (order, picture) => {
    setNotice("");
    const result = await send(order, picture);
    setNotice(RESULT_TEXT[result] ?? RESULT_TEXT.silent);
    return result;
  };
  return { on: allowed && on, setOn, notice, command };
}
