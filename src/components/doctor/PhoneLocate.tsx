import { useEffect, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";
import { Circle, CircleMarker, MapContainer, Polyline, TileLayer, useMap, useMapEvents } from "react-leaflet";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { ago, far, locate, travelled, type TrackedPhone } from "@/lib/phone-locate";

const EVERY_MS = 10_000;
/** O celular dá notícia a cada 5 minutos, e parado há muito tempo, a cada 10. Além disto, algo o impede. */
const SILENT_S = 20 * 60;
/** Quanto vale um pedido para tocar (phone_locate_ring). */
const RING_S = 15 * 60;
const FINDER = "https://www.google.com/android/find";

const ERROR: Record<string, string> = {
  sign_in_required: "Entre de novo na sua conta para ver a localização.",
  unavailable: "A localização ainda não foi ativada no servidor.",
  offline: "Não foi possível falar com o servidor. Confira a internet deste aparelho.",
};

/** Os celulares da conta, atualizados enquanto a página está à vista. Sem rede, continua o que já se sabia. */
function useTrackedPhones() {
  const [phones, setPhones] = useState<TrackedPhone[] | null>(null);
  const [error, setError] = useState("");
  const [round, setRound] = useState(0);
  useEffect(() => {
    let over = false;
    let timer: ReturnType<typeof setTimeout>;
    const look = async () => {
      if (!document.hidden) {
        const reply = await locate<{ phones: TrackedPhone[] }>("view");
        if (over) return;
        setError(reply.error ?? "");
        if (reply.phones) setPhones(reply.phones);
      }
      timer = setTimeout(look, EVERY_MS);
    };
    void look();
    const back = () => { if (!document.hidden) setRound(value => value + 1); };
    document.addEventListener("visibilitychange", back);
    return () => {
      over = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", back);
    };
  }, [round]);
  return { phones, error, refresh: () => setRound(value => value + 1) };
}

/** Onde estão os celulares da conta. Vale também com o celular longe daqui: não precisa do espelhamento. */
export default function PhoneLocate({ close }: { close: () => void }) {
  const { phones, error, refresh } = useTrackedPhones();
  const [chosen, setChosen] = useState("");
  const phone = phones?.find(({ id }) => id === chosen) ?? phones?.[0];
  return <section aria-label="Localização" className="mx-auto max-w-5xl space-y-4 rounded-2xl border border-border bg-card p-4 text-sm sm:p-6 [&_p]:text-sm">
    <div className="flex items-center justify-between gap-3">
      <h2 className="text-lg font-semibold">Onde está o celular</h2>
      <Button variant="ghost" size="sm" onClick={close}>Fechar</Button>
    </div>
    {error && <p role="alert" className="font-medium text-destructive">{ERROR[error] ?? ERROR.offline}</p>}
    {!phones && !error && <p role="status">Procurando os celulares desta conta…</p>}
    {phones && phones.length > 1 && <ToggleGroup type="single" variant="outline" aria-label="Celular" className="flex-wrap justify-start" value={phone!.id} onValueChange={id => { if (id) setChosen(id); }}>
      {phones.map(({ id, name }) => <ToggleGroupItem key={id} value={id}>{name}</ToggleGroupItem>)}
    </ToggleGroup>}
    {phone && <Phone key={phone.id} phone={phone} refresh={refresh} />}
    {phones?.length === 0 && <div className="space-y-2">
      <p>Nenhum celular desta conta está com a localização ligada. Para ligar:</p>
      <ol className="list-decimal space-y-1 pl-5 text-muted-foreground [&>li]:text-sm">
        <li>Mostre o celular nesta página, pelo QR Code.</li>
        <li>Nele, abra o aplicativo Planta y Raiz e toque em “Localização deste celular”.</li>
        <li>Toque em “Ligar a localização” e em “Permitir”.</li>
      </ol>
    </div>}
    {phones && <p className="text-muted-foreground">
      Perda ou furto? O <a href={FINDER} target="_blank" rel="noreferrer" className="font-medium text-primary underline">Localizador do Google</a> bloqueia e apaga o aparelho de longe. Se foi furto, não vá buscar: leve a posição à polícia.
    </p>}
  </section>;
}

function news({ off, seen, last }: TrackedPhone): string {
  if (off) return `A localização foi desligada no próprio celular ${ago(seen)}.`;
  if (seen > SILENT_S) return `Sem notícia do celular ${ago(seen)}. Ele pode estar desligado, sem internet ou ter reiniciado: abrir o aplicativo nele religa a localização.`;
  if (!last) return "O celular ainda não mandou a posição. Deixe a localização do Android ligada e, se puder, chegue perto de uma janela.";
  // O celular só fica sabendo que o mapa está aberto na notícia seguinte.
  return `Última notícia do celular: ${ago(seen)}.${seen < 60 ? "" : " A próxima costuma chegar em até 5 minutos. Com o mapa aberto, as outras vêm a cada 10 segundos."}`;
}

function Phone({ phone, refresh }: { phone: TrackedPhone; refresh: () => void }) {
  const { id, name, last, route, days, battery, off, ringing } = phone;
  /** Do pedido para tocar até o celular atender. "asked": a lista ainda não chegou com ele. */
  const [ring, setRing] = useState<"" | "asked" | "waiting">("");
  if (ringing && ring !== "waiting") setRing("waiting");
  const [notice, setNotice] = useState("");
  /** O ponto do trajeto que a pessoa está olhando; nulo é onde ele está agora. */
  const [then, setThen] = useState<number | null>(null);
  const spot = then === null ? undefined : route[then];
  const way = travelled(route);
  const run = async (what: "ring" | "forget", args: object) => {
    const { error } = await locate(what, { p_tracker: id, ...args });
    setNotice(error ? ERROR[error] ?? "Não deu certo. Tente de novo." : "");
    refresh();
    return !error;
  };
  return <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_16rem]">
    <div className="space-y-3">
      <p role="status" className="font-medium">{news(phone)}</p>
      {last && <>
        <PhoneMap last={last} route={route} spot={spot} />
        {route.length > 1 && <label className="block space-y-1">
          <span>{spot ? <>Onde estava às <strong>{clock(spot[0])}</strong></> : "Arraste para ver por onde passou"}</span>
          <input type="range" className="w-full bg-transparent accent-primary ![appearance:auto]" min={0} max={route.length - 1} value={then ?? route.length - 1} aria-valuetext={spot ? `Às ${clock(spot[0])}` : "Agora"}
            onChange={event => { const at = Number(event.target.value); setThen(at === route.length - 1 ? null : at); }} />
        </label>}
      </>}
    </div>
    <div className="space-y-4">
      {last && <div className="space-y-1">
        <p>Posição de {ago(last[0])}, com erro de até {far(last[3])}.</p>
        <p><a href={`https://www.google.com/maps/search/?api=1&query=${last[1]},${last[2]}`} target="_blank" rel="noreferrer" className="font-medium text-primary underline">Abrir no Google Maps</a></p>
      </div>}
      {battery !== null && <p>Bateria: {battery}%</p>}
      {way > 0 && <p>Percorreu {far(way)} em 24 horas.</p>}
      {days.length > 0 && <table className="w-full text-left">
        <caption className="pb-1 text-left font-medium">Passos e andares subidos</caption>
        <tbody>{days.map(({ day, steps, floors }) => <tr key={day}>
          <th scope="row" className="font-normal text-muted-foreground">{weekday(day)}</th>
          <td className="text-right tabular-nums">{steps.toLocaleString("pt-BR")} {steps === 1 ? "passo" : "passos"}</td>
          <td className="text-right tabular-nums">{floors === null ? "" : `${floors} ${floors === 1 ? "andar" : "andares"}`}</td>
        </tr>)}</tbody>
      </table>}
      {days.length > 0 && days.every(({ floors }) => floors === null) && <p className="text-muted-foreground">Este celular não tem o sensor que conta andares.</p>}
      <div className="flex flex-wrap gap-2">
        {!off && <Button size="sm" onClick={async () => { if (await run("ring", {})) setRing("asked"); }}>Tocar o celular</Button>}
        <Ask button="Apagar o trajeto" title="Apagar o trajeto?" text={`O caminho e a posição de ${name} somem daqui e do servidor. O celular continua ligado à conta.`} yes="Apagar" go={() => { setThen(null); void run("forget", { p_phone: false }); }} />
        <Ask button="Tirar este celular" title="Tirar este celular da conta?" text={`${name} para de mandar a posição, e o trajeto e os passos dele são apagados. Para voltar, é preciso ligar de novo no próprio celular.`} yes="Tirar" go={() => void run("forget", { p_phone: true })} />
      </div>
      {ring && <p role="status">{ringing || ring === "asked" ? "Pedido feito. O celular toca assim que der notícia: costuma levar poucos minutos."
        : phone.seen < RING_S ? "O celular recebeu o pedido e toca por até 5 minutos. Se você não ouvir, os avisos do aplicativo podem estar desligados nele."
          : "O celular não deu notícia em 15 minutos, e o pedido venceu. Peça de novo quando ele voltar."}</p>}
      {notice && <p role="alert" className="font-medium text-destructive">{notice}</p>}
    </div>
  </div>;
}

const clock = (age: number) => new Date(Date.now() - age * 1_000).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
const weekday = (day: string) => new Date(`${day}T12:00:00`).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" });

function Ask({ button, title, text, yes, go }: { button: string; title: string; text: string; yes: string; go: () => void }) {
  return <AlertDialog>
    <AlertDialogTrigger asChild><Button variant="outline" size="sm">{button}</Button></AlertDialogTrigger>
    <AlertDialogContent>
      <AlertDialogHeader><AlertDialogTitle>{title}</AlertDialogTitle><AlertDialogDescription>{text}</AlertDialogDescription></AlertDialogHeader>
      <AlertDialogFooter><AlertDialogCancel>Cancelar</AlertDialogCancel><AlertDialogAction onClick={go}>{yes}</AlertDialogAction></AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>;
}

const LINE = { color: "#0b7a45", weight: 5, opacity: 0.85 };
const HERE = { color: "#ffffff", weight: 3, fillColor: "#0b7a45", fillOpacity: 1 };
const THEN = { color: "#ffffff", weight: 3, fillColor: "#b45309", fillOpacity: 1 };
const AROUND = { color: "#0b7a45", weight: 1, fillOpacity: 0.12 };

function PhoneMap({ last, route, spot }: Pick<TrackedPhone, "route"> & { last: NonNullable<TrackedPhone["last"]>; spot: TrackedPhone["route"][number] | undefined }) {
  const [, lat, lon, accuracy] = last;
  // "isolate": as camadas do mapa têm alturas próprias, que passariam por cima dos avisos do site.
  return <div role="region" aria-label="Mapa" className="isolate h-[min(60dvh,28rem)] overflow-hidden rounded-xl border border-border">
    <MapContainer center={[lat, lon]} zoom={16} className="h-full w-full">
      <TileLayer url="https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}" attribution="© Esri e colaboradores" maxZoom={19} />
      <Polyline positions={route.map(([, lat, lon]) => [lat, lon])} pathOptions={LINE} />
      <Circle center={[lat, lon]} radius={accuracy} pathOptions={AROUND} />
      <CircleMarker center={[lat, lon]} radius={10} pathOptions={HERE} />
      {spot && <CircleMarker center={[spot[1], spot[2]]} radius={9} pathOptions={THEN} />}
      <Follow lat={spot?.[1] ?? lat} lon={spot?.[2] ?? lon} />
    </MapContainer>
  </div>;
}

/** O mapa acompanha o celular até a pessoa arrastar para olhar outro lugar. */
function Follow({ lat, lon }: { lat: number; lon: number }) {
  const map = useMap();
  const [free, setFree] = useState(false);
  const first = useRef(true);
  useMapEvents({ dragstart: () => setFree(true) });
  useEffect(() => {
    if (first.current) first.current = false;
    else if (!free) map.panTo([lat, lon]);
  }, [map, lat, lon, free]);
  if (!free) return null;
  return <Button size="sm" className="absolute bottom-8 left-3 z-[1000]" onClick={() => setFree(false)}>Voltar ao celular</Button>;
}
