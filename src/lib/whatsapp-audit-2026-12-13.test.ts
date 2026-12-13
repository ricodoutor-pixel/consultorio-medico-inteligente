import { describe, expect, it, beforeAll } from "vitest";
import {
  quickResponse,
  isOptOutReply,
  isAutoReplyOrCommercialBot,
  isBusinessOrNonDoctorSender,
  isOwnAutomatedText,
  OPT_OUT_CONFIRMATION,
} from "../../supabase/functions/_shared/brisa-response-policy.mjs";
import {
  doctorWelcome,
  T,
  FORBIDDEN_PHRASES,
  CONSULT_CHAT_PRICE_LABEL,
  CONSULT_VIDEO_PRICE_LABEL,
} from "../../supabase/functions/_shared/brisa-templates.mjs";
import { isCompanyOrNonDoctorContact } from "../../supabase/functions/_shared/whatsapp-outreach-guard.mjs";
import { PUBLIC_PROFESSIONALS_DATA } from "../../supabase/functions/_shared/vitrine-doctors-data";
import { FALLBACK_SERVICES } from "../../supabase/functions/_shared/payment-catalog";
import {
  professionalOutreachEligibility,
  dailyQuota,
  registerQuotaSend,
  randomOutreachGapMs,
  withOptOutFooter,
  loadEligibleProfessionals,
  DAILY_OUTREACH_LIMIT,
} from "../../scripts/lib/outreach-policy.mjs";

// Auditoria do WhatsApp pedida pelo dono em 13/12/2026.
const doctors = PUBLIC_PROFESSIONALS_DATA.map((d) => ({ id: d.id, name: d.name }));
const ask = (question: string, senderName = "Contato") =>
  quickResponse({ question, senderName, role: "patient", doctors });

describe("Robô de resposta (auditoria 13/12/2026)", () => {
  it('"sair" e variações: bloqueio + uma resposta fixa', () => {
    for (const t of ["sair", "SAIR", "Sair.", "pare", "PARAR", "não quero", "Nao quero", "remover", "descadastrar", "quero sair", "pare de me enviar mensagens"]) {
      expect(isOptOutReply(t), t).toBe(true);
    }
    const r = ask("sair");
    expect(r?.optOut).toBe(true);
    expect(r?.answer).toBe("Pronto, você não receberá mais mensagens da Planta y Raiz.");
    expect(OPT_OUT_CONFIRMATION).toBe(r?.answer);
  });

  it("frases comuns de paciente não viram pedido de saída", () => {
    for (const t of ["Não quero esperar, quero consulta hoje", "não consigo parar de tossir", "quero remover uma verruga", "como faço para sair da sala?", "quero parar de fumar"]) {
      expect(isOptOutReply(t), t).toBe(false);
    }
  });

  it('"Hello, do you speak English?": resposta em inglês, consultas em português, médicos e Orientação Técnica', () => {
    const r = ask("Hello, do you speak English?");
    expect(r?.model).toBe("language-en");
    expect(r?.answer).toMatch(/^Hello! I am Nurse Brisa/);
    expect(r?.answer).toContain("held in Portuguese");
    expect(r?.answer).toContain("/profissionais");
    expect(r?.answer).toContain("/pagar/orientacao-tecnica");
  });

  it("espanhol: resposta em espanhol com o link do médico pedido", () => {
    const r = ask("Hola, quisiera una cita con el doctor Milton, ¿cuánto cuesta?");
    expect(r?.model).toBe("language-es");
    expect(r?.answer).toContain("en portugués");
    expect(r?.answer).toContain("/profissionais/med-milton-urban");
  });

  it('"Quero consulta com o Dr. Milton": link do perfil e valores oficiais, sem inventar horário', () => {
    const r = ask("Quero consulta com o Dr. Milton");
    expect(r?.model).toBe("doctor-request");
    expect(r?.answer).toContain("Dr. Milton Dimas Tadeu Urban");
    expect(r?.answer).toContain("/profissionais/med-milton-urban");
    expect(r?.answer).toContain("chat R$ 100");
    expect(r?.answer).toContain("vídeo R$ 150");
    expect(r?.answer).not.toMatch(/dispon[ií]vel (hoje|agora|amanh)/i);
  });

  it("nome repetido na vitrine (dois Dr. Alexandre): pergunta qual, com os dois links", () => {
    const r = ask("Quero consulta com o Dr. Alexandre");
    expect(r?.model).toBe("doctor-request-choice");
    expect((r?.answer.match(/\/profissionais\//g) || []).length).toBe(2);
  });

  it("valores da mensagem são os da tabela oficial", () => {
    expect(CONSULT_CHAT_PRICE_LABEL).toBe(`R$ ${FALLBACK_SERVICES.consulta_chat.amount_brl}`);
    expect(CONSULT_VIDEO_PRICE_LABEL).toBe(`R$ ${FALLBACK_SERVICES.consulta_video.amount_brl}`);
  });

  it("caso Laith: contato sem nome salvo escrevendo para a Brisa não é robô de empresa", () => {
    const t1 = "Olá Enfermeira Brisa, meu nome é ___, gostaria de informações sobre atendimento com Dr. Milton Dimas Tadeu Urban";
    const t2 = "Desculpe, esqueci de colocar meu nome! Meu nome é Laith Awad . Sou turista dos EUA e gostaria de agendar uma teleconsulta. Vocês atendem em inglês?";
    expect(isBusinessOrNonDoctorSender("73980929130561")).toBe(false);
    expect(isAutoReplyOrCommercialBot(`${t1}\n${t2}`, { senderName: "73980929130561", senderJid: "73980929130561@lid" })).toBe(false);
    const r = quickResponse({ question: `${t1}\n${t2}`, senderName: "73980929130561", role: "patient", doctors });
    expect(r?.model).toBe("language-pt-en");
    expect(r?.answer).toContain("/profissionais/med-milton-urban");
    expect(r?.answer).toContain("Hello!");
  });

  it("resposta automática de clínica: silêncio total", () => {
    for (const t of [
      "Dra Karina agradece seu contato. Como posso ajudar? 😊",
      "Para agendamentos envie seu nome completo e data de nascimento",
      "Olá! Seja muito bem-vindo à Clínica Vida",
      "Este canal é exclusivo para agendamentos",
      "Esta empresa usa um serviço seguro da Meta para gerenciar esta conversa.",
    ]) {
      expect(isAutoReplyOrCommercialBot(t, {}), t).toBe(true);
      expect(ask(t)?.answer || "", t).toBe("");
    }
  });

  it('"Cadastro Removido": não recebe nada (nem resposta nem disparo)', () => {
    expect(isCompanyOrNonDoctorContact({ name: "Cadastro Removido" }).blocked).toBe(true);
    expect(isCompanyOrNonDoctorContact({ name: "Dr(a). Cadastro Removido" }).blocked).toBe(true);
    const r = quickResponse({ question: "Oi", senderName: "Cadastro Removido", role: "patient", doctors });
    expect(r?.answer || "").toBe("");
    expect(professionalOutreachEligibility({ crm: "1", full_name: "Cadastro Removido" }).eligible).toBe(false);
  });

  it("o convite do próprio robô nunca vale como 'humano assumiu a conversa'", () => {
    expect(isOwnAutomatedText("Atenciosamente,\n*Equipe Técnica e Médica — Planta y Raíz*\n\n_(Para não receber novos avisos, responda SAIR)_")).toBe(true);
    expect(isOwnAutomatedText("Oi, aqui é o Dr. Edilson, tudo bem?")).toBe(false);
  });
});

describe("Disparos (regras de 13/12/2026)", () => {
  it("só profissional cadastrado com registro; nunca removido, recusado, suspenso ou bloqueado", () => {
    const ok = { crm: "12345", approval_status: "pending", phone: "5511999990000", email: "a@b.com" };
    expect(professionalOutreachEligibility(ok).eligible).toBe(true);
    expect(professionalOutreachEligibility({ ...ok, crm: "", council_number: "" }).reason).toBe("sem_registro_no_conselho");
    expect(professionalOutreachEligibility({ ...ok, approval_status: "rejected" }).reason).toBe("cadastro_recusado");
    expect(professionalOutreachEligibility({ ...ok, suspended_at: "2026-12-01" }).reason).toBe("suspenso");
    expect(professionalOutreachEligibility({ ...ok, email: "erased@erased.invalid" }).reason).toBe("conta_removida");
    expect(professionalOutreachEligibility({ ...ok, account_removed: true }).reason).toBe("conta_removida");
    const blocked = { phones: new Set(["99990000"]), emails: new Set<string>() };
    expect(professionalOutreachEligibility(ok, blocked).reason).toBe("lista_de_bloqueio");
  });

  it("no máximo 20 por dia, zerando na virada do dia em Brasília; intervalo aleatório de 20 a 45 min", () => {
    const state: Record<string, unknown> = {};
    const day1 = new Date("2026-12-14T13:00:00Z");
    for (let i = 0; i < DAILY_OUTREACH_LIMIT; i++) registerQuotaSend(state, day1);
    expect(dailyQuota(state, day1).remaining).toBe(0);
    expect(dailyQuota(state, new Date("2026-12-15T13:00:00Z")).remaining).toBe(20);
    expect(randomOutreachGapMs(() => 0)).toBe(20 * 60 * 1000);
    expect(randomOutreachGapMs(() => 1)).toBe(45 * 60 * 1000);
  });

  it("sem banco oficial, a lista de elegíveis não existe e nada sai", async () => {
    expect(await loadEligibleProfessionals({ env: {} })).toBeNull();
    // nunca o banco legado ou o Lovable Cloud
    expect(await loadEligibleProfessionals({ env: { OUTREACH_SUPABASE_URL: "https://tkxxoghzhvhjzdoomgss.supabase.co", OUTREACH_SUPABASE_SERVICE_KEY: "x" } })).toBeNull();
  });

  it("boas-vindas a médico: até 6 linhas, link do cadastro, SAIR, assinatura da Brisa, sem frases proibidas e sem o nome do Dr. Edilson", () => {
    const msg = withOptOutFooter(doctorWelcome("Ana"));
    expect(msg.split("\n").length).toBeLessThanOrEqual(6);
    expect(msg).toContain("/cadastro-profissional");
    expect(msg).toContain("Se não quiser receber, responda SAIR.");
    expect(msg).toContain("Enfª Brisa, assistente virtual · Planta y Raiz");
    expect(msg).not.toMatch(/Edilson|não temos médicos contratados|não prestamos serviços clínicos/i);
    for (const re of FORBIDDEN_PHRASES) expect(msg, String(re)).not.toMatch(re);
    expect(T.identity).not.toMatch(/Bezerra Med|WeCann/i);
    expect(T.identity).toContain("CNPJ 30.740.319/0001-14");
  });
});

describe("Frases proibidas novas", () => {
  beforeAll(() => undefined);
  it("bloqueia as frases retiradas dos modelos", () => {
    for (const t of [
      "a Melhor e Mais Completa Clínica Digital do Planeta",
      "Com Apenas R$30",
      "Assistência Jurídica de Ponta a Ponta",
      "temos paciente esperando",
      "Bezerra Med Soluções Integradas Ltda",
      "Wecann Planta y Raiz ltda",
      "não temos médicos contratados",
    ]) {
      expect(FORBIDDEN_PHRASES.some((re: RegExp) => re.test(t)), t).toBe(true);
    }
  });
});
