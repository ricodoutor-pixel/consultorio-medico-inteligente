import { checkUrl, drawReceipt, receiptData, receiptFileName } from "../../supabase/functions/_shared/clinic-receipt";

const logoData = async (): Promise<string | null> => {
  try {
    const blob = await (await fetch("/comprovante-logo.png")).blob();
    return await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => ok(null); r.readAsDataURL(blob); });
  } catch {
    return null;
  }
};

/** Colunas que o comprovante usa; a leitura é restrita ao próprio paciente (RLS). */
export const RECEIPT_COLUMNS =
  "id, code, patient_name, patient_cpf, service_id, service_name, amount, scheduled_at, status, payment_id, payment_method, partner_clinics(name, slug, address, neighborhood, city, state, zip_code, services)";

/** Baixa o comprovante em PDF. As bibliotecas só carregam no toque. */
export async function downloadReceipt(booking: any): Promise<void> {
  const [{ jsPDF }, QRCode, logo] = await Promise.all([import("jspdf"), import("qrcode"), logoData()]);
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  drawReceipt(doc, receiptData(booking), QRCode.create(checkUrl(booking.code), { errorCorrectionLevel: "M" }).modules, logo);
  doc.save(receiptFileName(booking.code));
}
