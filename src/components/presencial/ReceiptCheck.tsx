import { useEffect, useRef, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { CheckCircle2, QrCode, Search, XCircle } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { todaySP } from "@/lib/clinic-report";

interface Found { id: string; patient_name: string; service_name: string; scheduled_at: string; status: string; attendance: string | null; paid: boolean }

/** Aceita o código digitado ou o link inteiro lido no QR. */
export const receiptCode = (text: string) => {
  const t = text.trim();
  const m = t.match(/[?&]conferir=([A-Za-z0-9]{6,12})/);
  return (m ? m[1] : t).toUpperCase().replace(/[^A-Z0-9]/g, "");
};

const Detector = (window as any).BarcodeDetector as (new (o: { formats: string[] }) => { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> }) | undefined;

/** Recepção: lê o QR do comprovante ou digita o código e marca a chegada. */
export function ReceiptCheck({ clinicId, busy, onArrived }: { clinicId: string; busy: boolean; onArrived: (id: string) => void }) {
  const [params, setParams] = useSearchParams();
  const fromQr = params.get("conferir");
  const [open, setOpen] = useState(Boolean(fromQr));
  const [code, setCode] = useState(() => receiptCode(fromQr ?? ""));
  const [camera, setCamera] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const video = useRef<HTMLVideoElement>(null);

  const check = useMutation({
    mutationFn: async (c: string) => {
      const { data, error } = await (supabase as any).rpc("clinic_check_receipt", { _clinic: clinicId, _code: c });
      if (error) throw error;
      return ((data ?? [])[0] ?? null) as Found | null;
    },
  });
  const { mutate } = check;
  useEffect(() => { if (fromQr) mutate(receiptCode(fromQr)); }, [fromQr, mutate]);

  useEffect(() => {
    if (!camera || !Detector) return;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setTimeout>;
    let off = false;
    const reader = new Detector({ formats: ["qr_code"] });
    const loop = async () => {
      if (off || !video.current) return;
      const hit = await reader.detect(video.current).catch(() => []);
      if (off) return;
      const found = hit.length ? receiptCode(hit[0].rawValue) : "";
      if (found) { setCamera(false); setCode(found); mutate(found); return; }
      timer = setTimeout(() => void loop(), 250);
    };
    navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } }).then(async (s) => {
      if (off || !video.current) { s.getTracks().forEach((t) => t.stop()); return; }
      stream = s;
      video.current.srcObject = s;
      await video.current.play();
      void loop();
    }).catch(() => { if (!off) { setCamera(false); setCameraError("Autorize a câmera ou digite o código."); } });
    return () => { off = true; clearTimeout(timer); stream?.getTracks().forEach((t) => t.stop()); };
  }, [camera, mutate]);

  const change = (v: boolean) => {
    setOpen(v);
    if (v) return;
    setCamera(false); setCameraError(""); setCode(""); check.reset();
    if (fromQr) setParams((p) => { p.delete("conferir"); return p; }, { replace: true });
  };

  const b = check.data;
  const when = b && new Date(b.scheduled_at);
  const today = when && todaySP(when) === todaySP();
  const valid = b && b.paid && ["paid", "done"].includes(b.status);
  return (
    <>
      <Button onClick={() => setOpen(true)} className="h-12 gap-2 px-6 text-base font-bold"><QrCode size={20} aria-hidden /> Conferir comprovante</Button>
      <Dialog open={open} onOpenChange={change}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Conferir comprovante</DialogTitle>
            <DialogDescription>{Detector ? "Leia o QR do comprovante ou digite o código." : "Digite o código, ou aponte a câmera do celular para o QR do comprovante: esta tela abre sozinha."}</DialogDescription>
          </DialogHeader>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); if (code) mutate(code); }}>
            {camera ? <video ref={video} muted playsInline className="aspect-square w-full rounded-xl bg-black object-cover" />
              : Detector && <Button type="button" variant="outline" className="h-12 w-full gap-2 font-bold" onClick={() => { check.reset(); setCameraError(""); setCamera(true); }}><QrCode size={18} aria-hidden /> Ler QR code</Button>}
            {cameraError && <p role="alert" className="text-sm text-destructive">{cameraError}</p>}
            <div className="space-y-1.5">
              <Label htmlFor="receipt-code">Código</Label>
              <div className="flex gap-2">
                <Input id="receipt-code" value={code} maxLength={12} autoComplete="off" autoCapitalize="characters" onChange={(e) => { setCode(receiptCode(e.target.value)); check.reset(); }} className="h-12 text-lg font-bold tracking-widest" />
                <Button type="submit" disabled={!code || check.isPending} className="h-12 gap-2"><Search size={18} aria-hidden /> Conferir</Button>
              </div>
            </div>
          </form>
          <div aria-live="polite">
            {check.isError && <p className="text-destructive">Não foi possível conferir agora. Tente de novo.</p>}
            {check.isSuccess && !b && <p className="flex items-center gap-2 font-bold text-destructive"><XCircle size={20} aria-hidden /> Código não encontrado nesta clínica</p>}
            {b && when && (
              <div className="space-y-3 rounded-xl border border-border p-4">
                <p className={valid ? "flex items-center gap-2 text-lg font-black text-primary" : "flex items-center gap-2 text-lg font-black text-destructive"}>
                  {valid ? <CheckCircle2 size={22} aria-hidden /> : <XCircle size={22} aria-hidden />}
                  {!valid ? "Comprovante não válido: não há pagamento confirmado" : b.status === "done" ? "Pago. Atendimento já realizado" : "Comprovante válido"}
                </p>
                <div>
                  <p className="font-bold text-foreground">{b.patient_name}</p>
                  <p className="text-muted-foreground">{b.service_name}</p>
                  <p className="text-muted-foreground">{when.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" })}</p>
                </div>
                {valid && !today && <p className="font-semibold text-destructive">Atenção: este horário não é de hoje.</p>}
                {b.status === "paid" && today && (b.attendance === "arrived" ? <p className="font-semibold text-primary">Chegada já marcada.</p>
                  : b.attendance !== "done" && <Button disabled={busy} className="h-12 w-full font-bold" onClick={() => { onArrived(b.id); change(false); }}>Paciente chegou</Button>)}
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
