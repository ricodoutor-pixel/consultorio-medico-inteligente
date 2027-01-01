import { Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { Link, useLocation } from "react-router-dom";
import QRCode from "qrcode";
import { ArrowLeft, MapPin, Maximize2, Minimize2, ShieldCheck, Smartphone } from "lucide-react";
import { AndroidAppDownload } from "@/components/AndroidAppDownload";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useAccount } from "@/contexts/AccountContext";
import { BrisaPanel } from "@/components/doctor/BrisaPanel";
import { MirrorAssist } from "@/components/doctor/MirrorAssist";
import { AimLayer, ConfirmTap, MirrorControl } from "@/components/doctor/MirrorControl";
import { ScreenMirrorPanel } from "@/components/doctor/ScreenMirrorPanel";
import { useBrisa } from "@/hooks/useBrisa";
import { useCommanding, type Command, type SendOrder } from "@/hooks/useCommanding";
import { useFullScreen } from "@/hooks/useFullScreen";
import { useMirrorShortcuts } from "@/hooks/useMirrorShortcuts";
import { onAndroid } from "@/lib/android-app";
import {
  MIRROR_START, MirrorHost, mirrorAppIntent, mirrorCodeOnPhone, mirrorPhoneUrl, mirrorScanIntent, type MirrorPhase, type MirrorState,
} from "@/lib/phone-mirror";
import { lazyWithRecovery } from "@/lib/runtime-recovery";

/** O mapa pesa e quase nunca é aberto: só vem quando alguém clica em "Localização". */
const PhoneLocate = lazyWithRecovery(() => import("@/components/doctor/PhoneLocate"), { sourceRef: "/espelhamento" });

const QR_VALID_MS = 5 * 60_000;
/** Meia hora de QR Codes renovados sozinhos; depois disso, só com um clique. */
const MAX_RENEWALS = 6;

const STATUS: Record<MirrorPhase, string> = {
  preparing: "Preparando o QR Code…",
  waiting: "Aguardando o celular",
  connecting: "Celular encontrado. Continue nele para autorizar.",
  live: "Tela do celular ao vivo",
  reconnecting: "A rede oscilou. Reconectando…",
  ended: "Sem transmissão",
};
/** Conectado, mas sem quadro novo: ainda não chegou nenhum, ou a imagem parou. */
const NO_PICTURE = "Conectado. Esperando a imagem do celular…";

const END_TEXT: Record<string, string> = {
  computer_stopped: "Você encerrou a transmissão.",
  phone_stopped: "A transmissão foi encerrada no celular.",
  screen_off: "Tela do celular bloqueada. Quando ela apaga ou é bloqueada, a transmissão acaba. Desbloqueie o celular e gere outro QR Code.",
  capture_revoked: "O Android encerrou a captura. Isso acontece quando a tela do celular apaga ou é bloqueada.",
  permission_denied: "A transmissão não foi autorizada no celular. Nada foi enviado.",
  phone_error: "O celular não conseguiu iniciar a captura da tela.",
  no_route: "O computador e o celular não se encontraram pela rede. Tente com os dois no mesmo Wi-Fi: gere outro QR Code.",
  qr_expired: "O QR Code venceu.",
  time_limit: "A transmissão chegou ao limite de tempo: 60 minutos, ou 10 horas no modo noite.",
  replaced: "O espelhamento desta conta foi aberto em outra janela.",
  signed_out: "A conta foi desconectada.",
  not_allowed: "O espelhamento é para médicos, clínicas parceiras e administradores. Esta conta não tem acesso.",
  sign_in_required: "Entre de novo na sua conta para abrir o espelhamento.",
  too_many_sessions: "Foram gerados muitos QR Codes em pouco tempo. Tente de novo em uma hora.",
  unavailable: "O espelhamento ainda não foi ativado no servidor.",
  offline: "Não foi possível falar com o servidor. Confira a internet deste computador.",
  browser_error: "Este navegador não conseguiu receber o vídeo. Use o Chrome, o Edge ou o Firefox atualizado.",
};

/** Por que o clique na imagem não faz nada. */
const VIEW_ONLY = "O aplicativo que está neste celular só mostra a tela: o mouse não mexe nele. Toque no próprio aparelho.";
const KEY_OFF = "Para usar o mouse e o teclado daqui, abra o aplicativo Planta y Raiz no celular e ligue “Permitir que o computador toque nesta tela”.";

/** Sessão de espelhamento desta página. Trocar de conta, sair da conta ou sair da página encerra. */
function useMirrorHost(userId: string, signingOut: boolean) {
  const [round, setRound] = useState(0);
  const [state, setState] = useState<MirrorState>(MIRROR_START);
  const host = useRef<MirrorHost | null>(null);
  const renewals = useRef(0);

  useEffect(() => {
    setState(MIRROR_START);
    const current = new MirrorHost(setState);
    host.current = current;
    void current.start();
    const leave = () => current.close();
    const hurry = () => current.hurry();
    window.addEventListener("pagehide", leave);
    window.addEventListener("online", hurry);
    return () => {
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("online", hurry);
      current.close();
    };
  }, [round, userId]);

  useEffect(() => { if (signingOut) host.current?.close("signed_out"); }, [signingOut]);

  // Instalar o aplicativo costuma passar dos 5 minutos do QR Code: aparece um novo, na hora ou quando a página voltar à vista.
  useEffect(() => {
    if (state.endReason !== "qr_expired") return;
    const renewInSight = () => {
      if (document.hidden || renewals.current >= MAX_RENEWALS) return;
      renewals.current += 1;
      setRound(value => value + 1);
    };
    renewInSight();
    document.addEventListener("visibilitychange", renewInSight);
    return () => document.removeEventListener("visibilitychange", renewInSight);
  }, [state.endReason]);

  return {
    state,
    stop: () => host.current?.close(),
    order: ((order, picture) => host.current!.order(order, picture)) as SendOrder,
    night: (on: boolean) => host.current!.night(on),
    renew: () => { renewals.current = 0; setRound(value => value + 1); },
  };
}

// Na página, a janela fica ao lado das explicações; em tela cheia, ocupa toda a altura e os botões vão para o lado.
const PAGE_LAYOUT = "gap-x-6 gap-y-4 [grid-template-areas:'barra'_'janela'_'lado'] md:grid-rows-[auto_1fr] md:[grid-template-areas:'barra_lado'_'janela_lado']";
const FULL_LAYOUT = "h-full grid-rows-[auto_minmax(0,1fr)] gap-4 bg-background p-4 text-foreground [grid-template-areas:'janela_barra'_'janela_lado']";
/** Com a Enfª Brisa, a coluna do lado é mais larga: a conversa fica ali. */
const COLUMNS = {
  page: "md:grid-cols-[minmax(0,1fr)_minmax(240px,0.55fr)]",
  pageBrisa: "md:grid-cols-[minmax(0,1fr)_minmax(20rem,0.75fr)]",
  full: "grid-cols-[minmax(0,1fr)_20rem]",
  fullBrisa: "grid-cols-[minmax(0,1fr)_minmax(20rem,30rem)]",
};
/** Na página, a janela é sempre quadrada e nunca mais alta que a tela. */
const SQUARE = { maxWidth: "max(18rem, calc(100dvh - 16rem))" };

function HostPage({ userId, isAdmin, signingOut }: { userId: string; isAdmin: boolean; signingOut: boolean }) {
  const { state, stop, renew, order, night } = useMirrorHost(userId, signingOut);
  const { phase, stream, pictured, code, verifyCode, endReason, quality } = state;
  const commanding = useCommanding(userId, state.control === true, order);
  const [clicked, setClicked] = useState(false);
  const [zoom, setZoom] = useState(1);
  const video = useRef<HTMLVideoElement>(null);
  const showVideo = stream !== null && (phase === "live" || phase === "reconnecting");
  const live = phase === "live" && pictured;
  const stage = useRef<HTMLDivElement>(null);
  const { full, toggle } = useFullScreen(stage, showVideo);
  const brisa = useBrisa({
    userId, available: state.brisaAvailable, session: state.brisa, ended: endReason, commanding, order, extend: night, video, live, delay: quality?.delay, touched: state.touched, signsOutIdle: isAdmin,
  });
  // O mouse e o teclado da pessoa param a Brisa: duas mãos no mesmo celular se atrapalham.
  const { command: send } = commanding;
  const command: Command = (...order) => { brisa.interrupt(); return send(...order); };
  useMirrorShortcuts(live && commanding.on, full, command, commanding.question?.cancel);
  const square = full ? undefined : SQUARE;
  const withBrisa = showVideo && state.brisaAvailable;
  const columns = full ? (withBrisa ? COLUMNS.fullBrisa : COLUMNS.full) : withBrisa ? COLUMNS.pageBrisa : COLUMNS.page;
  const control = <>
    {showVideo && state.control && <MirrorControl {...commanding} command={command} write={(...text) => { brisa.interrupt(); return commanding.write(...text); }} field={state.field} zoom={zoom} setZoom={setZoom} full={full} />}
    {showVideo && (state.control === false || (state.control === null && clicked)) && <p role="status" className="rounded-2xl border border-border bg-card p-6 text-sm">
      {state.control === null ? VIEW_ONLY : KEY_OFF}
    </p>}
  </>;

  return <div data-wide={withBrisa || undefined} className={`mx-auto ${withBrisa ? "max-w-7xl" : "max-w-5xl"}`}><div ref={stage} className={`grid ${full ? FULL_LAYOUT : PAGE_LAYOUT} ${columns}`}>
    {/* "Encerrar" fica acima da janela, longe dos avisos do rodapé. */}
    <div className="mx-auto w-full space-y-3 [grid-area:barra]" style={square}>
      {brisa.calling && <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-destructive bg-card p-4">
        <div className="min-w-0 flex-1 basis-56">
          <p className="font-semibold text-destructive">A Enfª Brisa está chamando você</p>
          <p className="break-words text-sm">{brisa.calling}</p>
        </div>
        <Button variant="destructive" onClick={brisa.seen}>Já vi, parar o som</Button>
      </div>}
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-3">
        <p role="status" className="rounded-full border border-border px-3 py-1 text-sm">{phase === "live" && !live ? NO_PICTURE : STATUS[phase]}</p>
        <div className="flex flex-wrap gap-2">
          {showVideo && toggle && <Button variant="outline" onClick={toggle}>
            {full ? <Minimize2 className="mr-2 h-4 w-4" /> : <Maximize2 className="mr-2 h-4 w-4" />}{full ? "Sair da tela cheia" : "Tela cheia"}
          </Button>}
          {["connecting", "live", "reconnecting"].includes(phase) && <Button variant="destructive" onClick={stop}>Encerrar transmissão</Button>}
        </div>
      </div>
    </div>
    <section aria-label="Janela de espelhamento" onClick={() => setClicked(showVideo)} style={square} className={`relative mx-auto w-full overflow-hidden rounded-2xl border border-border bg-card [grid-area:janela] ${full ? "" : "aspect-square self-start"}`}>
      {showVideo ? <>
        <Zoomed zoom={zoom}>
          <PhoneVideo stream={stream} video={video} stale={!live} />
          {live && commanding.on && <AimLayer video={video} command={command} />}
        </Zoomed>
        {live && quality && <p title="Atraso da rede e do vídeo neste computador" className="pointer-events-none absolute right-2 top-2 rounded-full bg-black/70 px-2 py-1 text-xs text-white">{quality.delay} ms · {quality.level}</p>}
        {live && commanding.on && commanding.question && <ConfirmTap key={commanding.question.question.sure} {...commanding.question} />}
      </> : <div className="flex h-full overflow-auto p-5">
        <div className="m-auto flex flex-col items-center gap-3 text-center">
          {phase === "waiting" && code && <PairingCode code={code} verifyCode={verifyCode} />}
          {phase === "connecting" && <>
            <Smartphone className="h-8 w-8 text-primary" />
            <h2 className="text-lg font-semibold">Confira o número no celular</h2>
            <p className="font-mono text-5xl font-bold tracking-widest">{verifyCode}</p>
            <p className="max-w-sm text-sm text-muted-foreground">Se for igual, autorize a transmissão no aparelho. A tela aparece aqui em seguida.</p>
          </>}
          {phase === "ended" && <>
            <Smartphone className="h-8 w-8 text-muted-foreground" />
            <p className="max-w-sm">{END_TEXT[endReason ?? ""] ?? "A conexão com o celular caiu."}</p>
            {endReason !== "not_allowed" && <Button onClick={renew}>Gerar novo QR Code</Button>}
          </>}
        </div>
      </div>}
    </section>

    <div className={`space-y-6 [grid-area:lado] ${full ? "overflow-auto" : ""}`}>
      {withBrisa && state.control ? <Tabs defaultValue="brisa">
        <TabsList className="w-full"><TabsTrigger value="brisa" className="flex-1">Enfª Brisa</TabsTrigger><TabsTrigger value="mouse" className="flex-1">Mouse e teclado</TabsTrigger></TabsList>
        <TabsContent value="brisa" forceMount className="data-[state=inactive]:hidden"><BrisaPanel {...brisa} granted={state.brisa !== null} /></TabsContent>
        <TabsContent value="mouse" forceMount className="data-[state=inactive]:hidden">{control}</TabsContent>
      </Tabs> : <>
        {withBrisa && <BrisaPanel {...brisa} granted={state.brisa !== null} />}
        {control}
      </>}
      {showVideo && state.assistAvailable && <MirrorAssist access={state.assist} video={() => video.current} />}
      {!full && <aside className="space-y-5 rounded-2xl border border-border bg-card p-6 text-sm">
        <h2 className="text-lg font-semibold">Como funciona</h2>
        <ol className="list-decimal space-y-2 pl-5 text-muted-foreground">
          <li>No celular, abra o aplicativo Planta y Raiz e toque em “Escanear QR Code”. Ainda não tem? Aponte a câmera do celular para este QR Code: abre a página para baixar.</li>
          <li>Confira se o número é igual nos dois aparelhos e autorize no Android.</li>
          <li>A tela aparece nesta janela. Encerre quando quiser: aqui, no aplicativo ou na notificação do celular.</li>
        </ol>
        <p className="text-muted-foreground">Bancos e outros aplicativos protegidos aparecem pretos: o Android não permite capturar essas telas. Do Android 15 em diante, telas com campo de senha também.</p>
        <div className="flex gap-2 text-muted-foreground"><ShieldCheck className="h-5 w-5 shrink-0 text-primary" /><p>Imagem cifrada, sem som e sem gravação. {!state.control && "Esta página não toca nem digita no celular. "}{state.brisaAvailable && "A Enfª Brisa só vê a tela se a pessoa autorizar no celular e você pedir algo a ela. "}{state.assistAvailable
          ? "O Claude só recebe uma imagem se a pessoa autorizar no celular e você escolher enviar."
          : !state.brisaAvailable && "A plataforma não envia a imagem a nenhum agente."}</p></div>
        {!signingOut && <div className="space-y-3 border-t border-border pt-5">
          <h2 className="text-lg font-semibold">Tela deste computador</h2>
          <ScreenMirrorPanel userId={userId} signingOut={signingOut} />
        </div>}
      </aside>}
    </div>
  </div></div>;
}

/** Com zoom, a imagem fica maior que a janela e rola dentro dela, sem sair do ponto que estava no meio. */
function Zoomed({ zoom, children }: { zoom: number; children: ReactNode }) {
  const view = useRef<HTMLDivElement>(null);
  const before = useRef(zoom);
  useLayoutEffect(() => {
    const { current: element } = view;
    const grew = zoom / before.current;
    before.current = zoom;
    if (!element || grew === 1) return;
    element.scrollLeft = (element.scrollLeft + element.clientWidth / 2) * grew - element.clientWidth / 2;
    element.scrollTop = (element.scrollTop + element.clientHeight / 2) * grew - element.clientHeight / 2;
  }, [zoom]);
  const side = `${zoom * 100}%`;
  return <div ref={view} className={`absolute inset-0 ${zoom > 1 ? "overflow-auto" : "overflow-hidden"}`}>
    <div className="relative" style={{ width: side, height: side }}>{children}</div>
  </div>;
}

/** O vídeo se ajusta dentro da janela quadrada sem cortar nem esticar. Sem quadros novos, a última imagem fica apagada. */
function PhoneVideo({ stream, video, stale }: { stream: MediaStream; video: RefObject<HTMLVideoElement>; stale: boolean }) {
  useEffect(() => {
    const element = video.current;
    if (!element) return;
    element.srcObject = stream;
    void element.play().catch(() => {});
    return () => { element.srcObject = null; };
  }, [stream, video]);
  return <video ref={video} autoPlay playsInline muted aria-label="Tela do celular" className={`absolute inset-0 h-full w-full bg-black object-contain ${stale ? "opacity-40" : ""}`} />;
}

function PairingCode({ code, verifyCode }: { code: string; verifyCode: string | null }) {
  const [image, setImage] = useState("");
  useEffect(() => {
    let active = true;
    QRCode.toDataURL(mirrorPhoneUrl(window.location.origin, code), { width: 512, margin: 2, errorCorrectionLevel: "M" })
      .then(value => { if (active) setImage(value); })
      .catch(() => {});
    return () => { active = false; };
  }, [code]);
  return <>
    {image && <img src={image} width={512} height={512} alt="QR Code para conectar o celular Android" className="h-auto w-3/5 max-w-80 rounded-xl" />}
    <h2 className="text-lg font-semibold">Escaneie com o aplicativo Planta y Raiz</h2>
    <p className="text-sm text-muted-foreground">No celular Android vai aparecer o número <strong className="text-foreground">{verifyCode}</strong>. Só autorize se for igual.</p>
  </>;
}

/**
 * Página aberta no próprio celular: pelo QR Code, quando o aplicativo ainda não está instalado ou o Android prefere o
 * navegador, ou pelo consultório. O código do QR segue para o aplicativo; sem ele, o aplicativo abre o leitor.
 */
function PhonePage() {
  const { hash, search } = useLocation();
  const scan = useMemo(() => mirrorCodeOnPhone(hash), [hash]);
  const notInstalled = new URLSearchParams(search).has("instalar");
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    setExpired(false);
    if (!scan) return;
    const timer = setTimeout(() => setExpired(true), Math.max(0, scan.readAt + QR_VALID_MS - Date.now()));
    return () => clearTimeout(timer);
  }, [scan]);

  if (!onAndroid()) return <section aria-label="Aparelho sem espelhamento" className="space-y-3 rounded-2xl border border-border bg-card p-6 text-center">
    <Smartphone className="mx-auto h-8 w-8 text-primary" />
    <h2 className="text-xl font-semibold">Este aparelho não é Android</h2>
    <p className="text-sm text-muted-foreground">Por enquanto o espelhamento funciona em celulares com Android 8 ou mais novo.</p>
  </section>;

  const { origin } = window.location;
  const open = <>
    {scan && expired && <p role="status" className="text-sm font-medium">O QR Code que você leu já venceu. Escaneie o novo, que está no computador.</p>}
    <Button asChild size="lg" variant={notInstalled ? "outline" : "default"} className="w-full">
      {scan && !expired
        ? <a href={mirrorAppIntent(origin, scan.code)}>Abrir no aplicativo</a>
        : <a href={mirrorScanIntent(origin)}>Escanear QR Code</a>}
    </Button>
  </>;
  const install = <AndroidAppDownload variant={notInstalled ? "default" : "outline"}>
    Abra o aplicativo Planta y Raiz, toque em “Escanear QR Code” e aponte para o QR Code do computador.
  </AndroidAppDownload>;

  return <section aria-label="Abrir no aplicativo" className="space-y-6 rounded-2xl border border-border bg-card p-6 text-center">
    <div className="space-y-3">
      <Smartphone className="mx-auto h-8 w-8 text-primary" />
      <h2 className="text-xl font-semibold">{notInstalled ? "Instale o aplicativo" : scan ? "Continue no aplicativo" : "Mostre este celular no computador"}</h2>
      <p className="text-sm text-muted-foreground">{notInstalled
        ? "O aplicativo Planta y Raiz não está neste celular, ou está numa versão antiga."
        : scan
          ? "A tela só é transmitida pelo aplicativo Planta y Raiz, e só depois da sua autorização no Android."
          : "No computador, entre no consultório e clique em “Abrir espelhamento”. Depois, escaneie daqui o QR Code que aparecer lá."}</p>
      {notInstalled ? install : open}
    </div>
    <div className="space-y-3 border-t border-border pt-5">
      <h2 className="text-lg font-semibold">{notInstalled ? "Já instalou?" : "Ainda não tem o aplicativo?"}</h2>
      {notInstalled ? open : install}
    </div>
  </section>;
}

/**
 * Versão embutida do espelhamento (com botão "Localização" e painel da Enfª Brisa com voz),
 * reutilizada no painel das clínicas parceiras (/clinica/painel).
 */
export function EspelhamentoEmbedded() {
  const account = useAccount();
  const [locating, setLocating] = useState(false);
  if (!account.user) return null;
  return <div className="space-y-5">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 className="text-xl font-bold text-foreground">Espelhamento do celular</h2>
        <p className="text-sm text-muted-foreground">Conecte o celular Android da clínica pelo QR Code para espelhar a tela, usar a assistente por voz e acompanhar a localização.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="outline" aria-expanded={locating} onClick={() => setLocating(value => !value)}>
          <MapPin className="mr-2 h-4 w-4" />Localização
        </Button>
        <Button variant="outline" asChild>
          <Link to="/espelhamento">Abrir em tela dedicada</Link>
        </Button>
      </div>
    </div>
    {locating && <Suspense fallback={<p role="status" className="text-sm">Abrindo o mapa…</p>}>
      <PhoneLocate key={account.user.id} close={() => setLocating(false)} />
    </Suspense>}
    <HostPage userId={account.user.id} isAdmin={account.isAdmin} signingOut={account.signingOut} />
  </div>;
}

// O QR Code leva só um código de uso único: nenhuma credencial da conta e nenhum dado pessoal.
export default function Espelhamento() {
  const account = useAccount();
  const { pathname } = useLocation();
  const scanned = pathname.replace(/\/$/, "") === "/espelhamento/celular";
  // O Android que chega pelo consultório é, quase sempre, o que se quer mostrar. Abrir a janela nele geraria outro
  // QR Code na mesma conta e cancelaria o do computador: só com um toque.
  const [asWindow, setAsWindow] = useState(() => !onAndroid());
  const [locating, setLocating] = useState(false);
  const onPhone = scanned || !asWindow;

  return <main className="min-h-[100dvh] bg-background px-4 py-8 text-foreground">
    <div className={`group/page mx-auto space-y-6 ${onPhone ? "max-w-md" : "max-w-7xl"}`}>
      <header className={`space-y-2 ${onPhone ? "" : "mx-auto max-w-5xl group-has-[[data-wide]]/page:max-w-7xl"}`}>
        {!scanned && <Button asChild variant="ghost" className="-ml-4"><Link to="/consultorio"><ArrowLeft className="mr-2 h-4 w-4" />Voltar ao consultório</Link></Button>}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-bold sm:text-3xl">{onPhone ? "Espelhamento no celular" : "Espelhamento do celular"}</h1>
          {account.user && !scanned && <Button variant="outline" aria-expanded={locating} onClick={() => setLocating(value => !value)}><MapPin className="mr-2 h-4 w-4" />Localização</Button>}
        </div>
      </header>
      {locating && account.user && <Suspense fallback={<p role="status" className="mx-auto max-w-5xl text-sm">Abrindo o mapa…</p>}>
        <PhoneLocate key={account.user.id} close={() => setLocating(false)} />
      </Suspense>}
      {onPhone ? <PhonePage /> : account.user && <HostPage userId={account.user.id} isAdmin={account.isAdmin} signingOut={account.signingOut} />}
      {!scanned && !asWindow && <Button variant="ghost" className="w-full" onClick={() => setAsWindow(true)}>Ver outro celular nesta tela</Button>}
    </div>
  </main>;
}
