import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CarFront, CheckCircle2, Loader2 } from "lucide-react";
import { ReceiptButton } from "@/components/presencial/ReceiptButton";
import { Button } from "@/components/ui/button";
import { useAccount } from "@/contexts/AccountContext";
import type { PartnerClinic } from "@/data/partner-clinics";
import { supabase } from "@/integrations/supabase/client";
import { todaySP } from "@/lib/clinic-report";
import { formatKm, formatMinutes, routeByCar } from "@/lib/clinic-route";

const db = supabase as any;
const TZ = "America/Sao_Paulo";
const SEND_MS = 60_000;

/** Próximo atendimento do paciente nesta clínica e, no dia, o aviso "estou a caminho". */
export function MyClinicVisit({ clinic }: { clinic: PartnerClinic }) {
  const { user } = useAccount();
  const [going, setGoing] = useState(false);
  const [eta, setEta] = useState<{ km: number; minutes: number | null } | null>(null);
  const [arrived, setArrived] = useState(false);
  const [error, setError] = useState("");
  const watchId = useRef<number | null>(null);

  const q = useQuery({
    queryKey: ["my-clinic-visit", user?.id, clinic.slug],
    enabled: Boolean(user),
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data, error: e } = await db.from("clinic_bookings")
        .select("id, code, service_name, scheduled_at, status, partner_clinics!inner(slug)")
        .eq("patient_id", user!.id).eq("partner_clinics.slug", clinic.slug).in("status", ["paid", "reserved"])
        .gte("scheduled_at", new Date(Date.now() - 2 * 3_600_000).toISOString())
        .order("scheduled_at").limit(1).maybeSingle();
      if (e) throw e;
      return data as { id: string; code: string; service_name: string; scheduled_at: string; status: string } | null;
    },
  });
  const visit = q.data;

  const stopGps = () => {
    if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current);
    watchId.current = null;
    setGoing(false);
  };
  useEffect(() => () => {
    if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current);
    watchId.current = null;
  }, []);

  if (!visit) return null;
  const at = new Date(visit.scheduled_at);
  const isToday = todaySP(at) === todaySP();

  const send = async (status: string, km: number | null, minutes: number | null) => {
    const { error: e } = await db.rpc("clinic_share_trip", { _booking: visit.id, _status: status, _km: km, _minutes: minutes });
    setError(e ? "Não conseguimos avisar a clínica agora." : "");
    return !e;
  };

  const start = () => {
    if (!navigator.geolocation) return setError("Seu aparelho não informa a localização.");
    setError("");
    setGoing(true);
    let last = 0;
    watchId.current = navigator.geolocation.watchPosition(
      (pos) => {
        if (Date.now() - last < SEND_MS) return;
        last = Date.now();
        void (async () => {
          const r = await routeByCar({ lat: pos.coords.latitude, lng: pos.coords.longitude }, { lat: clinic.latitude, lng: clinic.longitude });
          if (watchId.current === null) return; // parou enquanto a rota era calculada
          setEta({ km: r.km, minutes: r.minutes });
          await send("on_the_way", r.km, r.minutes);
        })();
      },
      (e) => {
        if (last && e.code !== e.PERMISSION_DENIED) return;
        stopGps();
        setError("Autorize a localização no navegador para avisar a clínica.");
      },
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 10_000 },
    );
  };
  const stop = () => { stopGps(); setEta(null); void send("stopped", null, null); };
  const arrive = async () => { stopGps(); if (await send("arrived", 0, 0)) setArrived(true); };

  return (
    <section aria-label="Seu atendimento" className="rounded-2xl bg-primary p-5 text-primary-foreground md:flex md:items-center md:justify-between md:gap-8 md:p-7">
      <div>
        <p className="text-xl font-black">{at.toLocaleString("pt-BR", { timeZone: TZ, weekday: "long", day: "2-digit", month: "long", hour: "2-digit", minute: "2-digit" })}</p>
        <p>{visit.service_name}. Código {visit.code}{visit.status === "reserved" && ". Reserva a confirmar com a equipe"}</p>
        {visit.status === "paid" && <ReceiptButton bookingId={visit.id} className="mt-3 h-11 gap-2 bg-background font-bold text-foreground hover:bg-background/90" />}
        {going && <p className="mt-2 font-semibold" role="status">{eta ? `Faltam ${formatKm(eta.km)}${eta.minutes !== null ? `, cerca de ${formatMinutes(eta.minutes)}` : ""}` : "Calculando o caminho"}</p>}
        {error && <p role="alert" className="mt-2 font-semibold">{error}</p>}
      </div>
      {isToday && (
        <div className="mt-4 space-y-2 md:mt-0 md:max-w-xs">
          {arrived ? (
            <p className="flex items-center gap-2 font-bold"><CheckCircle2 size={20} /> A recepção sabe que você chegou</p>
          ) : (
            <>
              <div className="flex flex-wrap gap-2">
                {going
                  ? <Button variant="outline" onClick={stop} className="gap-2 bg-background text-foreground">{!eta && <Loader2 size={16} className="animate-spin" />} Parar</Button>
                  : <Button variant="outline" onClick={start} className="gap-2 bg-background font-bold text-foreground"><CarFront size={18} /> Estou a caminho</Button>}
                <Button variant="outline" onClick={() => void arrive()} className="bg-background text-foreground">Cheguei</Button>
              </div>
              <p className="text-sm">A clínica vê só o tempo e a distância, nunca onde você está. Deixe esta página aberta.</p>
            </>
          )}
        </div>
      )}
    </section>
  );
}
