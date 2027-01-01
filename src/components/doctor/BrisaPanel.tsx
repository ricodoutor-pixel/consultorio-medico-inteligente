import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Mic, MicOff, Volume2, VolumeX } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import brisaPhoto from "@/assets/brisa-enfermeira.webp";
import type { useBrisa } from "@/hooks/useBrisa";
import type { Line } from "@/lib/brisa-agent";
import { primeHumanVoice, speakHuman, stopHumanVoice } from "@/lib/brisa-human-voice";
import { NIGHT_BUDGETS } from "@/lib/brisa-night";
import { reais, TOPUPS, type Model, type Wallet } from "@/lib/brisa-wallet";
import { PIX_RECEIVER_NOTICE } from "../../../supabase/functions/_shared/payment-catalog";

type SpeechRecognitionCtor = new () => {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((event: { results: ArrayLike<{ isFinal?: boolean; 0: { transcript?: string } }> }) => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: SpeechRecognitionCtor; webkitSpeechRecognition?: SpeechRecognitionCtor };
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

/** Sugestões: preenchem a caixa, e a pessoa completa e envia. */
const IDEAS = {
  age: [
    ["Analisar tela", "Olhe a tela atual do meu celular e me diga se há alguma pendência, alerta ou algo fora do comum."],
    ["Ver o que chegou", "Sem abrir as conversas, veja o que chegou hoje no WhatsApp Business e me diga quem está esperando resposta."],
    ["Responder mensagens", "Abra a primeira conversa não lida do WhatsApp Business, leia e escreva uma resposta. Eu confirmo antes de enviar."],
    ["Deixar respostas prontas", "Abra as conversas não lidas do WhatsApp Business, uma por vez. Em cada uma, deixe a resposta escrita no campo e volte sem enviar. No fim, diga quais ficaram prontas e quais precisam de mim."],
    ["Organizar e-mails", "Abra o Gmail e me diga quais e-mails de hoje pedem resposta. Separe os que parecem propaganda, para eu decidir quais apagar."],
    ["Criar postagem", "Escreva a legenda de uma postagem educativa e prepare no Instagram, com a última foto da galeria. Assunto: "],
    ["Publicar vídeo", "Abra o TikTok e prepare a publicação do último vídeo da galeria, com uma legenda sobre: "],
  ],
  orienta: [
    ["Analisar tela", "Olhe a tela atual do meu celular e me diga se há alguma pendência, alerta ou algo fora do comum."],
    ["O que faço nesta tela?", "O que eu faço nesta tela para "],
    ["Escrever uma resposta", "Escreva uma resposta para a última mensagem desta conversa."],
    ["Escrever uma legenda", "Escreva a legenda de uma postagem educativa sobre: "],
  ],
} as const;

const MODELS: readonly (readonly [Model, string])[] = [["carbon", "Mais capaz"], ["helium", "Mais barata"]];
const MOVES: Record<Wallet["statement"][number]["kind"], string> = { recarga: "Pix recebido", uso: "Uso", estorno: "Pix devolvido", ajuste: "Ajuste" };
const day = (iso: string) => iso.split("-").reverse().slice(0, 2).join("/");
const MAX_ASK = 4_000;

interface Props extends ReturnType<typeof useBrisa> {
  /** A pessoa ligou a Brisa no celular. */
  granted: boolean;
}

export function BrisaPanel({ granted, lines, busy, waiting, mode, model, setModel, wallet, pix, closePix, topUp, ask, resume, refuse, stop, clear, night, startNight, stopNight }: Props) {
  const [text, setText] = useState("");
  const [paying, setPaying] = useState(false);
  const [voiceOn, setVoiceOn] = useState(true);
  const [speaking, setSpeaking] = useState(false);
  const [listening, setListening] = useState(false);
  const [micNote, setMicNote] = useState("");
  const end = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const lastSpokenRef = useRef(lines.length);
  const recRef = useRef<InstanceType<SpeechRecognitionCtor> | null>(null);
  const finalTranscriptRef = useRef("");
  const hasSpeechRec = getSpeechRecognitionCtor() !== null;
  useEffect(() => { end.current?.scrollIntoView({ block: "nearest" }); }, [lines, waiting]);
  const broke = wallet !== null && wallet.balance === 0;

  useEffect(() => () => {
    stopHumanVoice();
    try { recRef.current?.abort(); } catch { /* noop */ }
  }, []);

  // Fala automaticamente cada nova resposta da Enfª Brisa quando a voz está ligada.
  useEffect(() => {
    if (lines.length < lastSpokenRef.current) {
      lastSpokenRef.current = lines.length;
      return;
    }
    if (lines.length === lastSpokenRef.current) return;
    const newlyAdded = lines.slice(lastSpokenRef.current);
    lastSpokenRef.current = lines.length;
    if (!voiceOn) return;
    const lastBrisa = [...newlyAdded].reverse().find(l => l.from === "brisa");
    if (!lastBrisa?.text.trim()) return;
    speakHuman(lastBrisa.text, {
      agent: "brisa",
      onStart: () => setSpeaking(true),
      onEnd: () => setSpeaking(false),
      onError: () => setSpeaking(false),
    });
  }, [lines, voiceOn]);

  const toggleVoice = () => {
    if (voiceOn) {
      stopHumanVoice();
      setSpeaking(false);
      setVoiceOn(false);
    } else {
      primeHumanVoice();
      setVoiceOn(true);
    }
  };

  const replayLine = (content: string) => {
    primeHumanVoice();
    speakHuman(content, {
      agent: "brisa",
      onStart: () => setSpeaking(true),
      onEnd: () => setSpeaking(false),
      onError: () => setSpeaking(false),
    });
  };

  const toggleMic = () => {
    if (listening) {
      try { recRef.current?.stop(); } catch { /* noop */ }
      setListening(false);
      return;
    }
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      setMicNote("Seu navegador não suporta ditado por voz. Use Chrome ou Edge.");
      return;
    }
    primeHumanVoice();
    stopHumanVoice();
    setSpeaking(false);
    setMicNote("");
    finalTranscriptRef.current = "";
    try {
      const rec = new Ctor();
      rec.lang = "pt-BR";
      rec.interimResults = true;
      rec.continuous = false;
      rec.onresult = (event) => {
        let combined = "";
        let finalOnly = "";
        for (let i = 0; i < event.results.length; i++) {
          const piece = event.results[i]?.[0]?.transcript ?? "";
          combined += piece;
          if (event.results[i]?.isFinal) finalOnly += piece;
        }
        const cleaned = combined.trim();
        if (cleaned) setText(cleaned);
        if (finalOnly.trim()) finalTranscriptRef.current = finalOnly.trim();
      };
      rec.onerror = (event) => {
        if (event.error === "not-allowed") {
          setMicNote("Permita o acesso ao microfone no navegador para falar com a Brisa.");
        } else if (event.error !== "no-speech" && event.error !== "aborted") {
          setMicNote("Não consegui ouvir agora. Tente novamente ou digite o pedido.");
        }
        setListening(false);
      };
      rec.onend = () => {
        setListening(false);
        const spoken = finalTranscriptRef.current.trim();
        finalTranscriptRef.current = "";
        if (spoken && !broke) {
          ask(spoken.slice(0, MAX_ASK));
          setText("");
        }
      };
      recRef.current = rec;
      rec.start();
      setListening(true);
    } catch {
      setMicNote("Não foi possível iniciar o microfone neste aparelho.");
      setListening(false);
    }
  };

  const send = (event?: FormEvent) => {
    event?.preventDefault();
    if (!text.trim()) return;
    if (voiceOn) primeHumanVoice();
    ask(text.trim());
    setText("");
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    send();
  };
  const suggest = (idea: string) => {
    setText(idea);
    box.current?.focus();
  };

  return <section aria-label="Enfª Brisa" className="flex flex-col gap-4 rounded-2xl border border-border bg-card p-5 text-sm [&_p]:text-sm">
    <header className="flex flex-wrap items-center gap-3">
      <img src={brisaPhoto} alt="" width={48} height={48} className="h-12 w-12 rounded-full object-cover object-top" />
      <div className="min-w-0 flex-1">
        <h2 className="text-lg font-semibold leading-tight">Enfª Brisa</h2>
        <p className="text-muted-foreground">Assistente virtual · voz e tela</p>
      </div>
      <Button type="button" variant="outline" size="sm" onClick={toggleVoice} aria-pressed={voiceOn} title={voiceOn ? "Desligar resposta por voz" : "Ligar resposta por voz"}>
        {voiceOn ? <Volume2 className="mr-1.5 h-4 w-4 text-primary" /> : <VolumeX className="mr-1.5 h-4 w-4 text-muted-foreground" />}
        {voiceOn ? "Voz ligada" : "Voz desligada"}
      </Button>
      {wallet && <Button variant="outline" onClick={() => setPaying(value => !value)} aria-expanded={paying || pix !== null}>
        Saldo {reais(wallet.balance)}
      </Button>}
    </header>

    {wallet && (paying || pix) && <TopUp wallet={wallet} pix={pix} topUp={topUp} close={() => { setPaying(false); closePix(); }} />}

    {!granted ? <p>Para ela ver a tela e ajudar, ligue no celular “Usar a Enfª Brisa”, no aplicativo Planta y Raiz.</p> : <>
      {lines.length > 0
        ? <div role="log" aria-label="Conversa com a Brisa" className="max-h-[max(16rem,45dvh)] space-y-3 overflow-auto rounded-xl border border-border bg-background p-3">
          {lines.map((line, i) => <Said key={i} line={line} onReplay={line.from === "brisa" ? () => replayLine(line.text) : undefined} />)}
          <div ref={end} />
        </div>
        : <div className="space-y-3">
          <p>{mode === "age"
            ? "Diga o que precisa e ela faz no seu celular. Antes de enviar, publicar, ligar ou apagar, ela sempre espera o seu sim."
            : "Este celular só mostra a tela: ela vê e explica, e quem toca é você. Cada pergunta leva a imagem que está na janela."}</p>
          <div className="flex flex-wrap gap-2">
            {IDEAS[mode].map(([label, idea]) => <Button key={label} variant="outline" size="sm" onClick={() => suggest(idea)}>{label}</Button>)}
          </div>
        </div>}

      {waiting && <div role={waiting.urgent ? "alert" : "status"} className={`space-y-3 rounded-xl border p-3 ${waiting.urgent ? "border-destructive bg-destructive/10" : "border-primary"}`}>
        {waiting.urgent && <p className="font-semibold">Atenção: veja agora</p>}
        <p className="whitespace-pre-wrap break-words">{waiting.text}</p>
        {waiting.kind !== "confirm" && <div className="flex flex-wrap gap-2">
          <Button size="sm" onClick={resume}>{waiting.kind === "allow" ? "Pode fazer" : waiting.kind === "error" ? "Tentar de novo" : "Continuar"}</Button>
          {waiting.kind === "allow" && <Button size="sm" variant="outline" onClick={refuse}>Não faça</Button>}
        </div>}
      </div>}

      {broke && !busy && <p className="font-medium">Seu saldo acabou. Coloque crédito para usar a Brisa.</p>}
      <form onSubmit={send} className="space-y-2">
        <label htmlFor="brisa-ask" className="sr-only">Pedido para a Brisa</label>
        <Textarea ref={box} id="brisa-ask" value={text} onChange={event => setText(event.target.value)} onKeyDown={onKeyDown} maxLength={MAX_ASK} rows={3} autoComplete="off"
          placeholder={waiting?.kind === "help" ? "Responda para ela, ou clique em Continuar" : "O que você precisa?"} />
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" disabled={!text.trim() || broke}>Pedir à Brisa</Button>
          {hasSpeechRec && <Button type="button" variant={listening ? "destructive" : "outline"} onClick={toggleMic} disabled={broke}>
            {listening ? <MicOff className="mr-1.5 h-4 w-4" /> : <Mic className="mr-1.5 h-4 w-4" />}
            {listening ? "Parar mic" : "Falar"}
          </Button>}
          {speaking && <Button type="button" variant="outline" size="sm" onClick={() => { stopHumanVoice(); setSpeaking(false); }}>Parar voz</Button>}
          {busy && <Button type="button" variant="destructive" onClick={() => { stopHumanVoice(); setSpeaking(false); stop(); }}>Parar</Button>}
          {!busy && lines.length > 0 && <Button type="button" variant="outline" onClick={() => { stopHumanVoice(); setSpeaking(false); clear(); }}>Nova conversa</Button>}
          {listening && <span role="status" className="text-primary font-medium">Ouvindo…</span>}
          {busy && !waiting && !listening && <span role="status" className="text-muted-foreground">Trabalhando…</span>}
        </div>
        {micNote && <p role="status" className="text-xs text-muted-foreground">{micNote}</p>}
      </form>
      {mode === "age" && <Night night={night} startNight={startNight} stopNight={stopNight} broke={broke} healthAlarm={wallet?.health_alarm === true} />}
      <p className="text-muted-foreground">Enquanto trabalha, ela manda imagens da tela ao Gemini, do Google. Nada fica guardado na Planta y Raiz. Ela não dá diagnóstico nem orientação médica, e pode errar: confira.</p>
    </>}

    {wallet && <Costs wallet={wallet} model={model} setModel={setModel} />}
  </section>;
}

function Said({ line, onReplay }: { line: Line; onReplay?: () => void }) {
  if (line.from === "action") return <p className="border-l-2 border-primary/40 pl-3 text-muted-foreground">{line.text}</p>;
  if (line.from === "notice") return <p className={line.urgent ? "font-semibold text-destructive" : "text-muted-foreground"}>{line.text}</p>;
  const mine = line.from === "person";
  return <div className={`w-fit max-w-[90%] rounded-xl px-3 py-2 ${mine ? "ml-auto bg-primary text-primary-foreground" : "border border-border bg-card"}`}>
    <p className="whitespace-pre-wrap break-words">
      <span className="sr-only">{mine ? "Você: " : "Brisa: "}</span>{line.text}
    </p>
    {!mine && onReplay && <button type="button" onClick={onReplay} className="mt-1.5 inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground">
      <Volume2 className="h-3.5 w-3.5" /> Ouvir
    </button>}
  </div>;
}

/** A pessoa descansa, e a Brisa confere as mensagens. */
function Night({ night, startNight, stopNight, broke, healthAlarm }: Pick<Props, "night" | "startNight" | "stopNight"> & { broke: boolean; healthAlarm: boolean }) {
  const [open, setOpen] = useState(false);
  const [budget, setBudget] = useState(NIGHT_BUDGETS[0]);
  const [wake, setWake] = useState(true);
  const [notice, setNotice] = useState("");
  const start = async () => {
    const error = await startNight(budget, wake);
    setNotice(error);
    if (!error) setOpen(false);
  };
  if (night.on) return <div role="group" aria-label="Modo noite" className="space-y-3 rounded-xl border border-primary p-3">
    <p className="font-semibold">Modo noite ligado</p>
    <p>{night.rounds === 1 ? "1 volta" : `${night.rounds} voltas`} até agora. Gastou {reais(night.spent)} de {reais(night.budget)}.</p>
    <Button variant="outline" size="sm" onClick={stopNight}>Desligar o modo noite</Button>
  </div>;
  return <div role="group" aria-label="Modo noite" className="space-y-3 rounded-xl border border-border p-3">
    {night.note && !open && <p role="status">{night.note}</p>}
    <Button variant="outline" className="w-full" onClick={() => setOpen(value => !value)} aria-expanded={open}>Cuidar enquanto descanso</Button>
    {open && <>
      <ul className="list-disc space-y-1 pl-5 text-muted-foreground [&>li]:text-sm">
        <li>Quando chega mensagem no WhatsApp, ela abre, deixa a resposta escrita e não envia. Você confere e envia depois.</li>
        <li>{healthAlarm ? "Se uma mensagem parecer grave, toca o alarme aqui e no celular." : "Se alguém contar o que está sentindo, ela não responde: deixa o nome para você ler."}</li>
        <li>As conversas que ela abre ficam marcadas como lidas.</li>
        <li>Deixe o celular no carregador e este computador ligado. Vai até 10 horas.</li>
      </ul>
      <p className="font-medium">{healthAlarm
        ? "Ela pode não perceber uma emergência. O alarme não substitui o 192 (SAMU) nem o 188 (CVV)."
        : "Ela não avalia se uma mensagem é grave e não acorda você por isso. Combine com seus pacientes: em emergência, 192 (SAMU); em crise emocional, 188 (CVV)."}</p>
      <div className="space-y-2">
        <p id="brisa-night-budget">Gastar nesta noite até</p>
        <ToggleGroup type="single" variant="outline" className="justify-start" aria-labelledby="brisa-night-budget" value={String(budget)} onValueChange={value => { if (value) setBudget(Number(value)); }}>
          {NIGHT_BUDGETS.map(value => <ToggleGroupItem key={value} value={String(value)}>R$ {value}</ToggleGroupItem>)}
        </ToggleGroup>
      </div>
      <label className="flex items-start gap-2">
        <input type="checkbox" checked={wake} onChange={event => setWake(event.target.checked)} className="mt-1 h-4 w-4 accent-primary" />
        {healthAlarm ? "Tocar o alarme também se ela parar de funcionar" : "Tocar o alarme se ela parar de funcionar"}
      </label>
      <Button onClick={() => void start()} disabled={broke}>Começar o modo noite</Button>
      {notice && <p role="alert" className="font-medium text-destructive">{notice}</p>}
    </>}
  </div>;
}

/** Crédito por Pix, sem sair da página. Quem confirma o pagamento é o Mercado Pago, no servidor. */
function TopUp({ wallet, pix, topUp, close }: Pick<Props, "pix" | "topUp"> & { wallet: Wallet; close: () => void }) {
  const [notice, setNotice] = useState("");
  const [making, setMaking] = useState(false);
  const [copied, setCopied] = useState(false);
  const before = useRef(wallet.balance);
  const arrived = wallet.balance > before.current;
  const make = async (cents: number) => {
    before.current = wallet.balance;
    setMaking(true);
    setCopied(false);
    setNotice(await topUp(cents));
    setMaking(false);
  };
  const copy = () => void navigator.clipboard.writeText(pix!.qr_code).then(() => setCopied(true), () => setNotice("O navegador não deixou copiar. Leia o QR Code com o aplicativo do banco."));

  return <div role="group" aria-label="Colocar crédito" className="space-y-3 rounded-xl border border-border p-4">
    {pix ? <>
      <p>{PIX_RECEIVER_NOTICE}</p>
      <img src={`data:image/png;base64,${pix.qr_code_base64}`} alt={`QR Code do Pix de ${reais(pix.cents * 10_000)}`} className="mx-auto h-48 w-48 rounded-lg bg-white p-2" />
      <Button className="w-full" onClick={copy}>{copied ? "Código copiado" : "Copiar código Pix"}</Button>
      <p role="status">Esperando o Pix de {reais(pix.cents * 10_000)}. O saldo entra sozinho.</p>
    </> : <>
      {arrived && <p role="status" className="font-semibold">Pix recebido. Seu saldo é {reais(wallet.balance)}.</p>}
      <p>Quanto você quer colocar?</p>
      <div className="flex flex-wrap gap-2">
        {TOPUPS.map(cents => <Button key={cents} variant="outline" disabled={making} onClick={() => void make(cents)}>{reais(cents * 10_000)}</Button>)}
      </div>
    </>}
    {notice && <p role="status">{notice}</p>}
    <Button variant="ghost" size="sm" onClick={close}>Fechar</Button>
  </div>;
}

function Costs({ wallet, model, setModel }: Pick<Props, "model" | "setModel"> & { wallet: Wallet }) {
  const used = wallet.statement.filter(({ kind }) => kind === "uso").reduce((sum, { amount, count }) => ({ amount: sum.amount - amount, count: sum.count + count }), { amount: 0, count: 0 });
  const price = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  return <details className="border-t border-border pt-4">
    <summary className="cursor-pointer font-semibold">Preço, extrato e tipo de IA</summary>
    <div className="space-y-4 pt-3">
      <div className="space-y-2">
        <p>IA que pensa pela Brisa</p>
        <ToggleGroup type="single" variant="outline" aria-label="IA que pensa pela Brisa" className="flex-wrap justify-start" value={model} onValueChange={next => { if (next) setModel(next as Model); }}>
          {MODELS.map(([name, label]) => <ToggleGroupItem key={name} value={name}>{label}</ToggleGroupItem>)}
        </ToggleGroup>
      </div>
      <p>Você paga só o que usar: o custo da IA do Google mais {Math.round(wallet.margin * 100)}% para a Planta y Raiz. O crédito não vence.</p>
      <table className="w-full text-left">
        <caption className="pb-1 text-left text-muted-foreground">Preço por milhão de tokens (pedaços de texto e de imagem)</caption>
        <thead><tr><th className="font-medium">IA</th><th className="font-medium">Ler</th><th className="font-medium">Reler</th><th className="font-medium">Pensar e escrever</th></tr></thead>
        <tbody>{MODELS.map(([name, label]) => <tr key={name}>
          <td>{label}</td><td>{price(wallet.prices[name].input)}</td><td>{price(wallet.prices[name].cached)}</td><td>{price(wallet.prices[name].output)}</td>
        </tr>)}</tbody>
      </table>
      <p className="text-muted-foreground">Dólar do Banco Central de {day(wallet.dollar_on)}: {price(wallet.dollar)}.</p>
      {used.count > 0 && <p>Até agora, cada passo seu custou em média {reais(used.amount / used.count)}.</p>}
      {wallet.statement.length > 0 && <ul aria-label="Extrato" className="max-h-40 space-y-1 overflow-auto [&>li]:text-sm">
        {wallet.statement.map(({ day: on, kind, amount, count }) => <li key={`${on}-${kind}`} className="flex justify-between gap-3">
          <span>{day(on)} · {MOVES[kind]}{kind === "uso" && ` · ${count} ${count === 1 ? "passo" : "passos"}`}</span><span className="tabular-nums">{amount > 0 && "+"}{reais(amount)}</span>
        </li>)}
      </ul>}
    </div>
  </details>;
}
