import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { Link, useLocation } from "react-router-dom";
import QRCode from "qrcode";
import { ArrowLeft, Download, ShieldCheck, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAccount } from "@/contexts/AccountContext";
import { MirrorAssist } from "@/components/doctor/MirrorAssist";
import { AimLayer, MirrorControl } from "@/components/doctor/MirrorControl";
import { ScreenMirrorPanel } from "@/components/doctor/ScreenMirrorPanel";
import { useCommanding, type SendOrder } from "@/hooks/useCommanding";
import {
  MIRROR_START, MirrorHost, mirrorAppIntent, mirrorCodeOnPhone, mirrorPhoneUrl, type MirrorPhase, type MirrorState,
} from "@/lib/phone-mirror";

const APK_URL = "/app/espelho-planta-y-raiz.apk";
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
  capture_revoked: "O Android encerrou a captura. Isso acontece quando a tela do celular apaga ou é bloqueada.",
  permission_denied: "A transmissão não foi autorizada no celular. Nada foi enviado.",
  phone_error: "O celular não conseguiu iniciar a captura da tela.",
  qr_expired: "O QR Code venceu.",
  time_limit: "A transmissão chegou ao limite de 60 minutos.",
  replaced: "O espelhamento desta conta foi aberto em outra janela.",
  signed_out: "A conta foi desconectada.",
  not_allowed: "O espelhamento é para médicos e administradores. Esta conta não tem acesso.",
  sign_in_required: "Entre de novo na sua conta para abrir o espelhamento.",
  too_many_sessions: "Foram gerados muitos QR Codes em pouco tempo. Tente de novo em uma hora.",
  unavailable: "O espelhamento ainda não foi ativado no servidor.",
  offline: "Não foi possível falar com o servidor. Confira a internet deste computador.",
  browser_error: "Este navegador não conseguiu receber o vídeo. Use o Chrome, o Edge ou o Firefox atualizado.",
};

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
    window.addEventListener("pagehide", leave);
    return () => { window.removeEventListener("pagehide", leave); current.close(); };
  }, [round, userId]);

  useEffect(() => { if (signingOut) host.current?.close("signed_out"); }, [signingOut]);

  // Instalar o aplicativo costuma passar dos 5 minutos do QR Code: com a página à vista, aparece um novo.
  useEffect(() => {
    if (state.endReason !== "qr_expired" || document.hidden || renewals.current >= MAX_RENEWALS) return;
    renewals.current += 1;
    setRound(value => value + 1);
  }, [state.endReason]);

  return {
    state,
    stop: () => host.current?.close(),
    order: ((order, picture) => host.current!.order(order, picture)) as SendOrder,
    renew: () => { renewals.current = 0; setRound(value => value + 1); },
  };
}

function HostPage({ userId, signingOut }: { userId: string; signingOut: boolean }) {
  const { state, stop, renew, order } = useMirrorHost(userId, signingOut);
  const { phase, stream, pictured, code, verifyCode, endReason } = state;
  const commanding = useCommanding(state.control, order);
  const video = useRef<HTMLVideoElement>(null);
  const showVideo = stream !== null && (phase === "live" || phase === "reconnecting");
  const live = phase === "live" && pictured;

  return <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(240px,0.55fr)]">
    {/* A janela é sempre quadrada e nunca mais alta que a tela. "Encerrar" fica acima dela, longe dos avisos do rodapé. */}
    <div className="mx-auto w-full space-y-4" style={{ maxWidth: "max(18rem, calc(100dvh - 16rem))" }}>
      <div className="flex min-h-10 flex-wrap items-center justify-between gap-3">
        <p role="status" className="rounded-full border border-border px-3 py-1 text-sm">{phase === "live" && !live ? NO_PICTURE : STATUS[phase]}</p>
        {["connecting", "live", "reconnecting"].includes(phase) && <Button variant="destructive" onClick={stop}>Encerrar transmissão</Button>}
      </div>
      <section aria-label="Janela de espelhamento" className="relative aspect-square overflow-hidden rounded-2xl border border-border bg-card">
        {showVideo ? <>
          <PhoneVideo stream={stream} video={video} stale={!live} />
          {live && commanding.on && <AimLayer video={video} command={commanding.command} />}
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
    </div>

    <div className="space-y-6">
      {showVideo && state.control && <MirrorControl {...commanding} />}
      {showVideo && state.assistAvailable && <MirrorAssist access={state.assist} video={() => video.current} />}
      <aside className="space-y-5 rounded-2xl border border-border bg-card p-6 text-sm">
        <h2 className="text-lg font-semibold">Como funciona</h2>
        <ol className="list-decimal space-y-2 pl-5 text-muted-foreground">
          <li>Leia o QR Code com a câmera do Android. Na primeira vez, o celular oferece o aplicativo para instalar.</li>
          <li>Confira se o número é igual nos dois aparelhos e autorize no Android.</li>
          <li>A tela aparece nesta janela. Encerre quando quiser: aqui, no aplicativo ou na notificação do celular.</li>
        </ol>
        <p className="text-muted-foreground">Bancos e outros aplicativos protegidos aparecem pretos: o Android não permite capturar essas telas. Do Android 15 em diante, telas com campo de senha também.</p>
        <div className="flex gap-2 text-muted-foreground"><ShieldCheck className="h-5 w-5 shrink-0 text-primary" /><p>Imagem cifrada, sem som e sem gravação. {!state.control && "Esta página não toca nem digita no celular. "}{state.assistAvailable
          ? "O Claude só recebe uma imagem se a pessoa autorizar no celular e você escolher enviar."
          : "Nenhum agente recebe a imagem."}</p></div>
        {!signingOut && <div className="space-y-3 border-t border-border pt-5">
          <h2 className="text-lg font-semibold">Tela deste computador</h2>
          <ScreenMirrorPanel userId={userId} signingOut={signingOut} />
        </div>}
      </aside>
    </div>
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
    <h2 className="text-lg font-semibold">Aponte a câmera do Android para o QR Code</h2>
    <p className="text-sm text-muted-foreground">No celular vai aparecer o número <strong className="text-foreground">{verifyCode}</strong>. Só autorize se for igual.</p>
  </>;
}

function PhonePage() {
  const { hash, search } = useLocation();
  const scan = useMemo(() => mirrorCodeOnPhone(hash), [hash]);
  if (!/Android/i.test(navigator.userAgent)) return <PhoneNote title="Este aparelho não é Android">
    Por enquanto o espelhamento funciona em celulares com Android 8 ou mais novo.
  </PhoneNote>;
  if (!scan) return <PhoneNote title="Abra pelo QR Code">
    No computador, entre no consultório, clique em “Abrir espelhamento” e aponte a câmera deste celular para o QR Code.
  </PhoneNote>;
  return <PhoneWindow {...scan} notInstalled={new URLSearchParams(search).has("instalar")} />;
}

/** O QR Code abre esta página quando o aplicativo ainda não está instalado, ou quando o Android prefere o navegador. */
function PhoneWindow({ code, readAt, notInstalled }: { code: string; readAt: number; notInstalled: boolean }) {
  const [expired, setExpired] = useState(false);
  useEffect(() => {
    setExpired(false);
    const timer = setTimeout(() => setExpired(true), Math.max(0, readAt + QR_VALID_MS - Date.now()));
    return () => clearTimeout(timer);
  }, [code, readAt]);

  const open = expired
    ? <p role="status" className="text-sm font-medium">Este QR Code já venceu. Leia o novo, que está no computador.</p>
    : <Button asChild size="lg" variant={notInstalled ? "outline" : "default"} className="w-full"><a href={mirrorAppIntent(window.location.origin, code)}>Abrir no aplicativo</a></Button>;
  const install = <>
    <Button asChild size="lg" variant={notInstalled ? "default" : "outline"} className="w-full"><a href={APK_URL} download><Download className="mr-2 h-4 w-4" />Baixar para Android (versão de teste)</a></Button>
    <ol className="list-decimal space-y-2 pl-5 text-left text-sm text-muted-foreground">
      <li>Abra o arquivo baixado e confirme a instalação. O Android pode pedir para liberar instalações vindas do navegador.</li>
      <li>Volte a esta página e toque em “Abrir no aplicativo”. Se passaram mais de 5 minutos, leia o QR Code novo no computador.</li>
    </ol>
  </>;

  return <section aria-label="Abrir no aplicativo" className="space-y-6 rounded-2xl border border-border bg-card p-6 text-center">
    <div className="space-y-3">
      <Smartphone className="mx-auto h-8 w-8 text-primary" />
      <h2 className="text-xl font-semibold">{notInstalled ? "Instale o aplicativo" : "Continue no aplicativo"}</h2>
      <p className="text-sm text-muted-foreground">{notInstalled
        ? "O Espelho Planta y Raiz ainda não está neste celular."
        : "A tela só é transmitida pelo aplicativo Espelho Planta y Raiz, e só depois da sua autorização no Android."}</p>
      {notInstalled ? install : open}
    </div>
    <div className="space-y-3 border-t border-border pt-5">
      <h2 className="text-lg font-semibold">{notInstalled ? "Já instalou?" : "Ainda não tem o aplicativo?"}</h2>
      {notInstalled ? open : install}
    </div>
  </section>;
}

function PhoneNote({ title, children }: { title: string; children: ReactNode }) {
  return <section aria-label={title} className="space-y-3 rounded-2xl border border-border bg-card p-6 text-center">
    <Smartphone className="mx-auto h-8 w-8 text-primary" />
    <h2 className="text-xl font-semibold">{title}</h2>
    <p className="text-sm text-muted-foreground">{children}</p>
  </section>;
}

// O QR Code leva só um código de uso único: nenhuma credencial da conta e nenhum dado pessoal.
export default function Espelhamento() {
  const account = useAccount();
  const { pathname } = useLocation();
  const onPhone = pathname.replace(/\/$/, "") === "/espelhamento/celular";

  return <main className="min-h-[100dvh] bg-background px-4 py-8 text-foreground">
    <div className={`mx-auto space-y-6 ${onPhone ? "max-w-md" : "max-w-5xl"}`}>
      <header className="space-y-2">
        {!onPhone && <Button asChild variant="ghost" className="-ml-4"><Link to="/consultorio"><ArrowLeft className="mr-2 h-4 w-4" />Voltar ao consultório</Link></Button>}
        <h1 className="text-2xl font-bold sm:text-3xl">{onPhone ? "Espelhamento no celular" : "Espelhamento do celular"}</h1>
      </header>
      {onPhone ? <PhonePage /> : account.user && <HostPage userId={account.user.id} signingOut={account.signingOut} />}
    </div>
  </main>;
}
