/**
 * scripts/agent_organic_analytics_reporter.mjs
 * 
 * MÓDULO 4: MONITORAMENTO, SEO E ATUALIZAÇÃO DO GA4 / SUPABASE
 * Plataforma Planta y Raíz Ltda (plantayraiz.com.br)
 * 
 * Funcionalidades:
 * 1. Gerador e Validador de Links com UTMs Padronizadas para Instagram, Facebook, Google e E-mail.
 * 2. Monitoramento de Funil de Conversão Ponta a Ponta:
 *    - Visita (GA4 / Web Analytics)
 *    - Clique na Enfª Brisa
 *    - Triagem R$ 30 (Loss Leader pago via Mercado Pago)
 *    - Médico Cadastrado (Repasse 93%, taxa fixa 7%)
 *    - Assinatura VIP R$ 99/mês ativada
 * 3. Alerta Diário Automatizado no WhatsApp da Diretoria (Dr. Edilson):
 *    - Disparado pontualmente às 20:00 BRT via Evolution API com o resumo operacional do dia.
 */

import dns from 'node:dns';
dns.setDefaultResultOrder('ipv4first');

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import dotenv from 'dotenv';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, '..');
const LOG_FILE = path.join(__dirname, 'organic_analytics_reporter.log');

const require = createRequire(path.join(ROOT_DIR, 'package.json'));
const { createClient } = require('@supabase/supabase-js');

const SUPA_URL = process.env.VITE_SUPABASE_URL || 'https://shmbwdjuddvquszwkvuq.supabase.co';
const SUPA_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY || '';
const supabase = createClient(SUPA_URL, SUPA_KEY);

const EVO_BASE_URL = process.env.EVOLUTION_API_BASE_URL || 'https://whatsapp.plantayraiz.com.br';
const EVO_INSTANCE = process.env.EVOLUTION_INSTANCE_NAME || 'plantayraiz';
const EVO_API_KEY = process.env.EVOLUTION_API_KEY || '';

const DR_EDILSON_PHONE = '5511991363154'; // WhatsApp do Fundador

function log(msg) {
  const ts = new Date().toISOString();
  const line = `[${ts}] [ANALYTICS-REPORTER] ${msg}`;
  console.log(line);
  try {
    fs.appendFileSync(LOG_FILE, line + '\n', 'utf8');
  } catch (_) {}
}

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

// ─── 1. Gerador de Links com UTMs Padronizadas ───
export function generateUtmUrl(baseUrl, options = {}) {
  const url = new URL(baseUrl.startsWith('http') ? baseUrl : `https://plantayraiz.com.br${baseUrl}`);
  
  // utm_source: instagram | facebook | brevo_email | google_organic
  if (options.source) url.searchParams.set('utm_source', options.source);
  // utm_medium: dm_auto | comment_auto | cold_outreach | bio_link
  if (options.medium) url.searchParams.set('utm_medium', options.medium);
  // utm_campaign: medico_vip99 | triagem30 | farmacia_parceria
  if (options.campaign) url.searchParams.set('utm_campaign', options.campaign);
  if (options.term) url.searchParams.set('utm_term', options.term);
  if (options.content) url.searchParams.set('utm_content', options.content);

  return url.toString();
}

// ─── 2. Coleta de Métricas do Dia (Supabase + Estado Local) ───
export async function collectDailyMetrics() {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const startIso = startOfDay.toISOString();

  let newDoctorsToday = 0;
  let newTriagesToday = 0;
  let vipSubscriptions = 0;
  let metaMetrics = { commentsReplied: 0, dmsSent: 0, leadsSynced: 0 };
  let meetingsBooked = 0;

  // 1. Médicos cadastrados hoje no Supabase
  try {
    const { count, error } = await supabase
      .from('doctors')
      .select('id', { count: 'exact', head: true })
      .gte('created_at', startIso);
    if (!error) newDoctorsToday = count || 0;
  } catch (_) {}

  // 2. Triagens / Orientações iniciadas hoje
  try {
    const { count, error } = await supabase
      .from('clinical_triages')
      .select('id', { count: 'exact', head: true })
      .gte('created_at', startIso);
    if (!error) newTriagesToday = count || 0;
  } catch (_) {}

  // 3. Médicos no Plano VIP
  try {
    const { count, error } = await supabase
      .from('doctors')
      .select('id', { count: 'exact', head: true })
      .eq('plan_tier', 'vip_prescritor');
    if (!error) vipSubscriptions = count || 0;
  } catch (_) {}

  // 4. Métricas do Agente Meta Social
  const metaStateFile = path.join(__dirname, 'meta_organic_growth_state.json');
  if (fs.existsSync(metaStateFile)) {
    try {
      const ms = JSON.parse(fs.readFileSync(metaStateFile, 'utf8'));
      metaMetrics.commentsReplied = ms.metrics?.commentsReplied || 0;
      metaMetrics.dmsSent = ms.metrics?.dmsSent || 0;
      metaMetrics.leadsSynced = ms.metrics?.leadsSyncedBrevo || 0;
    } catch (_) {}
  }

  // 5. Reuniões agendadas para amanhã
  const meetingFile = path.join(__dirname, 'partner_meetings_registry.json');
  if (fs.existsSync(meetingFile)) {
    try {
      const mr = JSON.parse(fs.readFileSync(meetingFile, 'utf8'));
      meetingsBooked = mr.meetings?.filter(m => m.status === 'scheduled').length || 0;
    } catch (_) {}
  }

  // 6. Métricas reais de e-mail Brevo (300/dia) e WhatsApp convites (15 min)
  let brevoEmailsToday = '—';
  let brevoTotalUnique = '—';
  let brevoBlockedNote = '';
  const brevoStateFile = path.join(__dirname, 'brevo_multi_pipeline_state.json');
  if (fs.existsSync(brevoStateFile)) {
    try {
      const bs = JSON.parse(fs.readFileSync(brevoStateFile, 'utf8'));
      brevoEmailsToday = `${bs.dailyBrevoCount ?? 0}/20`;
      brevoTotalUnique = String(bs.metrics?.totalUniqueSent ?? Object.keys(bs.pipelineProgress || {}).length);
      if (bs.lastProviderBlockedReason) {
        brevoBlockedNote = ` (⚠️ ${bs.lastProviderBlockedReason.slice(0, 60)})`;
      }
    } catch (_) {}
  }

  let wppInvitedTotal = '—';
  const wppStateFile = path.join(__dirname, 'brevo_whatsapp_invited_doctors.json');
  if (fs.existsSync(wppStateFile)) {
    try {
      const ws = JSON.parse(fs.readFileSync(wppStateFile, 'utf8'));
      wppInvitedTotal = String(ws.totalInvited ?? 0);
    } catch (_) {}
  }

  // 7. Acessos do dia (logins de médicos e pacientes, cadastros e pagamentos), horário de Brasília
  let activity = null;
  try {
    const { data, error } = await supabase.rpc('daily_activity_summary');
    if (!error && data) activity = data;
  } catch (_) {}

  return {
    activity,
    date: new Date().toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }),
    newDoctorsToday,
    newTriagesToday,
    vipSubscriptions,
    metaMetrics,
    meetingsBooked,
    brevoEmailsToday,
    brevoTotalUnique,
    brevoBlockedNote,
    wppInvitedTotal,
  };
}

/** Bloco de acessos; sem o registro de logins mostra "—", nunca um zero inventado. */
export function formatActivity(a) {
  const v = (k) => (a && a[k] !== undefined && a[k] !== null && Number.isFinite(Number(a[k])) ? Number(a[k]) : '—');
  return [
    `• Usuários usando a plataforma hoje: ${v('active_people')}`,
    `• Usuários nos últimos 10 dias: ${v('active_people_10d')}`,
    `• Logins realizados: ${v('logins_total')} (${v('logins_people')} pessoas)`,
    `• Médicos que fizeram login: ${v('logins_doctors')}`,
    `• Pacientes que fizeram login: ${v('logins_patients')}`,
    `• Novos cadastros: ${v('signups_total')} (médicos: ${v('signups_doctors')})`,
    `• Orientações pagas: ${v('ot_paid')} · Pix sem pagamento: ${v('ot_pix_unpaid')}`,
    `• Consultas pagas: ${v('consultations_paid')}`,
  ].join('\n');
}

// ─── 3. Disparo de Relatório no WhatsApp do Fundador ───
export async function sendDailyFounderReport() {
  const m = await collectDailyMetrics();
  log(`📊 Compilando relatório executivo de tráfego orgânico e conversão para o Dr. Edilson...`);

  const reportText = `🌿 *RELATÓRIO DIÁRIO DE GROWTH & PERFORMANCE*
Planta y Raíz Ltda · ${m.date}

👥 *Acessos de Hoje:*
${formatActivity(m.activity)}

📈 *Tração & Engajamento Social (Meta / Google):*
• Comentários Respondidos no Post: ${m.metaMetrics.commentsReplied}
• DMs / Mensagens Automáticas Enviadas: ${m.metaMetrics.dmsSent}
• Leads Sincronizados no CRM Brevo: ${m.metaMetrics.leadsSynced}

🩺 *Corpo Clínico & Expansão Médica:*
• Novos Médicos Cadastrados Hoje: ${m.newDoctorsToday}
• Total de Assinantes VIP (R$ 99/mês): ${m.vipSubscriptions}

📣 *Convites a Médicos (Dados Reais do Disco VPS):*
• E-mails Brevo hoje: ${m.brevoEmailsToday}${m.brevoBlockedNote} (únicos acumulados: ${m.brevoTotalUnique})
• Convites WhatsApp: pausados (acumulados: ${m.wppInvitedTotal})

🎯 *Pacientes & Conversão:*
• Sessões de Triagem / Enfª Brisa: ${m.newTriagesToday}
• Reuniões de Parcerias Agendadas: ${m.meetingsBooked}

_Relatório gerado automaticamente a partir dos arquivos reais de estado da VPS._`;

  const url = `${EVO_BASE_URL}/message/sendText/${EVO_INSTANCE}`;
  const payload = {
    number: DR_EDILSON_PHONE,
    text: reportText,
    options: { delay: 1000 }
  };

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'apikey': EVO_API_KEY,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });
    if (res.ok) {
      log(`✅ Relatório enviado com sucesso para o WhatsApp do Dr. Edilson (${DR_EDILSON_PHONE})!`);
      return true;
    } else {
      const err = await res.text();
      log(`⚠️ Falha ao enviar relatório via Evolution API: ${err}`);
    }
  } catch (e) {
    log(`❌ Erro ao enviar relatório no WhatsApp: ${e.message}`);
  }
  return false;
}

// ─── Loop de Agendamento das 20:00 BRT ───
async function startDailyScheduler() {
  log("🚀 [MÓDULO 4] Agente de Monitoramento & Relatórios Ativo (Horário programado: 20:00 BRT)");

  // Envia um relatório imediatamente na inicialização se solicitado via flag
  if (process.argv.includes('--report-now')) {
    await sendDailyFounderReport();
  }

  let lastSentDate = '';
  while (true) {
    const now = new Date();
    // Conversão para horário de Brasília (UTC-3)
    const brtHours = (now.getUTCHours() - 3 + 24) % 24;
    const todayStr = now.toISOString().slice(0, 10);

    // Às 20h BRT dispara uma vez por dia
    if (brtHours === 20 && lastSentDate !== todayStr) {
      lastSentDate = todayStr;
      await sendDailyFounderReport();
    }

    // Checa a cada 5 minutos
    await sleep(5 * 60 * 1000);
  }
}

startDailyScheduler().catch(err => {
  log(`🔥 Erro crítico: ${err.message}`);
  process.exit(1);
});
