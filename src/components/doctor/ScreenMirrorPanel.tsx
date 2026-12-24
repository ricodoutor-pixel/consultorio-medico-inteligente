import { useCallback, useEffect, useRef, useState } from 'react';
import { Monitor, MonitorOff, Eye, EyeOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { ScreenMirrorSession, screenMirrorError } from '@/lib/screen-mirror';

interface Props { userId: string | null; signingOut?: boolean }

export function ScreenMirrorPanel({ userId, signingOut = false }: Props) {
  const [open, setOpen] = useState(false);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [pending, setPending] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [error, setError] = useState('');
  const video = useRef<HTMLVideoElement | null>(null);
  const session = useRef<ScreenMirrorSession | null>(null);
  if (!session.current) session.current = new ScreenMirrorSession(setStream);
  const request = useRef(0);
  const supported = typeof window !== 'undefined' && window.isSecureContext &&
    typeof navigator.mediaDevices?.getDisplayMedia === 'function';

  const stop = useCallback(() => {
    request.current++;
    session.current?.stop();
    if (video.current) video.current.srcObject = null;
    setPending(false);
    setHidden(false);
  }, []);

  useEffect(() => {
    // Account changes, logout and unmount always stop every capture track.
    return () => stop();
  }, [userId, stop]);

  useEffect(() => {
    if (!userId || signingOut) { stop(); setOpen(false); }
  }, [userId, signingOut, stop]);

  useEffect(() => {
    const onExit = () => stop();
    window.addEventListener('pagehide', onExit);
    window.addEventListener('beforeunload', onExit);
    return () => {
      window.removeEventListener('pagehide', onExit);
      window.removeEventListener('beforeunload', onExit);
    };
  }, [stop]);

  useEffect(() => {
    const element = video.current;
    if (!element) return;
    element.srcObject = stream;
    if (stream) void element.play().catch(() => {
      setError('Use o controle de reprodução para exibir a prévia.');
    });
    return () => { element.srcObject = null; };
  }, [stream, open, hidden]);

  const start = async () => {
    if (!supported || !userId || signingOut || pending) return;
    setError('');
    setPending(true);
    const id = ++request.current;
    try {
      // Called directly from the user gesture; the browser owns permission and selection.
      await session.current!.start(() => navigator.mediaDevices.getDisplayMedia({ video: true, audio: false }));
    } catch (err) {
      if (request.current === id) setError(screenMirrorError(err));
    } finally {
      if (request.current === id) setPending(false);
    }
  };

  if (!userId || signingOut) return null;

  return <>
    <Button variant="outline" className="w-auto rounded-full" onClick={() => setOpen(true)}>
      <Monitor size={16} className="mr-2" /> Abrir espelhamento
    </Button>
    <Dialog open={open} onOpenChange={value => {
      if (!value) { stop(); setError(''); }
      setOpen(value);
    }}>
      <DialogContent className="max-w-3xl">
        <DialogHeader className="pr-8">
          <DialogTitle>Espelhamento — compartilhamento assistido</DialogTitle>
          <DialogDescription>
            Primeira etapa: prévia local de uma aba, janela ou tela deste computador, escolhida por você.
          </DialogDescription>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          Não conecta o celular por QR Code nem controla aplicativos. Se o celular já estiver espelhado
          no computador por outro recurso, selecione essa janela no navegador.
        </p>
        <div className="rounded-lg border border-border bg-muted/30 p-3 text-sm">
          Sem gravação, áudio, envio de imagens ou cobrança nesta etapa. A Enfª Brisa não recebe nem
          analisa esta tela. Compartilhe somente conteúdo autorizado; feche dados sensíveis antes de começar.
        </div>
        {!supported && <p role="status" className="text-sm text-muted-foreground">
          Este navegador não oferece compartilhamento de tela. Abra o consultório em um navegador compatível no computador.
        </p>}
        <p role="status" aria-live="polite" className="text-sm font-medium">
          {pending ? 'Aguardando sua autorização no navegador' : stream ? 'Prévia local ativa' : 'Compartilhamento encerrado'}
        </p>
        {stream && <div className="rounded-lg border border-border overflow-hidden bg-muted">
          {hidden ? <p className="p-8 text-center text-sm">Prévia oculta — a captura continua ativa. Use Encerrar para parar.</p> :
            <video ref={video} autoPlay playsInline muted controls aria-label="Prévia da tela compartilhada" className="w-full max-h-[45dvh] object-contain" />}
        </div>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <div className="flex flex-wrap gap-2">
          {!stream && <Button disabled={!supported || pending} onClick={() => void start()}>Escolher tela para compartilhar</Button>}
          {stream && <Button variant="outline" onClick={() => setHidden(value => !value)}>
            {hidden ? <Eye size={16} className="mr-2" /> : <EyeOff size={16} className="mr-2" />}
            {hidden ? 'Mostrar prévia' : 'Ocultar prévia'}
          </Button>}
          {(stream || pending) && <Button variant="destructive" onClick={stop}><MonitorOff size={16} className="mr-2" />Encerrar compartilhamento</Button>}
        </div>
        <p className="text-xs text-muted-foreground">Fechar este painel, sair da conta ou sair desta página encerra a captura. Uma nova captura exige nova autorização.</p>
      </DialogContent>
    </Dialog>
  </>;
}