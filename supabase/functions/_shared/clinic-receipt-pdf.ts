// Gera o PDF do comprovante no servidor. Carregado só depois do pagamento aprovado (import dinâmico).
// @ts-ignore módulo do Deno
import { jsPDF } from "npm:jspdf@4.2.1";
// @ts-ignore módulo do Deno
import QRCode from "npm:qrcode@1.5.4";
import { checkUrl, drawReceipt, type ReceiptData } from "./clinic-receipt.ts";

async function logo(): Promise<string | null> {
  try {
    const r = await fetch("https://www.plantayraiz.com.br/comprovante-logo.png", { signal: AbortSignal.timeout(6000) });
    if (!r.ok || !r.headers.get("content-type")?.includes("png")) return null;
    let bin = "";
    for (const b of new Uint8Array(await r.arrayBuffer())) bin += String.fromCharCode(b);
    return `data:image/png;base64,${btoa(bin)}`;
  } catch {
    return null;
  }
}

/** PDF em base64, sem o prefixo "data:". */
export async function receiptPdfBase64(d: ReceiptData): Promise<string> {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  drawReceipt(doc, d, QRCode.create(checkUrl(d.code), { errorCorrectionLevel: "M" }).modules, await logo());
  return doc.output("datauristring").split(",").pop()!;
}
