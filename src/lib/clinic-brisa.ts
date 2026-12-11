/** Enfª Brisa na página da clínica: botões que aparecem abaixo da resposta e resposta de reserva. */
import type { BrisaLink } from "@/lib/brisa-links";
import type { ClinicService, PartnerClinic } from "@/data/partner-clinics";

const plain = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const SERVICE_WORDS: Record<string, RegExp> = {
  consulta: /\b(consulta\w*|medic\w*|cannabis|canabidiol|cbd|receita\w*|prescri\w*)\b/,
  ecg: /\b(eletrocardiograma|ecg)\b/,
  ergometrico: /\b(ergometric\w*|esteira|teste de esforco)\b/,
  holter: /\bholter\b/,
  mapa: /\bmapa\b|\bpressao\b/,
  ergoespirometria: /\bergoespirometria\b/,
  "eco-transtoracico": /\b(ecocardiograma|eco)\b/,
};

function serviceRule(s: ClinicService): RegExp {
  if (SERVICE_WORDS[s.id]) return SERVICE_WORDS[s.id];
  const words = plain(s.name).replace(/[()]/g, " ").split(/\s+/).filter((w) => w.length >= 5);
  return new RegExp(`\\b(${words.map((w) => w.replace(/[^a-z0-9]/g, "")).filter(Boolean).join("|") || "-"})\\b`);
}

const shortName = (name: string) => name.replace(/\s*\(.*\)\s*/, " ").replace(/ presencial com médico prescritor/i, "").trim();

/** Até 3 atalhos, a partir do que a pessoa disse e do que a Brisa respondeu. */
export function clinicLinksFor(question: string, answer: string, clinic: PartnerClinic): BrisaLink[] {
  const q = plain(question);
  const both = `${q} ${plain(answer)}`;
  const base = `/presencial/${clinic.slug}`;
  const out: BrisaLink[] = [];
  const bookable = clinic.services.filter((s) => s.kind);
  // O que a pessoa pediu vem antes do que a Brisa citou.
  for (const text of [q, both]) {
    for (const s of bookable) {
      if (out.length < 2 && (text === q || s.id !== "consulta" ? serviceRule(s) : /consulta/).test(text) && !out.some((l) => l.to.includes(`servico=${s.id}`))) {
        out.push({ to: `${base}?servico=${s.id}#agendar`, label: s.kind === "consulta" && s.prebook && !clinic.doctor_crm ? "Reservar a consulta" : `Agendar ${shortName(s.name)}` });
      }
    }
  }
  if (/\b(chegar|chego|endereco|onde fica|localiza\w*|rota|estacao|trem|onibus|metro|carro|estacionamento)\b/.test(both)) out.push({ to: `${base}#chegar`, label: "Ver o caminho até a clínica" });
  if (/\b(parceri\w*|dono|dona|minha clinica|cadastrar (a |minha )?clinica|repasse)\b/.test(q)) out.push({ to: "/presencial?cadastro=clinica", label: "Cadastrar minha clínica" });
  if (!out.length && /\b(agend\w*|marcar|horario)\b/.test(both)) out.push({ to: `${base}#agendar`, label: "Ver horários e agendar" });
  return out.slice(0, 3);
}

/** Resposta sem a IA (rede fora do ar): preço do serviço citado ou convite para perguntar. */
export function clinicFallback(question: string, clinic: PartnerClinic): string {
  const q = plain(question);
  if (/dor no peito|falta de ar|desmai|convuls|emergencia|infarto|avc/.test(q)) {
    return "Isso pode ser uma emergência. Ligue agora para o SAMU, no 192, ou vá ao pronto-socorro mais próximo.";
  }
  const s = clinic.services.find((x) => serviceRule(x).test(q));
  if (s) {
    const price = typeof s.price === "number" ? `custa ${s.price} reais` : "tem valor combinado pela nossa equipe";
    return `${shortName(s.name)} ${price}. ${s.hint ? `${s.hint}. ` : ""}O botão para agendar já está na tela, logo abaixo. Posso ajudar em mais alguma coisa?`;
  }
  if (/\b(chegar|endereco|onde fica|rota)\b/.test(q)) return `A clínica fica na ${clinic.address}, em ${clinic.city}. ${clinic.landmark ?? ""}. O botão com o caminho já está na tela.`;
  return `Posso ajudar com os exames, os valores, a consulta e o caminho até a ${shortName(clinic.name.split("—")[0])}. O que o senhor ou a senhora precisa?`;
}
