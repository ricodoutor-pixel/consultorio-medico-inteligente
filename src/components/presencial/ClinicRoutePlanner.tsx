import { useEffect, useRef, useState } from "react";
import { Car, Loader2, LocateFixed, Navigation, Square } from "lucide-react";
import { Link } from "react-router-dom";
import ClinicMap from "@/components/presencial/ClinicMap";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { clinicFullAddress, type PartnerClinic } from "@/data/partner-clinics";
import {
  distanceKm, formatKm, formatMinutes, geocodeBrazil, googleMapsLink, routeByCar, wazeLink, type ClinicRoute, type GeoPoint,
} from "@/lib/clinic-route";

/** Intervalo mínimo entre recálculos durante a viagem (o serviço de rotas é público e gratuito). */
const REROUTE_MS = 30_000;

const pointOf = (c: PartnerClinic): GeoPoint => ({ lat: c.latitude, lng: c.longitude });

export function ClinicRoutePlanner({ clinic, clinics }: { clinic: PartnerClinic; clinics: PartnerClinic[] }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [driving, setDriving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [route, setRoute] = useState<ClinicRoute | null>(null);
  const watchId = useRef<number | null>(null);
  const request = useRef(0);

  const address = clinicFullAddress(clinic);

  const trace = async (origin: GeoPoint) => {
    const mine = ++request.current;
    const r = await routeByCar(origin, pointOf(clinic));
    if (mine === request.current) setRoute(r);
  };

  const stopDriving = () => {
    if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current);
    watchId.current = null;
    setDriving(false);
  };

  useEffect(() => () => {
    request.current++;
    if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current);
  }, []);

  const search = async () => {
    if (busy || text.trim().length < 5) return;
    stopDriving();
    setBusy(true);
    setError(null);
    try {
      const point = await geocodeBrazil(text);
      if (point) await trace(point);
      else setError("Não encontramos esse endereço. Inclua a cidade ou digite o CEP.");
    } catch {
      setError("A busca de endereço não respondeu. Tente de novo ou abra no Google Maps.");
    } finally {
      setBusy(false);
    }
  };

  const startDriving = () => {
    if (!navigator.geolocation) {
      setError("Seu navegador não informa a localização. Digite seu endereço ou CEP.");
      return;
    }
    setError(null);
    setBusy(true);
    setDriving(true);
    let last = 0;
    watchId.current = navigator.geolocation.watchPosition(
      (pos) => {
        if (Date.now() - last < REROUTE_MS) return;
        last = Date.now();
        void trace({ lat: pos.coords.latitude, lng: pos.coords.longitude }).finally(() => setBusy(false));
      },
      (e) => {
        if (last && e.code !== e.PERMISSION_DENIED) return; // falha passageira do GPS no caminho
        stopDriving();
        setBusy(false);
        setError("Não conseguimos sua localização. Autorize no navegador ou digite seu endereço.");
      },
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 10_000 },
    );
  };

  const nearest = route
    ? [...clinics].sort((a, b) => distanceKm(route.origin, pointOf(a)) - distanceKm(route.origin, pointOf(b)))[0]
    : null;

  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-card lg:grid lg:grid-cols-[22rem_1fr]">
      <div className="space-y-3 p-4 md:space-y-4 md:p-5">
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); void search(); }}>
          <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Seu endereço ou CEP" aria-label="Seu endereço ou CEP" className="text-base md:text-sm" />
          <Button type="submit" disabled={busy || text.trim().length < 5}>
            {busy && !driving ? <Loader2 className="animate-spin" size={16} aria-label="Traçando rota" /> : "Traçar"}
          </Button>
        </form>
        {driving ? (
          <Button variant="outline" className="w-full gap-2" onClick={() => { stopDriving(); setBusy(false); }}>
            {busy ? <Loader2 className="animate-spin" size={16} /> : <Square size={14} />} Parar de acompanhar
          </Button>
        ) : (
          <Button variant="outline" className="w-full gap-2" disabled={busy} onClick={startDriving}>
            <LocateFixed size={16} /> Ir da minha localização
          </Button>
        )}
        <div aria-live="polite">
          {error && <p className="text-sm text-destructive">{error}</p>}
          {route && !error && (
            <div className="rounded-lg border border-primary/30 bg-primary/10 p-3">
              <p className="text-xl font-black tabular-nums text-foreground">
                {formatKm(route.km)}{route.minutes !== null && ` · ${formatMinutes(route.minutes)} de carro`}
              </p>
              <p className="text-sm text-muted-foreground">
                {route.minutes === null
                  ? "Distância em linha reta. O serviço de rotas não respondeu."
                  : driving ? "Atualizando no caminho." : "Tempo estimado, sem contar o trânsito."}
              </p>
            </div>
          )}
          {nearest && nearest.id !== clinic.id && (
            <p className="mt-3 text-sm text-muted-foreground">
              Há uma unidade mais perto de você:{" "}
              <Link to={`/presencial/${nearest.slug}`} className="font-semibold text-primary hover:underline">{nearest.name}</Link>
            </p>
          )}
        </div>
        <div>
          <p className="mb-2 text-sm font-semibold text-foreground">Navegar com voz até a clínica</p>
          <div className="grid grid-cols-2 gap-2">
            <Button variant="outline" asChild className="gap-2">
              <a href={googleMapsLink(address, driving ? null : route?.origin)} target="_blank" rel="noopener noreferrer"><Navigation size={16} /> Google Maps</a>
            </Button>
            <Button variant="outline" asChild className="gap-2">
              <a href={wazeLink(address)} target="_blank" rel="noopener noreferrer"><Car size={16} /> Waze</a>
            </Button>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">Seu endereço é usado só para traçar a rota nos serviços de mapa. Não guardamos.</p>
      </div>
      <div className="relative isolate z-0 h-60 md:h-[22rem] lg:h-auto lg:min-h-[26rem]">
        <ClinicMap clinics={[clinic]} selected={clinic} route={route} onSelect={() => undefined} scrollZoom={false} />
      </div>
    </div>
  );
}
