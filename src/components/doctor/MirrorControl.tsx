import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import type { Command, useCommanding } from "@/hooks/useCommanding";
import { MAX_TYPED, orderFromPointer, orderFromWheel, type Order } from "@/lib/mirror-control";

const PLACES = [["back", "Voltar"], ["home", "Início"], ["recents", "Recentes"]] as const;
/** Um deslize menor que isto poderia virar toque no celular. */
const MIN_ROLL_PX = 40;
const ROLL_PAUSE_MS = 250;
const LINE_PX = 32;
/** Tecla de apagar segurada: o que passar disto enquanto o celular responde se perde. */
const MAX_WAITING_KEYS = 8;

function sight(video: RefObject<HTMLVideoElement>) {
  const element = video.current;
  return element?.videoWidth ? { box: element.getBoundingClientRect(), picture: { width: element.videoWidth, height: element.videoHeight } } : null;
}

/** Fica sobre o vídeo: clique é toque, arrasto e rodinha são deslize, e o teclado escreve no campo selecionado do celular. */
export function AimLayer({ video, command }: { video: RefObject<HTMLVideoElement>; command: Command }) {
  const layer = useRef<HTMLDivElement>(null);
  const keyboard = useRef<HTMLTextAreaElement>(null);
  const down = useRef<{ x: number; y: number; at: number } | null>(null);
  const waitingKeys = useRef<Order[]>([]);
  const sendingKeys = useRef(false);
  const latest = useRef(command);
  useEffect(() => { latest.current = command; }, [command]);

  // O React só escuta a rodinha de um jeito que não deixa segurar a rolagem da página.
  useEffect(() => {
    const element = layer.current!;
    const roll = { x: 0, y: 0 };
    let at = { x: 0, y: 0 };
    let last = 0;
    let sending = false;
    const send = async () => {
      if (sending) return;
      sending = true;
      while (Math.hypot(roll.x, roll.y) >= MIN_ROLL_PX) {
        const seen = sight(video);
        const order = seen && orderFromWheel(at, roll, seen.box, seen.picture);
        roll.x = roll.y = 0;
        if (order) await latest.current(order, seen.picture, true);
      }
      sending = false;
    };
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey) return; // zoom da página
      event.preventDefault();
      if (!sending && event.timeStamp - last > ROLL_PAUSE_MS) roll.x = roll.y = 0;
      last = event.timeStamp;
      const unit = event.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? 1 : LINE_PX;
      roll.x += event.deltaX * unit;
      roll.y += event.deltaY * unit;
      at = { x: event.clientX, y: event.clientY };
      void send();
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      element.removeEventListener("wheel", onWheel);
      // Desligar os comandos descarta também o que ainda não saiu daqui.
      roll.x = roll.y = 0;
      waitingKeys.current = [];
    };
  }, [video]);

  const moment = (event: PointerEvent) => ({ x: event.clientX, y: event.clientY, at: event.timeStamp });
  const release = (event: PointerEvent) => {
    const from = down.current;
    down.current = null;
    const seen = sight(video);
    if (!from || !seen) return;
    const order = orderFromPointer(from, moment(event), seen.box, seen.picture);
    if (order) void command(order, seen.picture);
    if (event.pointerType === "mouse") keyboard.current?.focus({ preventScroll: true });
  };

  /** Na ordem e um por vez; o que se escreve enquanto o celular responde vai junto no envio seguinte. */
  const press = async (order: Order) => {
    const last = waitingKeys.current.at(-1);
    if (order.do === "type" && last?.do === "type" && last.text.length + order.text.length <= MAX_TYPED) last.text += order.text;
    else waitingKeys.current.push(order);
    if (sendingKeys.current) return;
    sendingKeys.current = true;
    for (let next = waitingKeys.current.shift(); next; next = waitingKeys.current.shift()) {
      if (await latest.current(next, undefined, true) !== "done") waitingKeys.current = [];
    }
    sendingKeys.current = false;
  };
  const write = () => {
    const field = keyboard.current!;
    const text = field.value.replace(/[\r\n\t]+/g, " ");
    field.value = "";
    for (let i = 0; i < text.length; i += MAX_TYPED) void press({ do: "type", text: text.slice(i, i + MAX_TYPED) });
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.nativeEvent.isComposing || (event.key !== "Backspace" && event.key !== "Enter")) return;
    event.preventDefault();
    if (waitingKeys.current.length < MAX_WAITING_KEYS) void press({ do: "key", key: event.key === "Enter" ? "enter" : "erase" });
  };

  return <div
    ref={layer}
    data-testid="mirror-aim"
    className="absolute inset-0 cursor-pointer touch-none focus-within:ring-2 focus-within:ring-inset focus-within:ring-primary"
    onPointerDown={event => {
      if (event.button !== 0) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      down.current = moment(event);
    }}
    onPointerUp={release}
    onPointerCancel={() => { down.current = null; }}
  >
    {/* Invisível e sempre vazio: só recebe as teclas, com os acentos já montados, e as repassa. */}
    <textarea
      ref={keyboard}
      aria-label="Teclado para o celular"
      className="pointer-events-none absolute h-px w-px resize-none opacity-0"
      autoCapitalize="off"
      autoComplete="off"
      spellCheck={false}
      onKeyDown={onKeyDown}
      onInput={event => { if (!(event.nativeEvent as InputEvent).isComposing) write(); }}
      onCompositionEnd={write}
    />
  </div>;
}

/**
 * O botão tocado envia, exclui ou confirma alguma coisa: o celular só toca nele depois deste segundo clique. Fica no
 * alto da janela, longe dos avisos do rodapé.
 */
export function ConfirmTap({ label, confirm, cancel }: NonNullable<ReturnType<typeof useCommanding>["question"]>) {
  const text = useId();
  return <div role="alertdialog" aria-label="Confirmar o toque" aria-describedby={text} className="absolute inset-x-0 top-0 space-y-3 border-b border-border bg-card p-4 text-sm">
    <p id={text}>No celular, este botão é <strong>{label}</strong>. Tocar nele?</p>
    <div className="flex flex-wrap gap-2">
      <Button onClick={confirm}>Sim, tocar</Button>
      <Button variant="outline" autoFocus onClick={cancel}>Cancelar</Button>
    </div>
  </div>;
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
      <p>Clique na imagem para tocar e segure para o toque longo. Arraste ou use a rodinha para rolar. Depois de tocar num campo de texto, escreva pelo teclado.</p>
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
      <p className="text-muted-foreground">Enviar, excluir e confirmar pedem mais um clique. Senha, pagamento, banco e configurações ficam para o dedo, no próprio celular.</p>
    </> : <p className="text-muted-foreground">O celular autorizou. Ligue aqui para usar os aplicativos dele por esta janela, com o mouse e o teclado.</p>}
    {on && notice && <p role="status">{notice}</p>}
  </section>;
}
