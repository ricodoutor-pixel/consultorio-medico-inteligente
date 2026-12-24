import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import QRCode from "qrcode";
import { ArrowLeft, ShieldCheck, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAccount } from "@/contexts/AccountContext";
import { ScreenMirrorPanel } from "@/components/doctor/ScreenMirrorPanel";

// Public setup instructions only. No account token, pairing session or private data in the QR.
export default function Espelhamento() {
  const account = useAccount();
  const { pathname } = useLocation();
  const mobileInstructions = pathname === "/espelhamento/celular";
  const [qr, setQr] = useState("");
  const [qrError, setQrError] = useState(false);
  const instructionsUrl = "https://www.plantayraiz.com.br/espelhamento/celular";

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(instructionsUrl, { width: 320, margin: 2, errorCorrectionLevel: "M" })
      .then(value => { if (active) setQr(value); })
      .catch(() => { if (active) setQrError(true); });
    return () => { active = false; };
  }, []);

  return <main className="min-h-[100dvh] bg-background text-foreground px-4 py-8 sm:py-12">
    <div className="mx-auto max-w-5xl space-y-6">
      <Button asChild variant="ghost"><Link to="/consultorio"><ArrowLeft className="mr-2 h-4 w-4" />Voltar ao consultório</Link></Button>
      <header className="space-y-2">
        <p className="text-sm font-medium text-primary">Planta y Raiz</p>
        <h1 className="text-2xl sm:text-3xl font-bold">{mobileInstructions ? "Espelhamento no celular" : "Espelhamento"}</h1>
        <p className="text-muted-foreground">Android e iPhone · Compartilhamento somente com sua autorização</p>
      </header>
      <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(240px,0.65fr)]">
        <section aria-label="Janela de espelhamento" style={{ aspectRatio: "1 / 1", minHeight: 0 }} className="w-full self-start overflow-auto rounded-2xl border border-border bg-card flex flex-col items-center justify-center gap-4 p-5 text-center">
          <Smartphone className="h-8 w-8 text-primary" />
          {mobileInstructions ? <>
            <h2 className="text-xl font-semibold">Instruções abertas no celular</h2>
            <p className="max-w-sm text-sm text-muted-foreground">Nenhuma tela está sendo transmitida. Escanear o QR Code não autoriza acesso ao seu aparelho.</p>
          </> : <>
            {qr && <img src={qr} width={256} height={256} alt="QR Code para abrir instruções no celular" className="w-40 sm:w-56 max-w-full rounded-xl" />}
            {!qr && <p role="status">{qrError ? "Não foi possível gerar o QR Code. Use o link abaixo." : "Gerando QR Code…"}</p>}
            <h2 className="font-semibold">Escaneie para abrir as instruções</h2>
            <p className="max-w-sm text-sm text-muted-foreground">Este QR ainda não conecta nem transmite a tela do celular.</p>
            <Link to="/espelhamento/celular" className="text-sm text-primary underline underline-offset-4">Abrir instruções neste aparelho</Link>
          </>}
          <p role="status" className="rounded-full border border-border px-3 py-1 text-sm">Nenhum celular conectado</p>
        </section>
        <aside className="space-y-5 rounded-2xl border border-border bg-card p-6">
          <h2 className="text-lg font-semibold">O que está disponível</h2>
          <p className="text-sm text-muted-foreground">A prévia local permite escolher uma janela deste computador. Ela não conecta o celular diretamente.</p>
          {!mobileInstructions && account.user && !account.signingOut && <ScreenMirrorPanel userId={account.user.id} signingOut={account.signingOut} />}
          <div className="border-t border-border pt-5 space-y-3">
            <h2 className="text-lg font-semibold">Conexão do celular pendente</h2>
            <p className="text-sm text-muted-foreground">Para a tela aparecer nesta janela, ainda é necessário integrar a transmissão autorizada no Android e no iPhone.</p>
            <p className="text-sm text-muted-foreground">O Claude não está conectado. Tocar, digitar e abrir aplicativos exige outra integração e permissões específicas; não está disponível nesta página.</p>
            <p className="text-sm text-muted-foreground">Desbloquear o celular não autoriza compartilhamento nem controle. Cada conexão precisa de uma confirmação explícita no aparelho e de uma opção para encerrar o acesso.</p>
          </div>
          <div className="flex gap-2 text-sm text-muted-foreground"><ShieldCheck className="h-5 w-5 shrink-0 text-primary" /><p>Nenhuma imagem enviada a agentes. Sem gravação ou controle remoto nesta etapa.</p></div>
          <p className="text-xs text-muted-foreground">O QR usa o domínio oficial. As instruções só estarão disponíveis nele após a publicação desta atualização.</p>
        </aside>
      </div>
    </div>
  </main>;
}