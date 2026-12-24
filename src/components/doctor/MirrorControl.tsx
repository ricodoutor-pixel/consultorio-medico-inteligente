import { useRef, useState, type FormEvent, type PointerEvent, type RefObject } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import type { SendOrder, useCommanding } from "@/hooks/useCommanding";
import { MAX_TYPED, orderFromPointer } from "@/lib/mirror-control";

const PLACES = [["back", "Voltar"], ["home", "Início"], ["recents", "Recentes"]] as const;

/** Fica sobre o vídeo e transforma clique em toque e arrasto em deslize. */
export function AimLayer({ video, command }: { video: RefObject<HTMLVideoElement>; command: SendOrder }) {
  const down = useRef<{ x: number; y: number; at: number } | null>(null);
  const moment = (event: PointerEvent) => ({ x: event.clientX, y: event.clientY, at: event.timeStamp });

  const release = (event: PointerEvent) => {
    const from = down.current;
    down.current = null;
    if (!from || !video.current?.videoWidth) return;
    const picture = { width: video.current.videoWidth, height: video.current.videoHeight };
    const order = orderFromPointer(from, moment(event), video.current.getBoundingClientRect(), picture);
    if (order) void command(order, picture);
  };

  return <div
    data-testid="mirror-aim"
    className="absolute inset-0 cursor-pointer touch-none"
    onPointerDown={event => {
      if (event.button !== 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      down.current = moment(event);
    }}
    onPointerUp={release}
    onPointerCancel={() => { down.current = null; }}
  />;
}

export function MirrorControl({ on, setOn, notice, command }: ReturnType<typeof useCommanding>) {
  const [text, setText] = useState("");
  const write = async (event: FormEvent) => {
    event.preventDefault();
    if (await command({ do: "type", text }) === "done") setText("");
  };

  return <section aria-label="Comandos no celular" className="space-y-4 rounded-2xl border border-border bg-card p-6 text-sm">
    <div className="flex items-center justify-between gap-3">
      <label htmlFor="mirror-control" className="text-lg font-semibold">Comandar pelo computador</label>
      <Switch id="mirror-control" className="min-h-0" checked={on} onCheckedChange={setOn} />
    </div>
    {on ? <>
      <p>Clique na imagem para tocar. Arraste para deslizar.</p>
      <div className="flex flex-wrap gap-2">
        {PLACES.map(([to, label]) => <Button key={to} variant="outline" onClick={() => void command({ do: "go", to })}>{label}</Button>)}
      </div>
      <form onSubmit={write} className="space-y-2">
        <label htmlFor="mirror-type" className="block">Escrever no campo selecionado do celular</label>
        <div className="flex gap-2">
          <Input id="mirror-type" value={text} onChange={event => setText(event.target.value)} maxLength={MAX_TYPED} autoComplete="off" required />
          <Button type="submit" variant="outline">Escrever</Button>
        </div>
      </form>
      <p className="text-muted-foreground">Senha, pagamento, envio, confirmação e configurações ficam para o dedo, no próprio celular. Quem comanda é você: o Claude não toca nele.</p>
    </> : <p className="text-muted-foreground">O celular autorizou. Ligue aqui para tocar, deslizar e escrever nele por esta janela.</p>}
    {on && notice && <p role="status">{notice}</p>}
  </section>;
}
