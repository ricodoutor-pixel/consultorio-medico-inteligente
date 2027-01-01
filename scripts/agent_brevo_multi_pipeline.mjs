/**
 * scripts/agent_brevo_multi_pipeline.mjs
 *
 * 🌿 Planta y Raiz — Agente de E-mail Institucional para Médicos (Brevo API v3)
 * Reativado por autorização expressa do Dr. Edilson em 26/11/2026.
 *
 * Regras estritas de segurança e governança:
 * - Regra do dono (13/12/2026): só profissional cadastrado com registro no conselho, até 20 e-mails/dia (Brasília)
 * - Janela estrita: Segunda a Sábado, 09h às 19h BRT (America/Sao_Paulo)
 * - Intervalo aleatório de 20 a 45 minutos entre e-mails; sem banco oficial, nenhum e-mail sai
 * - Trava PID exclusiva (rejeita instâncias sobrepostas)
 * - Bloqueio rigoroso de PJ/empresas/clínicas/não-médicos (isCompanyOrNonDoctorContact)
 * - Jamais prefixa "Dr(a)." sem CRM confirmado (saudação neutra para leads sem CRM)
 * - Verificação anti-bounce (sintaxe, DNS MX, blacklist local/Brevo) e bloqueio de frases proibidas
 * - Proteção automática contra bloqueio Brevo (554 / 401 / 403): pausa 60 min sem desperdiçar leads
 * - Rodapé obrigatório de descadastro/opt-out (LGPD)
 */

import dns from 'node:dns';
dns.setDefaultResultOrder('ipv4first');

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import {
  verifyEmailDeliverability,
  addEmailToBouncedBlacklist,
  logEmailSendInSupabase,
  syncLeadToOfficialSupabase,
} from './lib/email_validator.mjs';
import {
  getBrasiliaTimeParts,
  isBusinessHoursBRT,
  isCompanyOrNonDoctorContact,
  hasConfirmedCrm,
  formatDoctorAddressing,
  stripDoctorHonorific,
} from '../supabase/functions/_shared/whatsapp-outreach-guard.mjs';
import {
  FORBIDDEN_PHRASES,
  TECH_SUPERVISOR,
  DOCTOR_SIGNUP_LINK,
} from '../supabase/functions/_shared/brisa-templates.mjs';
import {
  DAILY_OUTREACH_LIMIT,
  MIN_OUTREACH_GAP_MS,
  randomOutreachGapMs,
  loadEligibleProfessionals,
} from './lib/outreach-policy.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

// Carrega .env da raiz do projeto explicitamente (não depende do cwd)
dotenv.config({ path: path.join(ROOT_DIR, '.env') });

const getStateFile = () => process.env.BREVO_PIPELINE_STATE_FILE || path.join(__dirname, 'brevo_multi_pipeline_state.json');
const getLogFile = () => process.env.BREVO_PIPELINE_LOG_FILE || path.join(__dirname, 'brevo_multi_pipeline.log');
const getPidLockFile = () => process.env.BREVO_PIPELINE_PID_LOCK || path.join(__dirname, 'brevo_multi_pipeline.pid.lock');
const OPTOUT_BLACKLIST_FILE = path.join(__dirname, 'evolution_optout_blacklist.json');
const PAUSE_GLOBAL_FILE = path.join(__dirname, 'PAUSE_AUTOMATION.flag');

export function getBrevoEnv() {
  const fallbackKey = process.env.BREVO_API_KEY || process.env.BREVO_KEY || '';
  const sendKey = process.env.BREVO_SEND_API_KEY || fallbackKey;
  const crmKey = process.env.BREVO_CRM_API_KEY || fallbackKey;
  const smtpUser = process.env.SMTP_USER || 'contato@plantayraiz.com.br';
  const senderEmail = process.env.BREVO_SENDER_EMAIL || smtpUser;
  const replyToEmail = process.env.BREVO_REPLY_TO_EMAIL || smtpUser;
  const outreachHours = String(process.env.BREVO_OUTREACH_HOURS || '').trim();
  return {
    baseUrl: (process.env.BREVO_API_BASE_URL || 'https://api.brevo.com/v3').replace(/\/+$/, ''),
    crmBaseUrl: (process.env.BREVO_CRM_API_BASE_URL || process.env.BREVO_API_BASE_URL || 'https://api.brevo.com/v3').replace(/\/+$/, ''),
    key: sendKey,
    sendKey,
    crmKey,
    smtpUser,
    senderEmail,
    replyToEmail,
    listId: Number(process.env.BREVO_LIST_MEDICOS || 6),
    prioritizeCrmList: process.env.BREVO_PRIORITIZE_CRM_LIST === 'true',
    universalInviteMode: process.env.BREVO_UNIVERSAL_INVITE_MODE === 'true',
    outreachHours,
  };
}

/**
 * Padrão estrito: Seg–Sáb 09h–19h BRT.
 * Só libera 24x7 quando o proprietário configura explicitamente BREVO_OUTREACH_HOURS=24x7 no .env.
 */
export function isEmailScheduleAllowed(now = new Date()) {
  const spec = String(process.env.BREVO_OUTREACH_HOURS || '').trim();
  if (/^(24x7|24\/7|all|always|0?0\s*[-:]\s*24)$/i.test(spec)) {
    return true;
  }
  return isBusinessHoursBRT(now);
}

const CADENCE_STEP_MS = 48 * 60 * 60 * 1000; // 48 horas entre etapas da régua
// Regra do dono (13/12/2026) para qualquer disparo: no máximo 20 por dia, intervalo aleatório (20 a 45 min),
// só para profissional cadastrado com registro no conselho (banco oficial) e sempre com SAIR.
export const DAILY_BREVO_LIMIT = Math.min(
  DAILY_OUTREACH_LIMIT,
  Math.max(1, Number(process.env.BREVO_DAILY_LIMIT || DAILY_OUTREACH_LIMIT)),
);
export const CADENCE_MS = MIN_OUTREACH_GAP_MS;

/**
 * Modo prospecção CRM Brevo (autorizado pelo dono em 23/12/2026 via ecosystem.config.cjs):
 * envia até 300 e-mails/dia (cota Brevo), 24h, 1 e-mail/min para a Lista #6 (Prospeccao-Medicos-Prescritores),
 * mantendo filtro PJ/não-médico, sem "Dr(a)." sem CRM, anti-bounce MX e rodapé SAIR/LGPD.
 */
export function isCrmProspectingEnabled() {
  return process.env.BREVO_ALLOW_CRM_PROSPECTING === 'true';
}

export function getDailyBrevoLimit() {
  if (isCrmProspectingEnabled()) {
    return Math.min(300, Math.max(1, Number(process.env.BREVO_DAILY_LIMIT || 300)));
  }
  return DAILY_BREVO_LIMIT;
}

export function getNextSendDelayMs() {
  if (isCrmProspectingEnabled()) {
    return Math.max(60_000, Number(process.env.BREVO_CADENCE_MS || 60_000));
  }
  return randomOutreachGapMs();
}
const ELIGIBILITY_REFRESH_MS = 60 * 60 * 1000;
let eligibleEmailCache = { at: 0, emails: null };

/** E-mails de profissionais cadastrados e elegíveis (banco oficial); null = banco indisponível, nada sai. */
export async function getEligibleProfessionalEmails(now = Date.now()) {
  if (eligibleEmailCache.emails && now - eligibleEmailCache.at < ELIGIBILITY_REFRESH_MS) return eligibleEmailCache.emails;
  const list = await loadEligibleProfessionals();
  eligibleEmailCache = {
    at: now,
    emails: Array.isArray(list) ? new Set(list.map((c) => String(c.email || '').toLowerCase().trim()).filter(Boolean)) : null,
  };
  return eligibleEmailCache.emails;
}
const BREVO_BLOCKED_BACKOFF_MS = 60 * 60 * 1000; // 60 min se Brevo responder 554 / 401 / 403

function getBrasiliaDateKey(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
}

function log(msg) {
  const ts = new Date().toISOString();
  const line = `[${ts}] [BREVO-300/DIA] ${msg}`;
  console.log(line);
  try {
    fs.appendFileSync(getLogFile(), line + '\n', 'utf8');
  } catch (_) {}
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

function acquirePidLock() {
  const lockFile = getPidLockFile();
  try {
    const fd = fs.openSync(lockFile, 'wx');
    fs.writeFileSync(fd, String(process.pid));
    fs.closeSync(fd);
    return true;
  } catch (err) {
    if (err?.code !== 'EEXIST') return false;
    try {
      const oldPid = Number(fs.readFileSync(lockFile, 'utf8').trim());
      if (oldPid && oldPid !== process.pid) {
        try {
          process.kill(oldPid, 0);
          log(`🛑 [PID-LOCK] Outra instância já ativa (PID ${oldPid}). Encerrando duplicata.`);
          return false;
        } catch (_) {
          fs.unlinkSync(lockFile);
          const fd = fs.openSync(lockFile, 'wx');
          fs.writeFileSync(fd, String(process.pid));
          fs.closeSync(fd);
          return true;
        }
      }
      fs.unlinkSync(lockFile);
      const fd = fs.openSync(lockFile, 'wx');
      fs.writeFileSync(fd, String(process.pid));
      fs.closeSync(fd);
      return true;
    } catch (_) {}
    return false;
  }
}

function releasePidLock() {
  const lockFile = getPidLockFile();
  try {
    if (fs.existsSync(lockFile)) {
      const pidInFile = Number(fs.readFileSync(lockFile, 'utf8').trim());
      if (pidInFile === process.pid) {
        fs.unlinkSync(lockFile);
      }
    }
  } catch (_) {}
}

function loadOptOutSet() {
  try {
    if (fs.existsSync(OPTOUT_BLACKLIST_FILE)) {
      const raw = JSON.parse(fs.readFileSync(OPTOUT_BLACKLIST_FILE, 'utf8'));
      if (Array.isArray(raw)) {
        return new Set(raw.map(v => String(v || '').trim().toLowerCase()));
      }
    }
  } catch (_) {}
  return new Set();
}

function loadState() {
  const stateFile = getStateFile();
  const todayBrt = getBrasiliaDateKey();
  const defaultState = {
    startedAt: new Date().toISOString(),
    dailyBrevoCount: 0,
    dailyBrevoResetAt: todayBrt,
    brevoListOffset: 0,
    lastProviderBlockedAt: null,
    lastProviderBlockedReason: null,
    pipelineProgress: {}, // email -> { persona: 'medico', step: 1|2|3, lastSentAt: ts, completed: bool }
    metrics: {
      step1Sent: 0,
      step2Sent: 0,
      step3Sent: 0,
      totalUniqueSent: 0,
      skippedPjOrNonDoctor: 0,
      errors: 0,
    },
  };

  if (fs.existsSync(stateFile)) {
    try {
      const data = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
      if (data.dailyBrevoResetAt !== todayBrt) {
        data.dailyBrevoCount = 0;
        data.dailyBrevoResetAt = todayBrt;
      }
      return {
        ...defaultState,
        ...data,
        metrics: { ...defaultState.metrics, ...(data.metrics || {}) },
        pipelineProgress: data.pipelineProgress || {},
      };
    } catch (_) {}
  }
  return defaultState;
}

const state = loadState();

function refreshDailyQuotaIfNeeded(now = new Date()) {
  const todayBrt = getBrasiliaDateKey(now);
  if (state.dailyBrevoResetAt !== todayBrt) {
    state.dailyBrevoCount = 0;
    state.dailyBrevoResetAt = todayBrt;
    saveState();
  }
}

function saveState() {
  try {
    fs.writeFileSync(getStateFile(), JSON.stringify(state, null, 2), 'utf8');
  } catch (_) {}
}

function containsForbiddenCopy(text = '') {
  const str = String(text || '');
  for (const re of [...FORBIDDEN_PHRASES, /\bs[oó]ci[oa](?:\(a\)|s)?\b/i]) {
    if (re.test(str)) return String(re);
  }
  return null;
}

function escapeHtml(str = '') {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const LEGAL_FOOTER_HTML = `
  <tr>
    <td style="padding: 18px 30px; background-color: #0d1610; border-top: 1px solid #1f3a2b; font-size: 11.5px; color: #94a3b8; text-align: center; line-height: 1.5;">
      <p style="margin: 0 0 6px 0;"><strong>Planta y Raiz</strong> · CNPJ 30.740.319/0001-14</p>
      <p style="margin: 0 0 6px 0;">Supervisão técnica da Orientação Técnica: ${TECH_SUPERVISOR} · WhatsApp oficial: (11) 99136-3154</p>
      <p style="margin: 0;">Contato profissional obtido em diretórios públicos de saúde (LGPD). Se não desejar mais receber nossos e-mails, responda <strong>SAIR</strong> que removeremos seu endereço imediatamente.</p>
    </td>
  </tr>`;

/**
 * Monta assunto, HTML e texto plano da etapa (1, 2 ou 3) aplicando filtro PJ e
 * regra estrita de CRM confirmado (jamais prefixa "Dr(a)." sem CRM confirmado).
 */
export function buildDoctorEmailForStep(doc = {}, step = 1) {
  const crmConfirmed = Boolean(doc.crmConfirmed) || hasConfirmedCrm(
    doc.crm || '',
    doc.uf || doc.state || doc.crm_state || '',
    doc.council_type || doc.councilType || '',
  );
  const addressing = formatDoctorAddressing({
    name: doc.name || '',
    crm: doc.crm || '',
    crmState: doc.uf || doc.state || doc.crm_state || '',
    councilType: doc.council_type || doc.councilType || '',
    crmConfirmed,
    email: doc.email || '',
    specialty: doc.specialty || '',
    company: doc.company || '',
  });
  if (!addressing.allowed) {
    return { allowed: false, reason: addressing.reason };
  }

  const salutation = addressing.salutation || '';
  const greetingHtml = salutation ? `Olá, ${escapeHtml(salutation)},` : 'Olá,';
  const greetingText = salutation ? `Olá, ${salutation},` : 'Olá,';
  const subjectPrefix = salutation ? `${salutation}, ` : '';

  let subject = '';
  let htmlContent = '';
  let textContent = '';

  if (step === 1) {
    subject = `${subjectPrefix}conheça o Consultório Virtual Planta y Raiz (repasse de 93% via PIX)`;
    htmlContent = `<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="utf-8"><title>Consultório Virtual com 93% de Repasse | Planta y Raiz</title></head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #0b130e; margin: 0; padding: 24px 0; color: #e2e8f0; line-height: 1.6;">
  <table align="center" border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width: 620px; background-color: #121e16; border-radius: 14px; overflow: hidden; border: 1px solid #1f3a2b;">
    <tr>
      <td style="background: linear-gradient(135deg, #064e3b 0%, #121e16 100%); padding: 28px 30px; text-align: center; border-bottom: 1px solid #1f3a2b;">
        <span style="background-color: rgba(16,185,129,0.2); color: #6ee7b7; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 1.5px; padding: 4px 12px; border-radius: 20px;">Etapa 1 de 3 · Credenciamento Profissional</span>
        <h1 style="color: #10b981; margin: 12px 0 0 0; font-size: 24px; font-weight: 800;">Planta y Raiz</h1>
        <p style="color: #a7f3d0; margin: 4px 0 0 0; font-size: 13px;">Consultório Virtual · Telemedicina e Prescrição Digital CFM</p>
      </td>
    </tr>
    <tr>
      <td style="padding: 30px;">
        <p style="font-size: 16px; font-weight: 600; color: #ffffff; margin-top: 0;">${greetingHtml}</p>
        <p style="font-size: 14.5px; color: #cbd5e1;">Convidamos você a conhecer a plataforma <strong>Planta y Raiz</strong>: consultório virtual completo para médicos com CRM ativo, com <strong>cadastro gratuito</strong>, vídeo integrado, prontuário eletrônico e receita digital.</p>
        <p style="font-size: 14.5px; color: #cbd5e1;">Em todos os planos, o médico recebe <strong>93% de cada consulta via PIX</strong> (taxa fixa de 7% da plataforma).</p>
        <div style="background-color: #172a1e; border-left: 4px solid #10b981; padding: 16px; border-radius: 6px; margin: 20px 0;">
          <strong style="color: #34d399; font-size: 14px;">Prontuário CFM e Assinatura Digital ICP-Brasil / Gov.br</strong>
          <p style="margin: 6px 0 0 0; font-size: 13px; color: #94a3b8;">Publique seus próprios horários, receba pacientes após triagem educativa inicial da Enfª Brisa (assistente virtual) e emita receitas, atestados e pedidos de exames direto na plataforma.</p>
        </div>
        <div style="text-align: center; margin: 26px 0;">
          <a href="${DOCTOR_SIGNUP_LINK}?utm_source=brevo&utm_medium=email&utm_campaign=regua_medicos_step1" target="_blank" style="background: linear-gradient(135deg, #10b981 0%, #059669 100%); color: #042f2e; text-decoration: none; font-size: 15px; font-weight: 800; padding: 14px 30px; border-radius: 8px; display: inline-block; text-transform: uppercase;">Conhecer e Cadastrar Grátis →</a>
        </div>
        <p style="font-size: 13px; color: #94a3b8; text-align: center;">Veja também a vitrine e os planos em <a href="https://www.plantayraiz.com.br/precos?utm_source=brevo&utm_medium=email&utm_campaign=regua_medicos_step1" style="color: #34d399; text-decoration: underline;">www.plantayraiz.com.br/precos</a>.</p>
      </td>
    </tr>
    ${LEGAL_FOOTER_HTML}
  </table>
</body></html>`;
    textContent = `${greetingText}\n\nConvidamos você a conhecer a Planta y Raiz: consultório virtual com vídeo, prontuário eletrônico CFM e receita digital. Cadastro gratuito e repasse de 93% de cada consulta via PIX (taxa fixa de 7% da plataforma).\n\nSaiba mais e cadastre-se em: ${DOCTOR_SIGNUP_LINK}?utm_source=brevo&utm_medium=email&utm_campaign=regua_medicos_step1\n\nSe não quiser mais receber e-mails, responda SAIR.\n— Enfª Brisa, assistente virtual · Planta y Raiz`;
  } else if (step === 2) {
    subject = `${subjectPrefix}Biblioteca Científica e Copiloto Clínico na Planta y Raiz`;
    htmlContent = `<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="utf-8"><title>Biblioteca Científica e Copiloto Clínico | Planta y Raiz</title></head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #0b130e; margin: 0; padding: 24px 0; color: #e2e8f0; line-height: 1.6;">
  <table align="center" border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width: 620px; background-color: #121e16; border-radius: 14px; overflow: hidden; border: 1px solid #1f3a2b;">
    <tr>
      <td style="background: linear-gradient(135deg, #064e3b 0%, #121e16 100%); padding: 28px 30px; text-align: center; border-bottom: 1px solid #1f3a2b;">
        <span style="background-color: rgba(16,185,129,0.2); color: #6ee7b7; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 1.5px; padding: 4px 12px; border-radius: 20px;">Etapa 2 de 3 · Apoio Científico ao Médico</span>
        <h1 style="color: #10b981; margin: 12px 0 0 0; font-size: 24px; font-weight: 800;">Biblioteca Científica Planta y Raiz</h1>
        <p style="color: #a7f3d0; margin: 4px 0 0 0; font-size: 13px;">Busca em Literatura Indexada (PubMed/NCBI) e Escriba SOAP</p>
      </td>
    </tr>
    <tr>
      <td style="padding: 30px;">
        <p style="font-size: 16px; font-weight: 600; color: #ffffff; margin-top: 0;">${greetingHtml}</p>
        <p style="font-size: 14.5px; color: #cbd5e1;">Na <strong>Planta y Raiz</strong>, médicos credenciados têm acesso a ferramentas de apoio à decisão clínica (sem substituir a autonomia médica), incluindo busca estruturada em literatura clínica indexada (PubMed/NCBI) e rascunho de prontuário SOAP com consentimento do paciente:</p>
        <ul style="font-size: 14px; color: #e2e8f0; padding-left: 18px;">
          <li style="margin-bottom: 6px;">Dor crônica, fibromialgia e condições neurológicas</li>
          <li style="margin-bottom: 6px;">Ansiedade, distúrbios do sono e saúde mental integrativa</li>
          <li style="margin-bottom: 6px;">Acompanhamento clínico com prontuário estruturado e prescrição digital</li>
        </ul>
        <div style="text-align: center; margin: 26px 0;">
          <a href="https://www.plantayraiz.com.br/biblioteca?utm_source=brevo&utm_medium=email&utm_campaign=regua_medicos_step2" target="_blank" style="background: linear-gradient(135deg, #10b981 0%, #059669 100%); color: #042f2e; text-decoration: none; font-size: 15px; font-weight: 800; padding: 14px 30px; border-radius: 8px; display: inline-block; text-transform: uppercase;">Explorar a Biblioteca Científica →</a>
        </div>
      </td>
    </tr>
    ${LEGAL_FOOTER_HTML}
  </table>
</body></html>`;
    textContent = `${greetingText}\n\nConheça a Biblioteca Científica e o Consultório Virtual da Planta y Raiz: busca em literatura clínica indexada (PubMed/NCBI), prontuário SOAP e prescrição digital.\n\nAcesse: https://www.plantayraiz.com.br/biblioteca?utm_source=brevo&utm_medium=email&utm_campaign=regua_medicos_step2\n\nSe não quiser mais receber e-mails, responda SAIR.\n— Enfª Brisa, assistente virtual · Planta y Raiz`;
  } else {
    subject = `${subjectPrefix}planos opcionais para médicos na Planta y Raiz (a partir de R$ 99/mês)`;
    htmlContent = `<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="utf-8"><title>Planos para Médicos | Planta y Raiz</title></head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #0b130e; margin: 0; padding: 24px 0; color: #e2e8f0; line-height: 1.6;">
  <table align="center" border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width: 620px; background-color: #121e16; border-radius: 14px; overflow: hidden; border: 1px solid #1f3a2b;">
    <tr>
      <td style="background: linear-gradient(135deg, #78350f 0%, #121e16 100%); padding: 28px 30px; text-align: center; border-bottom: 1px solid #1f3a2b;">
        <span style="background-color: rgba(245,158,11,0.25); color: #fde68a; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 1.5px; padding: 4px 12px; border-radius: 20px;">Etapa 3 de 3 · Planos Opcionais</span>
        <h1 style="color: #fbbf24; margin: 12px 0 0 0; font-size: 24px; font-weight: 800;">Planos Médicos Planta y Raiz</h1>
        <p style="color: #fde68a; margin: 4px 0 0 0; font-size: 13px;">Cadastro Gratuito ou Planos com Prioridade na Fila e Ferramentas de IA</p>
      </td>
    </tr>
    <tr>
      <td style="padding: 30px;">
        <p style="font-size: 16px; font-weight: 600; color: #ffffff; margin-top: 0;">${greetingHtml}</p>
        <p style="font-size: 14.5px; color: #cbd5e1;">Você pode atuar no <strong>Plano Gratuito</strong> ou escolher um plano opcional a partir de <strong>R$ 99/mês (Premium)</strong> para ter prioridade na fila de consultas e limites ampliados no Copiloto Clínico e no Escriba:</p>
        <div style="background-color: #172a1e; border: 1px solid #f59e0b; border-radius: 10px; padding: 18px; margin: 20px 0;">
          <ul style="margin: 0; padding-left: 18px; font-size: 13.5px; color: #fde68a;">
            <li style="margin-bottom: 8px;"><strong>Repasse padrão de 93% via PIX</strong> (taxa fixa de 7% da plataforma em todos os planos).</li>
            <li style="margin-bottom: 8px;"><strong>Prioridade na fila de atendimento</strong> conforme o plano escolhido, após aprovação manual de CRM e KYC.</li>
            <li><strong>Ferramentas de apoio clínico:</strong> Copiloto científico com citações PubMed verificadas e Escriba SOAP.</li>
          </ul>
        </div>
        <div style="text-align: center; margin: 26px 0;">
          <a href="https://www.plantayraiz.com.br/precos?utm_source=brevo&utm_medium=email&utm_campaign=regua_medicos_step3" target="_blank" style="background: linear-gradient(135deg, #f59e0b 0%, #d97706 100%); color: #0f172a; text-decoration: none; font-size: 15px; font-weight: 900; padding: 14px 30px; border-radius: 8px; display: inline-block; text-transform: uppercase;">Ver Planos e Cadastrar →</a>
        </div>
        <p style="font-size: 13px; color: #94a3b8; text-align: center;">Dúvidas? Fale pelo WhatsApp oficial: <a href="https://wa.me/5511991363154" style="color: #34d399; text-decoration: underline;">(11) 99136-3154</a></p>
      </td>
    </tr>
    ${LEGAL_FOOTER_HTML}
  </table>
</body></html>`;
    textContent = `${greetingText}\n\nNa Planta y Raiz você pode começar gratuitamente ou escolher um plano opcional a partir de R$ 99/mês com prioridade na fila e ferramentas de IA (Copiloto e Escriba). Em todos os planos, o repasse é de 93% de cada consulta via PIX (taxa fixa de 7%).\n\nVeja os detalhes em: https://www.plantayraiz.com.br/precos?utm_source=brevo&utm_medium=email&utm_campaign=regua_medicos_step3\n\nSe não quiser mais receber e-mails, responda SAIR.\n— Enfª Brisa, assistente virtual · Planta y Raiz`;
  }

  for (const field of [subject, htmlContent, textContent]) {
    const hit = containsForbiddenCopy(field);
    if (hit) {
      return { allowed: false, reason: `FORBIDDEN_COPY_BLOCKED:${hit}` };
    }
  }

  return { allowed: true, crmConfirmed, salutation, subject, htmlContent, textContent };
}

/**
 * Convite institucional universal "Venha conhecer a Planta y Raiz" (ordem do proprietário 28/11/2026):
 * Alcança todos os públicos (médicos, pacientes, farmácias e parceiros) apresentando os 3 caminhos
 * no site para que cada pessoa leia e escolha livremente participar ou sair (LGPD).
 * Jamais prefixa "Dr(a)." sem CRM confirmado e bloqueia frases proibidas.
 */
export function buildUniversalPlatformInviteEmail(contact = {}) {
  const crmConfirmed = Boolean(contact.crmConfirmed) || hasConfirmedCrm(
    contact.crm || '',
    contact.uf || contact.state || contact.crm_state || '',
    contact.council_type || contact.councilType || '',
  );
  const rawName = String(contact.name || '').trim();
  const cleanName = stripDoctorHonorific(rawName)
    .replace(/^cons\.?\s*m[eé]dic[oa]\s+/i, '')
    .trim();
  const validName =
    cleanName && cleanName.length >= 2 && !/^\d{5,}$/.test(cleanName) && !/[@_]/.test(cleanName) && !/^(lead|contato|teste)$/i.test(cleanName)
      ? cleanName
      : '';

  const salutation = crmConfirmed
    ? (validName ? `Dr(a). ${validName}` : '')
    : validName;

  const greetingHtml = salutation ? `Olá, ${escapeHtml(salutation)}!` : 'Olá!';
  const greetingText = salutation ? `Olá, ${salutation}!` : 'Olá!';
  const subject = 'Venha conhecer a Planta y Raiz — telemedicina, saúde integrativa e parcerias';
  const homeLink = 'https://www.plantayraiz.com.br/?utm_source=brevo&utm_medium=email&utm_campaign=convite_venha_conhecer';
  const otLink = 'https://www.plantayraiz.com.br/orientacao-tecnica?utm_source=brevo&utm_medium=email&utm_campaign=convite_venha_conhecer';
  const doctorLink = `${DOCTOR_SIGNUP_LINK}?utm_source=brevo&utm_medium=email&utm_campaign=convite_venha_conhecer`;

  const htmlContent = `<!DOCTYPE html>
<html lang="pt-BR">
<head><meta charset="utf-8"><title>Venha conhecer a Planta y Raiz</title></head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #0b130e; margin: 0; padding: 24px 0; color: #e2e8f0; line-height: 1.6;">
  <table align="center" border="0" cellpadding="0" cellspacing="0" width="100%" style="max-width: 620px; background-color: #121e16; border-radius: 14px; overflow: hidden; border: 1px solid #1f3a2b;">
    <tr>
      <td style="background: linear-gradient(135deg, #064e3b 0%, #121e16 100%); padding: 28px 30px; text-align: center; border-bottom: 1px solid #1f3a2b;">
        <span style="background-color: rgba(16,185,129,0.2); color: #6ee7b7; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 1.5px; padding: 4px 12px; border-radius: 20px;">Convite Institucional</span>
        <h1 style="color: #10b981; margin: 12px 0 0 0; font-size: 25px; font-weight: 800;">Venha conhecer a Planta y Raiz</h1>
        <p style="color: #a7f3d0; margin: 6px 0 0 0; font-size: 13.5px;">Telemedicina, Consultório Virtual CFM e Ecossistema de Saúde</p>
      </td>
    </tr>
    <tr>
      <td style="padding: 30px;">
        <p style="font-size: 16px; font-weight: 600; color: #ffffff; margin-top: 0;">${greetingHtml}</p>
        <p style="font-size: 14.5px; color: #cbd5e1;">Convidamos você a entrar na <strong>Planta y Raiz</strong>, conhecer tudo o que construímos e escolher livremente se faz sentido participar — seja você paciente, médico ou farmácia parceira:</p>
        <div style="background-color: #172a1e; border-left: 4px solid #10b981; padding: 14px 16px; border-radius: 6px; margin: 16px 0;">
          <p style="margin: 0 0 8px 0; font-size: 13.5px; color: #e2e8f0;"><strong style="color: #34d399;">Para Pacientes:</strong> comece pela Orientação Técnica educativa (R$ 30) com a Enfª Brisa, assistente virtual (supervisão técnica da ${TECH_SUPERVISOR}), e agende teleconsultas com médicos credenciados.</p>
          <p style="margin: 0 0 8px 0; font-size: 13.5px; color: #e2e8f0;"><strong style="color: #34d399;">Para Médicos (CRM ativo):</strong> cadastro gratuito de consultório virtual com vídeo, prontuário CFM, receita digital (ICP-Brasil / Gov.br) e repasse de <strong>93% de cada consulta via PIX</strong> (taxa fixa de 7%).</p>
          <p style="margin: 0; font-size: 13.5px; color: #e2e8f0;"><strong style="color: #34d399;">Para Farmácias e Parceiros:</strong> credenciamento institucional para integrar o ecossistema Planta y Raiz (taxa de 5% no marketplace).</p>
        </div>
        <div style="text-align: center; margin: 26px 0;">
          <a href="${homeLink}" target="_blank" style="background: linear-gradient(135deg, #10b981 0%, #059669 100%); color: #042f2e; text-decoration: none; font-size: 15px; font-weight: 800; padding: 14px 30px; border-radius: 8px; display: inline-block; text-transform: uppercase;">Venha Conhecer a Planta y Raiz →</a>
        </div>
        <p style="font-size: 13px; color: #94a3b8; text-align: center; margin-bottom: 0;">
          Acesso direto: <a href="${otLink}" style="color: #34d399; text-decoration: underline;">Pacientes</a> · <a href="${doctorLink}" style="color: #34d399; text-decoration: underline;">Cadastro Médico Grátis</a> · <a href="https://wa.me/5511991363154" style="color: #34d399; text-decoration: underline;">WhatsApp (11) 99136-3154</a>
        </p>
      </td>
    </tr>
    ${LEGAL_FOOTER_HTML}
  </table>
</body></html>`;

  const textContent = `${greetingText}\n\nVenha conhecer a Planta y Raiz! Convidamos você a acessar nossa plataforma, ler o que construímos e escolher livremente se faz sentido participar:\n\n- Pacientes: Orientação Técnica educativa (R$ 30) com a Enfª Brisa, assistente virtual (supervisão técnica da ${TECH_SUPERVISOR}) e teleconsultas em ${otLink}\n- Médicos (CRM ativo): consultório virtual gratuito com vídeo, prontuário CFM, receita digital e repasse de 93% por consulta via PIX (taxa fixa de 7%) em ${doctorLink}\n- Farmácias e Parceiros: integração institucional (taxa de 5% no marketplace) em ${homeLink}\n\nAcesse: ${homeLink}\nDúvidas pelo WhatsApp: (11) 99136-3154\n\nSe não desejar mais receber nossos e-mails, responda SAIR.\n— Enfª Brisa, assistente virtual · Planta y Raiz`;

  for (const field of [subject, htmlContent, textContent]) {
    const hit = containsForbiddenCopy(field);
    if (hit) {
      return { allowed: false, reason: `FORBIDDEN_COPY_BLOCKED:${hit}` };
    }
  }

  return { allowed: true, crmConfirmed, salutation, subject, htmlContent, textContent };
}

/**
 * Filtro adicional para leads frios da Lista #6 da Brevo (sem CRM confirmado):
 * exige nome plausível de pessoa física (pelo menos 2 palavras alfabéticas) e descarta
 * marcas de 1 palavra (ex.: "Bloomy"), siglas/nomes curtos de clínicas (ex.: "PRO URO")
 * e razões sociais disfarçadas. Contatos com CRM confirmado passam normalmente.
 */
export function isPlausibleIndividualPersonName(doc = {}) {
  const crmConfirmed = Boolean(doc.crmConfirmed) || hasConfirmedCrm(
    doc.crm || '',
    doc.uf || doc.state || doc.crm_state || '',
    doc.council_type || doc.councilType || '',
  );
  if (crmConfirmed) return { ok: true, reason: 'confirmed_crm' };

  const clean = stripDoctorHonorific(String(doc.name || '')).replace(/\s+/g, ' ').trim();
  if (!clean) return { ok: false, reason: 'empty_name_unconfirmed_crm' };

  const tokens = clean.split(' ').filter(Boolean);
  const alphaTokens = tokens.filter((t) => /^[A-Za-zÀ-ÖØ-öø-ÿ]{2,}$/.test(t));
  if (alphaTokens.length < 2) {
    return { ok: false, reason: `single_word_or_brand:${clean.slice(0, 32)}` };
  }
  // Nomes curtíssimos estilo "PRO URO", "VR MED", "JM LAB"
  const meaningfulTokens = alphaTokens.filter((t) => !/^(da|de|do|das|dos|e)$/i.test(t));
  if (meaningfulTokens.length < 2) {
    return { ok: false, reason: `insufficient_person_tokens:${clean.slice(0, 32)}` };
  }
  const allShort = meaningfulTokens.every((t) => t.length <= 3);
  if (allShort) {
    return { ok: false, reason: `short_acronym_name:${clean.slice(0, 32)}` };
  }
  // Prefixos típicos de clínicas/marcas (ex.: "PRO URO", "BIO VIDA", "MED MAIS")
  if (/^(pro|bio|med|max|top|vip|uni|neo|plus|life|well|care|corp|tech|lab|farma|pharma)\b/i.test(clean)) {
    return { ok: false, reason: `brand_prefix_name:${clean.slice(0, 32)}` };
  }
  // Sufixos empresariais/nacionais (ex.: "JOHN DEERE BRASIL", "X DO BRASIL")
  if (/\bbrasil\b$/i.test(clean)) {
    return { ok: false, reason: `corporate_brasil_suffix:${clean.slice(0, 32)}` };
  }
  return { ok: true, reason: 'ok' };
}

// ─── Envio Exclusivo via Brevo API Verificada (300/dia) ───
async function sendTransactionalEmail(toEmail, toName, subject, htmlContent, textContent, now = new Date()) {
  refreshDailyQuotaIfNeeded(now);
  const { baseUrl, sendKey: key, senderEmail, replyToEmail } = getBrevoEnv();

  if (!isEmailScheduleAllowed(now)) {
    return { ok: false, error: 'OUTSIDE_BUSINESS_HOURS_BRT', retryable: true };
  }
  if (!key) {
    return { ok: false, error: 'BREVO_SEND_API_KEY/BREVO_API_KEY ausente', providerBlocked: true, retryable: true };
  }
  if (state.dailyBrevoCount >= getDailyBrevoLimit()) {
    return { ok: false, error: 'DAILY_QUOTA_REACHED', retryable: true };
  }

  for (const field of [subject, htmlContent, textContent]) {
    const hit = containsForbiddenCopy(field);
    if (hit) {
      return { ok: false, error: `FORBIDDEN_COPY_BLOCKED:${hit}`, permanent: true };
    }
  }

  try {
    const res = await fetch(`${baseUrl}/smtp/email`, {
      method: 'POST',
      headers: {
        accept: 'application/json',
        'api-key': key,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        sender: { name: 'Planta y Raiz · Credenciamento Médico', email: senderEmail },
        to: [{ email: toEmail, name: toName || toEmail }],
        replyTo: { email: replyToEmail, name: 'Planta y Raiz · Atendimento' },
        subject,
        htmlContent,
        textContent,
      }),
    });

    if (res.ok) {
      const data = await res.json().catch(() => ({}));
      state.dailyBrevoCount++;
      state.lastProviderBlockedAt = null;
      state.lastProviderBlockedReason = null;
      saveState();
      await logEmailSendInSupabase({
        email: toEmail,
        templateName: 'brevo_multi_pipeline',
        status: 'sent',
        messageId: data.messageId || null,
        metadata: { doctor_name: toName, subject },
      });
      return { ok: true, provider: 'Brevo API', messageId: data.messageId };
    }

    const errText = await res.text();
    log(`⚠️ Brevo HTTP ${res.status}: ${errText.slice(0, 180)}`);

    // Detecta bloqueio da conta Brevo (554 Outbound sending disabled / 401 / 403 / 429)
    const isProviderBlocked =
      res.status === 401 ||
      res.status === 403 ||
      res.status === 429 ||
      /554|outbound sending disabled|account.*suspended|not activated|quota/i.test(errText);

    if (isProviderBlocked) {
      state.lastProviderBlockedAt = new Date().toISOString();
      state.lastProviderBlockedReason = `HTTP ${res.status}: ${errText.slice(0, 140)}`;
      saveState();
      return {
        ok: false,
        providerBlocked: true,
        retryable: true,
        error: state.lastProviderBlockedReason,
      };
    }

    if (res.status === 400) {
      addEmailToBouncedBlacklist(toEmail, `brevo_400_${errText.slice(0, 60)}`);
    }
    state.metrics.errors++;
    saveState();
    await logEmailSendInSupabase({
      email: toEmail,
      templateName: 'brevo_multi_pipeline',
      status: res.status === 400 ? 'suppressed' : 'failed',
      errorMessage: `HTTP ${res.status}: ${errText.slice(0, 120)}`,
    });
    return { ok: false, error: `Brevo HTTP ${res.status}`, permanent: res.status === 400 };
  } catch (e) {
    state.metrics.errors++;
    saveState();
    return { ok: false, error: e.message, retryable: true };
  }
}

// Buffer em memória da página atual da Brevo CRM para nunca pular contatos entre ticks de 1 envio
let brevoPageBuffer = { scopeKey: null, items: [], exhausted: false };

export function resetBrevoPageBufferForTests() {
  brevoPageBuffer = { scopeKey: null, items: [], exhausted: false };
}

async function fetchBrevoCrmPage(offset, limit = 100, useAllContacts = false) {
  const { crmBaseUrl, crmKey, listId } = getBrevoEnv();
  if (!crmKey) return { ok: false, contacts: [] };
  const endpoint = useAllContacts
    ? `${crmBaseUrl}/contacts?limit=${limit}&offset=${offset}`
    : `${crmBaseUrl}/contacts/lists/${listId}/contacts?limit=${limit}&offset=${offset}`;
  const label = useAllContacts ? 'Base Geral CRM (110k)' : `Lista Brevo #${listId}`;
  try {
    const res = await fetch(endpoint, {
      headers: {
        'api-key': crmKey,
        accept: 'application/json',
      },
    });
    if (!res.ok) {
      log(`⚠️ Falha ao ler contatos de ${label} (offset=${offset}): HTTP ${res.status}`);
      return { ok: false, contacts: [] };
    }
    const data = await res.json().catch(() => ({}));
    const rawContacts = Array.isArray(data.contacts) ? data.contacts : [];
    return {
      ok: true,
      contacts: rawContacts.map((c) => ({
        name: c.attributes?.NOME || c.attributes?.FIRSTNAME || '',
        email: String(c.email || '').trim().toLowerCase(),
        emailBlacklisted: Boolean(c.emailBlacklisted),
        phone: c.attributes?.WHATSAPP || c.attributes?.SMS || c.attributes?.PHONE || '',
        specialty: c.attributes?.SPECIALTY || '',
        city: c.attributes?.CIDADE || '',
        crm: c.attributes?.CRM || '',
        uf: c.attributes?.UF || '',
        listIds: Array.isArray(c.listIds) ? c.listIds : [],
        source: useAllContacts ? 'brevo_crm_all_contacts' : `brevo_crm_list_${listId}`,
      })),
    };
  } catch (e) {
    log(`⚠️ Erro de rede ao ler ${label}: ${e.message}`);
    return { ok: false, contacts: [] };
  }
}

async function pullNextBrevoCrmContact(useAllContacts = false) {
  const { crmKey, listId } = getBrevoEnv();
  if (!crmKey) return null;
  const scopeKey = useAllContacts ? 'all_contacts' : `list_${listId}`;
  const offsetField = useAllContacts ? 'brevoAllContactsOffset' : 'brevoListOffset';
  if (brevoPageBuffer.scopeKey !== scopeKey) {
    brevoPageBuffer = { scopeKey, items: [], exhausted: false };
  }
  if (brevoPageBuffer.items.length === 0) {
    if (brevoPageBuffer.exhausted) return null;
    const offset = Number(state[offsetField] || 0);
    const page = await fetchBrevoCrmPage(offset, 100, useAllContacts);
    if (!page.ok) return null;
    if (page.contacts.length === 0) {
      brevoPageBuffer.exhausted = true;
      return null;
    }
    brevoPageBuffer.items = page.contacts;
  }
  const next = brevoPageBuffer.items.shift();
  state[offsetField] = Number(state[offsetField] || 0) + 1;
  return next || null;
}

export function loadLocalDoctorEmailPool() {
  const candidateFiles = [
    path.join(__dirname, 'unregistered_doctors_leads.json'),
    path.join(__dirname, 'clinicos_gerais_pos2020_leads.json'),
    path.join(__dirname, 'prescritores_master_list.json'),
  ];
  const rawDoctors = [];
  for (const f of candidateFiles) {
    if (!fs.existsSync(f)) continue;
    try {
      const parsed = JSON.parse(fs.readFileSync(f, 'utf8'));
      if (Array.isArray(parsed)) rawDoctors.push(...parsed);
    } catch (_) {}
  }
  const doctorMap = new Map();
  for (const doc of rawDoctors) {
    const email = String(doc.email || '').trim().toLowerCase();
    if (email && email.includes('@') && !email.includes('example.com') && !email.includes('teste') && !email.endsWith('.fake')) {
      if (!doctorMap.has(email)) doctorMap.set(email, doc);
    }
  }
  return Array.from(doctorMap.values());
}

// ─── Motor da Régua Brevo 300/dia ───
export async function runMultiPipelineBatch(maxPerRun = 1, options = {}) {
  const nowDate = options.now instanceof Date ? options.now : new Date();
  const skipMxCheck = Boolean(options.skipMxCheck || process.env.BREVO_SKIP_MX_CHECK === '1');
  refreshDailyQuotaIfNeeded(nowDate);

  if (fs.existsSync(PAUSE_GLOBAL_FILE)) {
    log('🛑 [PAUSA ATIVA] Automação pausada globalmente via PAUSE_AUTOMATION.flag.');
    return { processed: 0, paused: true };
  }
  if (!isEmailScheduleAllowed(nowDate)) {
    const brt = getBrasiliaTimeParts(nowDate);
    log(`🌙 [FORA DO HORÁRIO COMERCIAL] Agora: ${brt.weekdayShort} ${String(brt.hour).padStart(2, '0')}:${String(brt.minute).padStart(2, '0')} BRT (permitido Seg–Sáb 09h–19h BRT).`);
    return { processed: 0, outsideBusinessHours: true };
  }
  const dailyLimit = getDailyBrevoLimit();
  if (state.dailyBrevoCount >= dailyLimit) {
    log(`✅ Cota diária Brevo atingida (${state.dailyBrevoCount}/${dailyLimit} hoje em BRT). Aguardando virada do dia.`);
    return { processed: 0, quotaReached: true };
  }

  // Por padrão só envia a cadastrados com conselho; quando BREVO_ALLOW_CRM_PROSPECTING=true (autorizado pelo dono),
  // libera a prospecção na lista de médicos do CRM Brevo mantendo filtro PJ, sem Dr(a). sem CRM, anti-bounce e SAIR.
  const allowCrmProspecting = Boolean(options.allowCrmProspecting ?? isCrmProspectingEnabled());
  const hasExplicitEligibleSet = Boolean(options.eligibleEmails && typeof options.eligibleEmails.has === 'function');
  const eligibleEmails = hasExplicitEligibleSet
    ? options.eligibleEmails
    : allowCrmProspecting
      ? null
      : await getEligibleProfessionalEmails();
  if (!allowCrmProspecting && !eligibleEmails) {
    log('🛑 [SEM BANCO OFICIAL] Lista de profissionais cadastrados indisponível: nenhum e-mail enviado.');
    return { processed: 0, eligibilityUnavailable: true };
  }

  const { crmKey, prioritizeCrmList, universalInviteMode } = getBrevoEnv();
  const isUniversal = Boolean(options.universalInviteMode ?? universalInviteMode);
  const optOutSet = loadOptOutSet();
  const localDoctors = options.skipLocalPool ? [] : loadLocalDoctorEmailPool();

  let processedInThisRun = 0;
  let providerBlocked = false;
  const nowMs = nowDate.getTime();

  async function evaluateAndMaybeSend(doc) {
    const email = String(doc?.email || '').toLowerCase().trim();
    if (!email || !email.includes('@') || email.includes('example.com') || email.includes('teste') || email.endsWith('.fake')) {
      return 'skip';
    }

    if (eligibleEmails && !eligibleEmails.has(email)) return 'skip';

    const entry = state.pipelineProgress[email] || { persona: isUniversal ? 'universal' : 'medico', step: 0, lastSentAt: 0, completed: false };
    // No modo universal (todos os públicos), contatos anteriormente pulados só por pj_blocked voltam a ser elegíveis se nunca receberam e-mail
    const reopenPjSkipped = isUniversal && entry.completed && !entry.step && String(entry.skippedReason || '').startsWith('pj_blocked');
    if (entry.completed && !reopenPjSkipped) return 'skip';
    if (reopenPjSkipped) {
      entry.completed = false;
      delete entry.skippedReason;
    }

    if (doc.emailBlacklisted || optOutSet.has(email)) {
      entry.completed = true;
      entry.skippedReason = doc.emailBlacklisted ? 'brevo_email_blacklisted' : 'opt_out_blacklist';
      state.pipelineProgress[email] = entry;
      saveState();
      return 'skip';
    }

    // No modo médico estrito (padrão), bloqueia PJ/empresas/não-médicos; no modo universal (todos os públicos), aceita médicos, pacientes, farmácias e clínicas
    if (!isUniversal) {
      const pjCheck = isCompanyOrNonDoctorContact(doc);
      if (pjCheck.blocked) {
        log(`🚫 [BLOQUEIO PJ/NÃO-MÉDICO] Descartando "${doc.name || '(sem nome)'}" -> ${pjCheck.reason}`);
        entry.completed = true;
        entry.skippedReason = `pj_blocked:${pjCheck.reason}`;
        state.pipelineProgress[email] = entry;
        state.metrics.skippedPjOrNonDoctor = (state.metrics.skippedPjOrNonDoctor || 0) + 1;
        saveState();
        return 'skip';
      }
      const personCheck = isPlausibleIndividualPersonName(doc);
      if (!personCheck.ok) {
        log(`🚫 [BLOQUEIO MARCA/SIGLA] Descartando "${doc.name || '(sem nome)'}" -> ${personCheck.reason}`);
        entry.completed = true;
        entry.skippedReason = `pj_blocked:${personCheck.reason}`;
        state.pipelineProgress[email] = entry;
        state.metrics.skippedPjOrNonDoctor = (state.metrics.skippedPjOrNonDoctor || 0) + 1;
        saveState();
        return 'skip';
      }
    }

    // Verifica cadência temporal de 48h entre etapas do mesmo contato
    if (entry.lastSentAt && nowMs - entry.lastSentAt < CADENCE_STEP_MS) {
      return 'wait';
    }

    // Validação técnica anti-bounce (sintaxe ASCII, domínio não sintético, DNS MX, blacklist Brevo CRM) — protege a conta Brevo contra suspensão
    if (!skipMxCheck) {
      const check = await verifyEmailDeliverability(email, isUniversal ? null : doc.name, crmKey);
      if (!check.valid) {
        log(`⛔ [ANTI-BOUNCE] Descartando "${doc.name || '(sem nome)'}" -> ${check.reason}`);
        entry.completed = true;
        entry.skippedReason = check.reason;
        state.pipelineProgress[email] = entry;
        saveState();
        return 'skip';
      }
    }

    const nextStep = (entry.step || 0) + 1;
    if (isUniversal && entry.step >= 1) {
      entry.completed = true;
      state.pipelineProgress[email] = entry;
      saveState();
      return 'skip';
    }
    if (!isUniversal && nextStep > 3) {
      entry.completed = true;
      state.pipelineProgress[email] = entry;
      saveState();
      return 'skip';
    }

    const built = isUniversal
      ? buildUniversalPlatformInviteEmail(doc)
      : buildDoctorEmailForStep(doc, nextStep);
    if (!built.allowed) {
      log(`🚫 [TEMPLATE GUARD] Descartando "${doc.name || '(sem nome)'}" -> ${built.reason}`);
      entry.completed = true;
      entry.skippedReason = built.reason;
      state.pipelineProgress[email] = entry;
      saveState();
      return 'skip';
    }

    const stepLabel = isUniversal ? 'CONVITE UNIVERSAL' : `ETAPA ${nextStep}/3`;
    log(`📤 Disparando [${stepLabel}] para ${built.salutation || 'contato'} (${state.dailyBrevoCount + 1}/${dailyLimit} hoje)...`);
    const res = await sendTransactionalEmail(email, built.salutation || doc.name, built.subject, built.htmlContent, built.textContent, nowDate);

    if (res.ok) {
      const wasFirstSend = !entry.step;
      entry.step = nextStep;
      entry.lastSentAt = nowMs;
      if (isUniversal || nextStep >= 3) entry.completed = true;
      state.pipelineProgress[email] = entry;

      if (nextStep === 1) state.metrics.step1Sent++;
      if (nextStep === 2) state.metrics.step2Sent++;
      if (nextStep === 3) state.metrics.step3Sent++;
      if (wasFirstSend) state.metrics.totalUniqueSent = (state.metrics.totalUniqueSent || 0) + 1;

      saveState();
      processedInThisRun++;

      await syncLeadToOfficialSupabase({
        name: doc.name,
        email,
        phone: doc.phone || '',
        category: isUniversal ? 'convite_universal' : '1-medico',
        source: isUniversal ? 'brevo_universal_invite' : `brevo_pipeline_step${nextStep}`,
        specialty: doc.specialty || '',
        city: doc.city || '',
        uf: doc.state || doc.uf || '',
        crm: doc.crm || '',
        status: 'invited',
      });

      log(`✅ [${stepLabel}] Enviado via ${res.provider}! Total hoje: ${state.dailyBrevoCount}/${dailyLimit}`);
      return 'sent';
    }

const BLOCK_ALERT_COOLDOWN_MS = 6 * 60 * 60 * 1000;

/** Envia aviso operacional via Enfª Brisa no WhatsApp ao administrador em caso de bloqueio da Brevo (máx. 1x a cada 6h). */
async function notifyAdminBlockViaBrisa(reason) {
  if (process.env.VITEST || process.env.NODE_ENV === 'test') return;
  const nowMs = Date.now();
  const lastMs = state.lastBlockAlertAt ? new Date(state.lastBlockAlertAt).getTime() : 0;
  if (lastMs && nowMs - lastMs < BLOCK_ALERT_COOLDOWN_MS) return;

  const evoUrl = String(process.env.EVOLUTION_URL_VPS || process.env.EVOLUTION_URL || 'https://whatsapp.plantayraiz.com.br').replace(/\/+$/, '');
  const evoKey = String(process.env.EVOLUTION_API_KEY_VPS || process.env.EVOLUTION_API_KEY || '').trim();
  const instance = String(process.env.EVOLUTION_INSTANCE || 'plantayraiz').trim();
  const adminPhone = String(process.env.ADMIN_WHATSAPP_PHONE || '5511987131241').replace(/\D/g, '');
  if (!evoKey || !adminPhone) return;

  const limit = getDailyBrevoLimit();
  const text = `⚠️ *Alerta operacional — Enfª Brisa, assistente virtual*\n\nO envio automático de e-mails na Brevo pausou por bloqueio ou limite da conta.\n• Motivo: ${String(reason || 'bloqueio do provedor').slice(0, 140)}\n• Enviados hoje: ${state.dailyBrevoCount}/${limit}\n\nO robô pausou 60 min para proteger a conta e tentará retomar automaticamente.`;

  try {
    const r = await fetch(`${evoUrl}/message/sendText/${encodeURIComponent(instance)}`, {
      method: 'POST',
      headers: { apikey: evoKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ number: adminPhone, text }),
    });
    if (r.ok) {
      state.lastBlockAlertAt = new Date().toISOString();
      saveState();
      log('📲 Alerta de bloqueio Brevo enviado ao administrador via Enfª Brisa no WhatsApp.');
    }
  } catch (e) {
    log(`⚠️ Falha ao enviar alerta de bloqueio via WhatsApp: ${e.message}`);
  }
}

    if (res.providerBlocked) {
      log(`🛑 [BREVO BLOQUEADO] ${res.error} — pausando 60 min para proteger conta/reputação.`);
      await notifyAdminBlockViaBrisa(res.error);
      providerBlocked = true;
      return 'stop';
    }
    if (res.permanent) {
      entry.completed = true;
      entry.skippedReason = res.error;
      state.pipelineProgress[email] = entry;
      saveState();
    }
    log(`❌ Erro no envio: ${res.error}`);
    return res.retryable ? 'stop' : 'skip';
  }

  async function processLocalPool() {
    for (const doc of localDoctors) {
      if (processedInThisRun >= maxPerRun || state.dailyBrevoCount >= dailyLimit) break;
      const outcome = await evaluateAndMaybeSend(doc);
      if (outcome === 'stop') break;
    }
  }

  async function processBrevoCrmList() {
    if (!crmKey) return;
    const offsetField = isUniversal ? 'brevoAllContactsOffset' : 'brevoListOffset';
    const maxCrmScanPerRun = Math.max(500, Number(options.maxCrmScanPerRun || 5000));
    let scanned = 0;
    while (
      processedInThisRun < maxPerRun &&
      state.dailyBrevoCount < dailyLimit &&
      !providerBlocked &&
      scanned < maxCrmScanPerRun
    ) {
      const doc = await pullNextBrevoCrmContact(isUniversal);
      if (!doc) break;
      scanned++;
      const outcome = await evaluateAndMaybeSend(doc);
      if (outcome === 'stop') {
        // Devolve o contato não enviado ao topo do buffer e recua o cursor em 1 para não perdê-lo
        brevoPageBuffer.items.unshift(doc);
        state[offsetField] = Math.max(0, Number(state[offsetField] || 0) - 1);
        saveState();
        break;
      }
      if (scanned % 25 === 0) saveState();
    }
    if (scanned > 0) saveState();
  }

  const useCrmFirst = Boolean(options.prioritizeCrmList ?? prioritizeCrmList) || isUniversal;
  if (useCrmFirst) {
    await processBrevoCrmList();
    if (!providerBlocked && processedInThisRun < maxPerRun && state.dailyBrevoCount < dailyLimit) {
      await processLocalPool();
    }
  } else {
    await processLocalPool();
    if (!providerBlocked && processedInThisRun < maxPerRun && state.dailyBrevoCount < dailyLimit) {
      await processBrevoCrmList();
    }
  }

  return {
    processed: processedInThisRun,
    providerBlocked,
    hasMoreCrm: Boolean(crmKey && !brevoPageBuffer.exhausted && !providerBlocked && state.dailyBrevoCount < dailyLimit),
    dailyBrevoCount: state.dailyBrevoCount,
    brevoListOffset: state.brevoListOffset,
    brevoAllContactsOffset: state.brevoAllContactsOffset || 0,
  };
}

export async function startPipelineDaemon() {
  if (!acquirePidLock()) {
    process.exit(0);
  }
  process.on('exit', releasePidLock);
  process.on('SIGINT', () => { releasePidLock(); process.exit(0); });
  process.on('SIGTERM', () => { releasePidLock(); process.exit(0); });

  const env = getBrevoEnv();
  const pool = loadLocalDoctorEmailPool();
  const brt = getBrasiliaTimeParts();
  const nowMs = Date.now();
  let completedCount = 0;
  let waiting48hCount = 0;
  let readyNowCount = 0;
  for (const d of pool) {
    const entry = state.pipelineProgress[d.email.toLowerCase().trim()];
    if (entry?.completed) completedCount++;
    else if (entry?.lastSentAt && nowMs - entry.lastSentAt < CADENCE_STEP_MS) waiting48hCount++;
    else readyNowCount++;
  }

  const dailyLimit = getDailyBrevoLimit();
  const activeCadenceSec = Math.round((isCrmProspectingEnabled() ? Math.max(60_000, Number(process.env.BREVO_CADENCE_MS || 60_000)) : CADENCE_MS) / 1000);
  log('========================================================================');
  log(`🚀 AGENTE BREVO MULTI-PIPELINE INICIADO (PM2 COMPATÍVEL | COTA: ${dailyLimit}/DIA)`);
  log(`🔑 SEND_KEY=${env.sendKey ? 'OK' : 'AUSENTE'} | CRM_KEY=${env.crmKey ? 'OK' : 'AUSENTE'} | Remetente=${env.senderEmail} | ReplyTo=${env.replyToEmail} | Modo=${env.universalInviteMode ? 'UNIVERSAL (todos os públicos /v3/contacts)' : `MÉDICOS (Lista #${env.listId})`} | PriorizarListaCRM=${env.prioritizeCrmList} | ProspeccaoCRM=${isCrmProspectingEnabled()}`);
  log(`🕒 Agora em BRT: ${brt.weekdayShort} ${String(brt.hour).padStart(2, '0')}:${String(brt.minute).padStart(2, '0')} | Janela (${env.outreachHours || 'Seg–Sáb 09h–19h BRT'}): ${isEmailScheduleAllowed() ? 'ABERTA' : 'FECHADA'}`);
  log(`⏱️ Cadência suave: 1 e-mail a cada ${activeCadenceSec}s | Cota hoje: ${state.dailyBrevoCount}/${dailyLimit}`);
  log(`📋 Base local: ${pool.length} únicos | Prontos agora: ${readyNowCount} | Aguardando 48h: ${waiting48hCount} | Concluídos/descartados: ${completedCount}`);
  if (state.lastProviderBlockedReason) {
    log(`⚠️ Último bloqueio Brevo registrado: ${state.lastProviderBlockedReason}`);
  }
  log('========================================================================');

  while (true) {
    try {
      const result = await runMultiPipelineBatch(1);
      if (result.providerBlocked) {
        await sleep(BREVO_BLOCKED_BACKOFF_MS);
        continue;
      }
      if (result.outsideBusinessHours || result.quotaReached || result.paused || result.eligibilityUnavailable) {
        await sleep(15 * 60 * 1000);
        continue;
      }
      if (result.processed > 0) {
        await sleep(getNextSendDelayMs());
      } else if (result.hasMoreCrm) {
        log(`🔎 Avançando cursor no CRM Brevo (offset=${result.brevoListOffset}) em busca do próximo contato não enviado...`);
        await sleep(5000);
      } else {
        log('ℹ️ Nenhum e-mail elegível agora (aguardando cadência de 48h ou novos leads). Nova checagem em 15 min...');
        await sleep(15 * 60 * 1000);
      }
    } catch (e) {
      log(`⚠️ Erro no ciclo do pipeline Brevo: ${e.message}`);
      await sleep(5 * 60 * 1000);
    }
  }
}

// PM2 roda ESM via ProcessContainerFork.js (onde process.argv[1] != __filename).
// Por isso só desativamos autostart em ambiente de teste (VITEST / NODE_ENV=test / BRISA_NO_AUTOSTART=1).
const isTestEnv = Boolean(
  process.env.VITEST ||
  process.env.NODE_ENV === 'test' ||
  process.env.BRISA_NO_AUTOSTART === '1',
);
if (!isTestEnv) {
  startPipelineDaemon().catch((err) => {
    log(`🔥 Erro crítico: ${err.message}`);
    releasePidLock();
    process.exit(1);
  });
}
