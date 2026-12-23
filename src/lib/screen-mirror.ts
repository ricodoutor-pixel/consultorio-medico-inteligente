/** Local-only capture: no recorder, network transport, frames or persisted tokens. */
export class ScreenMirrorSession {
  private stream: MediaStream | null = null;
  private generation = 0;
  private removeEnded: (() => void) | null = null;

  constructor(private readonly onStream: (stream: MediaStream | null) => void) {}

  async start(capture: () => Promise<MediaStream>): Promise<void> {
    this.stop();
    const generation = this.generation;
    const stream = await capture();
    // A closed panel or logout while the system chooser was open invalidates capture.
    if (generation !== this.generation) {
      stream.getTracks().forEach(track => track.stop());
      return;
    }
    const tracks = stream.getVideoTracks();
    if (!tracks.some(track => track.readyState === 'live')) {
      stream.getTracks().forEach(track => track.stop());
      throw new Error('No live display track');
    }
    this.stream = stream;
    const ended = () => this.stop();
    tracks.forEach(track => track.addEventListener('ended', ended));
    this.removeEnded = () => tracks.forEach(track => track.removeEventListener('ended', ended));
    this.onStream(stream);
  }

  stop(): void {
    this.generation++;
    this.removeEnded?.();
    this.removeEnded = null;
    this.stream?.getTracks().forEach(track => track.stop());
    this.stream = null;
    this.onStream(null);
  }
}

export function screenMirrorError(error: unknown): string {
  const name = error instanceof Error ? error.name : '';
  if (name === 'NotAllowedError') return 'Compartilhamento não autorizado ou cancelado. Nada foi capturado.';
  if (name === 'NotReadableError') return 'Não foi possível acessar a tela escolhida. Confira as permissões do sistema.';
  return 'Não foi possível iniciar a prévia. Tente novamente em um navegador compatível no computador.';
}