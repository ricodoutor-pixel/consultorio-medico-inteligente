// Comprovante do agendamento presencial: mesmo desenho no servidor (WhatsApp e e-mail) e no painel do paciente.
// Sem imports: quem chama entrega o jsPDF e a matriz do QR code.

const SITE = "https://www.plantayraiz.com.br";

export interface ReceiptData {
  code: string;
  clinic: string;
  address: string;
  patient: string;
  cpf: string | null;
  service: string;
  scheduledAt: string;
  amount: number;
  method: string | null;
  paymentId: string | null;
  prep: string[];
}

/** Linha de clinic_bookings com a clínica junto -> dados do comprovante. */
export function receiptData(b: any): ReceiptData {
  const c = b.partner_clinics ?? {};
  const service = (Array.isArray(c.services) ? c.services : []).find((s: any) => s?.id === b.service_id);
  return {
    code: b.code, clinic: c.name ?? "", address: clinicAddress(c), patient: b.patient_name, cpf: b.patient_cpf ?? null,
    service: b.service_name, scheduledAt: b.scheduled_at, amount: Number(b.amount), method: b.payment_method ?? null,
    paymentId: b.payment_id ?? null, prep: Array.isArray(service?.prep) ? service.prep : [],
  };
}

export const clinicAddress = (c: any) =>
  [c.address, c.neighborhood].filter(Boolean).join(", ") + `, ${c.city}/${c.state}` + (c.zip_code ? `, CEP ${c.zip_code}` : "");
export const routeLink = (address: string) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(address)}`;
/** O QR abre o painel da clínica já com o código: só a equipe da clínica, com login, vê os dados. */
export const checkUrl = (code: string) => `${SITE}/clinica/painel?conferir=${encodeURIComponent(code)}`;
export const maskCpf = (cpf: string | null) => {
  const d = String(cpf ?? "").replace(/\D/g, "");
  return d.length === 11 ? `***.***.***-${d.slice(9)}` : "não informado";
};
export const receiptFileName = (code: string) => `comprovante-${code}.pdf`;
export const paymentMethodLabel = (type: string | null | undefined, id?: string | null) =>
  id === "pix" ? "Pix" : type === "credit_card" ? "Cartão de crédito" : type === "debit_card" ? "Cartão de débito" : "Mercado Pago";

const when = (iso: string) => new Date(iso).toLocaleString("pt-BR", {
  timeZone: "America/Sao_Paulo", weekday: "long", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
});

/** qr: matriz de módulos (biblioteca qrcode). logo: PNG em data URL, 438 x 160; sem ela, sai só o nome. */
export function drawReceipt(doc: any, d: ReceiptData, qr: { size: number; get: (row: number, col: number) => unknown }, logo: string | null): void {
  const L = 20, R = 190, GREEN = [10, 122, 79];
  const text = (s: string | string[], x: number, y: number, size = 11, bold = false, color = [25, 25, 25], opt?: any) => {
    doc.setFont("helvetica", bold ? "bold" : "normal");
    doc.setFontSize(size);
    doc.setTextColor(color[0], color[1], color[2]);
    doc.text(s, x, y, opt);
  };
  if (logo) doc.addImage(logo, "PNG", L, 12, 49.3, 18);
  text("Planta y Raiz", logo ? 75 : L, 20, 16, true);
  text("Clínica parceira 1Cor".replace("1Cor", d.clinic.split(/[(—-]/)[0].trim() || d.clinic), logo ? 75 : L, 27, 11, false, [90, 90, 90]);
  text("Pagamento aprovado", R, 20, 11, true, GREEN, { align: "right" });
  doc.setDrawColor(GREEN[0], GREEN[1], GREEN[2]);
  doc.setLineWidth(0.8);
  doc.line(L, 34, R, 34);

  text("Comprovante de agendamento", L, 46, 18, true);
  text("Código", L, 56, 10, false, [90, 90, 90]);
  text(d.code, L, 66, 24, true, GREEN);

  const side = 42, cell = side / qr.size;
  doc.setFillColor(0, 0, 0);
  for (let r = 0; r < qr.size; r++) {
    for (let c = 0; c < qr.size; c++) if (qr.get(r, c)) doc.rect(R - side + c * cell, 40 + r * cell, cell + 0.02, cell + 0.02, "F");
  }
  text("Conferência da clínica", R - side / 2, 86, 8, false, [90, 90, 90], { align: "center" });

  let y = 80;
  const rows: [string, string][] = [
    ["Paciente", d.patient], ["CPF", maskCpf(d.cpf)], ["Serviço", d.service], ["Data e hora", when(d.scheduledAt)],
    ["Clínica", d.clinic], ["Endereço", d.address],
    ["Valor pago", `R$ ${d.amount.toFixed(2).replace(".", ",")}`], ["Forma de pagamento", d.method ?? "Mercado Pago"],
    ["ID do pagamento no Mercado Pago", d.paymentId ?? "-"],
  ];
  for (const [label, value] of rows) {
    // As primeiras linhas dividem o espaço com o QR.
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    const lines: string[] = doc.splitTextToSize(String(value), y < 92 ? 115 : R - L);
    text(label, L, y, 9, false, [90, 90, 90]);
    text(lines, L, y + 5.5, 12, true);
    y += 8 + lines.length * 5.5;
  }
  doc.setFontSize(11);
  doc.setFont("helvetica", "bold");
  doc.setTextColor(GREEN[0], GREEN[1], GREEN[2]);
  doc.textWithLink("Abrir a rota no Google Maps", L, y, { url: routeLink(d.address) });
  y += 9;

  if (d.prep.length) {
    text("Como se preparar", L, y, 12, true);
    y += 6;
    for (const item of d.prep) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(10.5);
      const lines: string[] = doc.splitTextToSize(`•  ${item}`, R - L);
      if (y + lines.length * 5 > 268) { doc.addPage(); y = 24; }
      text(lines, L, y, 10.5);
      y += lines.length * 5 + 1;
    }
    y += 3;
  }
  if (y > 262) { doc.addPage(); y = 24; }
  doc.setFillColor(232, 246, 239);
  doc.roundedRect(L, y, R - L, 13, 2, 2, "F");
  text("Apresente este comprovante na recepção da clínica.", (L + R) / 2, y + 8.2, 12, true, GREEN, { align: "center" });
  text("Dúvidas: fale com a Planta y Raiz pelo WhatsApp (11) 99136-3154 ou em www.plantayraiz.com.br", (L + R) / 2, 287, 9, false, [90, 90, 90], { align: "center" });
}
