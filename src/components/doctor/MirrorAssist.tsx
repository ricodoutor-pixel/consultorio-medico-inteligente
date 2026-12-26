import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { askClaude, captureFrame, MAX_QUESTION, type Exchange } from "@/lib/mirror-assist";
import type { AssistAccess } from "@/lib/phone-mirror";

const ERROR_TEXT: Record<string, string> = {
  assist_not_authorized: "A autorização foi desligada no celular. Nada foi enviado.",
  assist_unavailable: "A orientação do Claude está desligada no servidor. Nada foi enviado.",
  assist_limit: "O limite de imagens foi atingido: 30 por transmissão e 100 por dia.",
  not_paired: "A transmissão terminou. Nada foi enviado.",
  sign_in_required: "Entre de novo na sua conta. Nada foi enviado.",
  refused: "O Claude não respondeu a esta imagem. Tente com outra tela ou outra pergunta.",
};

/**
 * O Claude orienta e a pessoa executa no celular. Só vai a imagem que ela escolheu, conferiu e mandou enviar;
 * a conversa fica na memória desta página e some com a transmissão.
 */
export function MirrorAssist({ access, video }: { access: AssistAccess | null; video: () => HTMLVideoElement | null }) {
  const [question, setQuestion] = useState("");
  const [frame, setFrame] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [log, setLog] = useState<Exchange[]>([]);
  const [notice, setNotice] = useState("");
  const request = useRef<AbortController | null>(null);

  // Autorização retirada no celular, ou transmissão encerrada: a imagem escolhida é descartada e o envio, interrompido.
  useEffect(() => {
    if (!access) setFrame(null);
    return () => request.current?.abort();
  }, [access]);

  const choose = (event: FormEvent) => {
    event.preventDefault();
    const element = video();
    const captured = element && captureFrame(element);
    setNotice(captured ? "" : "A tela do celular ainda não apareceu.");
    setFrame(captured);
  };

  const send = async () => {
    if (!access || !frame) return;
    const controller = new AbortController();
    request.current = controller;
    setSending(true);
    setNotice("");
    const reply = await askClaude(access, question.trim(), frame, log, controller.signal);
    setSending(false);
    if (controller.signal.aborted) return;
    setFrame(null);
    if ("error" in reply) return setNotice(ERROR_TEXT[reply.error] ?? "Não foi possível falar com o Claude agora. Tente de novo.");
    setLog(previous => [...previous, { question: question.trim(), answer: reply.answer }]);
    setQuestion("");
    setNotice(`Restam ${reply.remaining} imagens nesta transmissão.`);
  };

  return <section aria-label="Orientação do Claude" className="space-y-4 rounded-2xl border border-border bg-card p-6 text-sm">
    <h2 className="text-lg font-semibold">Orientação do Claude</h2>
    {!access ? <p className="text-muted-foreground">Desligada. Para usar, ligue no celular a opção “Permitir que o Claude veja imagens desta tela”.</p> : <>
      {log.map((item, index) => <div key={index} className="space-y-1">
        <p className="font-medium">{item.question}</p>
        <p className="whitespace-pre-wrap text-muted-foreground">{item.answer}</p>
      </div>)}
      {frame ? <div className="space-y-3">
        <img src={frame} alt="Imagem escolhida para enviar ao Claude" className="mx-auto max-h-72 rounded-lg border border-border" />
        <p>Só esta imagem e a sua pergunta vão para a Anthropic, dona do Claude. Não envie senha, código, tela de banco nem prontuário de outra pessoa.</p>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => void send()} disabled={sending}>{sending ? "Aguardando o Claude…" : "Conferi, enviar"}</Button>
          <Button variant="outline" onClick={() => setFrame(null)} disabled={sending}>Descartar</Button>
        </div>
      </div> : <form onSubmit={choose} className="space-y-3">
        <label htmlFor="mirror-question" className="block text-muted-foreground">O que você quer fazer no celular? O Claude explica os passos; quem toca é você.</label>
        <Textarea id="mirror-question" value={question} onChange={event => setQuestion(event.target.value)} maxLength={MAX_QUESTION} required rows={3} />
        <Button type="submit" variant="outline" disabled={!question.trim()}>Escolher a imagem atual</Button>
      </form>}
    </>}
    {notice && <p role="status">{notice}</p>}
  </section>;
}
