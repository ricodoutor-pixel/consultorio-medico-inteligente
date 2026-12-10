/** Relatório de desempenho da clínica. Só usa totais vindos do banco; nada é inventado nem passa por IA externa. */
import { formatBRL } from "@/lib/pricing";

export interface ClinicPerformance {
  agendados: number; pagos: number; sem_pagamento: number; realizados: number; faltas: number; cancelados: number;
  recebido: number; servicos: { nome: string; total: number }[];
}
export interface ReportPeriod { label: string; from: string; to: string }

const norm = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
/** Conta em UTC para o fuso do aparelho não mudar a data. */
export const addDays = (ymd: string, n: number) => {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const todaySP = (now = new Date()) => now.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
/** Segunda-feira da semana da data. */
export const mondayOf = (ymd: string) => addDays(ymd, -((new Date(`${ymd}T12:00:00Z`).getUTCDay() + 6) % 7));
const monthEnd = (ymd: string) => addDays(`${addDays(`${ymd.slice(0, 7)}-28`, 4).slice(0, 7)}-01`, -1);

const ABOUT = /relatori|desempenh|resum|fatur|receb|receit|quant|valor|falt|agend|exame|servic|consult|pacient|atend|movimento|procurad|como (foi|esta|estamos|vai)/;

/** Entende o pedido da recepção. null = não é sobre o desempenho da clínica. */
export function parseReportRequest(text: string, today = todaySP()): ReportPeriod | null {
  const q = norm(text);
  const month = `${today.slice(0, 7)}-01`;
  if (/\bontem\b/.test(q)) return { label: "ontem", from: addDays(today, -1), to: addDays(today, -1) };
  if (/\bamanha\b/.test(q)) return { label: "amanhã", from: addDays(today, 1), to: addDays(today, 1) };
  if (/\bhoje\b/.test(q)) return { label: "hoje", from: today, to: today };
  const days = q.match(/ultimos (\d{1,3}) dias/);
  if (days && Number(days[1]) > 0) return { label: `últimos ${days[1]} dias`, from: addDays(today, 1 - Number(days[1])), to: today };
  const week = mondayOf(today);
  if (/semana (passada|anterior)|ultima semana/.test(q)) return { label: "semana passada", from: addDays(week, -7), to: addDays(week, -1) };
  if (/proxima semana|semana que vem/.test(q)) return { label: "próxima semana", from: addDays(week, 7), to: addDays(week, 13) };
  if (/\bsemana/.test(q)) return { label: "esta semana", from: week, to: addDays(week, 6) };
  if (/mes (passado|anterior)|ultimo mes/.test(q)) {
    const end = addDays(month, -1);
    return { label: "mês passado", from: `${end.slice(0, 7)}-01`, to: end };
  }
  if (/proximo mes|mes que vem/.test(q)) {
    const start = addDays(monthEnd(today), 1);
    return { label: "próximo mês", from: start, to: monthEnd(start) };
  }
  if (/\bano\b/.test(q)) return { label: "este ano", from: `${today.slice(0, 4)}-01-01`, to: `${today.slice(0, 4)}-12-31` };
  if (/\bmes\b|mensal/.test(q) || ABOUT.test(q)) return { label: "este mês", from: month, to: monthEnd(today) };
  return null;
}

const br = (ymd: string) => ymd.split("-").reverse().join("/");

export function buildClinicReport(clinic: string, p: ReportPeriod, r: ClinicPerformance): string {
  const span = p.from === p.to ? br(p.from) : `${br(p.from)} a ${br(p.to)}`;
  const lines = [`${clinic}`, `Desempenho de ${p.label} (${span})`, ""];
  if (!r.agendados && !r.cancelados && !Number(r.recebido)) return [...lines, "Nenhum agendamento neste período."].join("\n");
  lines.push(
    `Agendados: ${r.agendados}`,
    `Pagos: ${r.pagos}`,
    `Sem pagamento online: ${r.sem_pagamento}`,
    `Realizados: ${r.realizados}`,
    `Faltas: ${r.faltas}`,
    `Cancelados ou devolvidos: ${r.cancelados}`,
    `Recebido por Pix no período: ${formatBRL(Number(r.recebido))}`,
  );
  if (r.servicos.length) lines.push("", "Mais procurados:", ...r.servicos.slice(0, 5).map((s) => `${s.nome}: ${s.total}`));
  lines.push("", "Valor bruto, antes da taxa e da divisão do contrato.");
  return lines.join("\n");
}

export function buildAgendaText(p: ReportPeriod, rows: { scheduled_at: string; patient_name: string; service_name: string; status: string }[]): string {
  if (!rows.length) return `Nenhum atendimento marcado: ${p.label}.`;
  const when = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
  return [`Agenda: ${p.label}`, ...rows.map((b) => `${when(b.scheduled_at)} ${b.patient_name}, ${b.service_name}${b.status === "pending_payment" ? " (aguardando Pix)" : b.status === "reserved" ? " (não pago)" : ""}`)].join("\n");
}

export const REPORT_HELP =
  "Aqui eu mostro a agenda e os relatórios da clínica. Peça, por exemplo: \"agenda de amanhã\", \"como foi a semana passada\" ou \"quanto recebemos este mês\". Para outros assuntos, fale com a equipe pelo WhatsApp.";
