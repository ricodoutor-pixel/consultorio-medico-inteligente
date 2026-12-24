import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import QRCode from "qrcode";
import { ArrowLeft, ShieldCheck, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAccount } from "@/contexts/AccountContext";
import { ScreenMirrorPanel } from "@/components/doctor/ScreenMirrorPanel";
import {
  MirrorHost, MirrorPhone, createMirrorToken, mirrorPhoneUrl, mirrorTokenFromHash, phoneScreenShareSupported,
  type MirrorHostState, type MirrorPhoneState, type MirrorSource,
} from "@/lib/phone-mirror";

const HOST_STATUS: Record<MirrorHostState, string> = {
  preparing: "Preparando o QR Code…",
  waiting: "Aguardando o celular",
  connecting: "Celular encontrado, conectando…",
  live: "Celular conectado",
  ended: "Transmissão encerrada",
  error: "Não foi possível conectar",
};

const PHONE_STATUS: Record<MirrorPhoneState, string> = {
  idle: "Nada está sendo transmitido",
  connecting: "Conectando ao computador…",
  live: "Transmitindo para o computador",
  ended: "Transmissão encerrada",
  denied: "Você não autorizou. Nada foi transmitido.",
  "no-host": "A página do computador não respondeu. Gere um novo QR Code nela.",
  error: "Não foi possível conectar. Gere um novo QR Code no computador.",
};

function MirrorVideo({ stream }: { stream: MediaStream }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => { if (ref.current) ref.current.srcObject = stream; }, [stream]);
  return <video ref={ref} autoPlay playsInline muted aria-label="Imagem recebida do celular" className="h-full w-full min-h-0 flex-1 rounded-xl bg-black object-contain" />;
}

function HostWindow() {
  const [token, setToken] = useState(createMirrorToken);
  const [state, setState] = useState<MirrorHostState>("preparing");
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [qr, setQr] = useState("");
  const hostRef = useRef<MirrorHost | null>(null);
  const phoneUrl = mirrorPhoneUrl(window.location.origin, token);

  useEffect(() => {
    setState("preparing");
    setQr("");
    const host = new MirrorHost(token, setState, setStream);
    hostRef.current = host;
    host.start();
    let active = true;
    QRCode.toDataURL(phoneUrl, { width: 320, margin: 2, errorCorrectionLevel: "M" })
      .then(value => { if (active) setQr(value); })
      .catch(() => { if (active) setState("error"); });
    const leave = () => host.close();
    window.addEventListener("pagehide", leave);
    return () => { active = false; window.removeEventListener("pagehide", leave); host.close(); };
  }, [token, phoneUrl]);

  const renew = useCallback(() => setToken(createMirrorToken()), []);
  const finished = state === "ended" || state === "error";

  return <>
    {stream && state === "live" ? <MirrorVideo stream={stream} /> : <>
      <Smartphone className="h-8 w-8 text-primary" />
      {!finished && qr && <img src={qr} width={256} height={256} alt="QR Code para conectar o celular" className="w-40 sm:w-56 max-w-full rounded-xl" />}
      {!finished && <>
        <h2 className="font-semibold">Escaneie com a câmera do celular</h2>
        <p className="max-w-sm text-sm text-muted-foreground">O celular abrirá uma página pedindo sua autorização. Só depois dela a imagem aparece aqui.</p>
        <a href={phoneUrl} target="_blank" rel="noreferrer" className="text-sm text-primary underline underline-offset-4">Abrir o endereço do QR neste aparelho</a>
      </>}
    </>}
    <p role="status" className="rounded-full border border-border px-3 py-1 text-sm">{HOST_STATUS[state]}</p>
    {state === "live" && <Button variant="destructive" onClick={() => { hostRef.current?.close(); setState("ended"); }}>Encerrar transmissão</Button>}
    {finished && <Button onClick={renew}>Gerar novo QR Code</Button>}
  </>;
}

function PhoneWindow({ token }: { token: string | null }) {
  const [state, setState] = useState<MirrorPhoneState>("idle");
  const phoneRef = useRef<MirrorPhone | null>(null);
  const canShareScreen = phoneScreenShareSupported();
  const busy = state === "connecting" || state === "live";

  useEffect(() => {
    const leave = () => phoneRef.current?.stop();
    window.addEventListener("pagehide", leave);
    return () => { window.removeEventListener("pagehide", leave); leave(); };
  }, []);

  if (!token) return <>
    <Smartphone className="h-8 w-8 text-primary" />
    <h2 className="text-xl font-semibold">Abra pelo QR Code</h2>
    <p className="max-w-sm text-sm text-muted-foreground">Este endereço só funciona a partir do QR Code mostrado na página Espelhamento do computador.</p>
    <p role="status" className="rounded-full border border-border px-3 py-1 text-sm">Nada está sendo transmitido</p>
  </>;

  const start = (source: MirrorSource) => {
    phoneRef.current?.stop();
    const phone = new MirrorPhone(token, setState);
    phoneRef.current = phone;
    void phone.start(source);
  };

  return <>
    <Smartphone className="h-8 w-8 text-primary" />
    <h2 className="text-xl font-semibold">Transmitir para o computador</h2>
    <p className="max-w-sm text-sm text-muted-foreground">A imagem vai somente para a página que mostrou o QR Code. Nada é gravado e ninguém controla o seu aparelho.</p>
    {!busy && canShareScreen && <Button onClick={() => start("screen")}>Compartilhar a tela</Button>}
    {!busy && !canShareScreen && <p className="max-w-sm text-sm text-muted-foreground">Este navegador não permite transmitir a tela do celular. Você pode transmitir a câmera.</p>}
    {!busy && <Button variant={canShareScreen ? "outline" : "default"} onClick={() => start("camera")}>Compartilhar a câmera</Button>}
    {busy && <Button variant="destructive" onClick={() => phoneRef.current?.stop()}>Encerrar transmissão</Button>}
    <p role="status" className="rounded-full border border-border px-3 py-1 text-sm">{PHONE_STATUS[state]}</p>
  </>;
}

// The QR carries a one-use pairing code only: no account token and no private data.
export default function Espelhamento() {
  const account = useAccount();
  const { pathname, hash } = useLocation();
  const onPhone = pathname === "/espelhamento/celular";

  return <main className="min-h-[100dvh] bg-background text-foreground px-4 py-8 sm:py-12">
    <div className="mx-auto max-w-5xl space-y-6">
      {!onPhone && <Button asChild variant="ghost"><Link to="/consultorio"><ArrowLeft className="mr-2 h-4 w-4" />Voltar ao consultório</Link></Button>}
      <header className="space-y-2">
        <p className="text-sm font-medium text-primary">Planta y Raiz</p>
        <h1 className="text-2xl sm:text-3xl font-bold">{onPhone ? "Espelhamento no celular" : "Espelhamento"}</h1>
        <p className="text-muted-foreground">Compartilhamento somente com sua autorização</p>
      </header>
      <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(240px,0.65fr)]">
        <section aria-label="Janela de espelhamento" style={{ aspectRatio: "1 / 1", minHeight: 0 }} className="w-full self-start overflow-auto rounded-2xl border border-border bg-card flex flex-col items-center justify-center gap-4 p-5 text-center">
          {onPhone ? <PhoneWindow token={mirrorTokenFromHash(hash)} /> : <HostWindow />}
        </section>
        <aside className="space-y-5 rounded-2xl border border-border bg-card p-6">
          <h2 className="text-lg font-semibold">Como funciona</h2>
          <p className="text-sm text-muted-foreground">O QR Code vale para um único celular e uma única transmissão. A imagem vai direto do celular para esta página, sem gravação.</p>
          <p className="text-sm text-muted-foreground">No Android, o Chrome não permite transmitir a tela inteira por uma página; nesse caso o celular transmite a câmera. A tela inteira do Android depende do aplicativo próprio, ainda não disponível.</p>
          <p className="text-sm text-muted-foreground">Nenhum agente recebe a imagem nem controla o aparelho. Tocar, digitar e abrir aplicativos não está disponível.</p>
          <p className="text-sm text-muted-foreground">Desbloquear o celular não autoriza compartilhamento nem controle. Cada transmissão exige a sua confirmação no aparelho e pode ser encerrada a qualquer momento.</p>
          {!onPhone && account.user && !account.signingOut && <div className="border-t border-border pt-5 space-y-3">
            <h2 className="text-lg font-semibold">Tela deste computador</h2>
            <ScreenMirrorPanel userId={account.user.id} signingOut={account.signingOut} />
          </div>}
          <div className="flex gap-2 text-sm text-muted-foreground"><ShieldCheck className="h-5 w-5 shrink-0 text-primary" /><p>Sem gravação, sem envio a agentes e sem controle remoto.</p></div>
        </aside>
      </div>
    </div>
  </main>;
}
