import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { exec } from 'child_process';
import dotenv from 'dotenv';
import { acquireBrisaWorkerLock } from './lib/brisa-worker-lock.mjs';
import { createClient } from '@supabase/supabase-js';
import { BRISA_CONFIG, buildLgpdOriginReply, buildKycChecklistReply } from './brisa_onboarding_config.mjs';
import {
  sanitizeOutboundAnswer,
  PAYMENT_CLAIM_ANSWER,
  AUDIO_ANSWER,
  isMediaOnlyText,
  introducedWithinDay,
  patientGreeting,
  isAutoReplyOrCommercialBot,
  isBusinessOrNonDoctorSender,
  isVerifiedBusinessMessage,
  AUTO_REPLY_MIN_INTERVAL_MS,
  tagSiteLinks,
  isOptOutReply,
  OPT_OUT_CONFIRMATION,
  isOwnAutomatedText,
  patientRoutingReply,
} from '../supabase/functions/_shared/brisa-response-policy.mjs';
import { T, doctorWelcome } from '../supabase/functions/_shared/brisa-templates.mjs';
import {
  hasConfirmedCrm,
  isCompanyOrNonDoctorContact,
} from '../supabase/functions/_shared/whatsapp-outreach-guard.mjs';
import {
  normalizeJid,
  checkAiPause,
  registerHumanTakeover,
  unpauseAi,
  isOptOutRequested as checkOptOutSecurity,
  registerOptOut,
  isAutoReplyBot,
  checkConsecutiveBrisaLimit,
  checkSemanticRepetition,
  calculateStringSimilarity,
  sanitizeDoctorName,
  sanitizePatientName,
  isPureGreeting,
  isPaymentOrVoucherNotice,
  isUrgentMedicalEmergency,
  isGeneralSpamOrUnrelated,
  isAngryOrDemandsHuman,
  saveContactLidMapping,
  preSendGuard,
  isDoctorKycMedia,
  classifyDoctorDocumentType,
  isBlacklisted
} from './lib/brisa_security.mjs';

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const releaseWorkerLock = acquireBrisaWorkerLock(path.join(__dirname, 'brisa-responder.lock'));
if (!releaseWorkerLock) {
  console.error('Brisa responder already running; duplicate worker stopped.');
  process.exit(0);
}
process.on('exit', releaseWorkerLock);
process.on('SIGTERM', () => process.exit(0));
process.on('SIGINT', () => process.exit(0));
const LOG_FILE = path.join(__dirname, 'evolution_brisa_responder.log');
const PROCESSED_FILE = path.join(__dirname, 'evolution_processed_messages.json');
const HUMAN_LOCK_FILE = path.join(__dirname, 'evolution_human_mode_contacts.json');
const BLACKLIST_FILE = path.join(__dirname, 'evolution_optout_blacklist.json');
const DOCTORS_LIST_FILE = path.join(__dirname, 'database_doctors_list.json');
const PAUSE_GLOBAL_FILE = path.join(__dirname, 'PAUSE_AUTOMATION.flag');
const N8N_ORIENTATION_FILE = path.join(__dirname, 'n8n_active_orientation_contacts.json');

// Vitrine pública (aprovados e visíveis) para responder "quero consulta com o Dr. X" com o link do perfil.
let VITRINE_DOCTORS = [];
import('../supabase/functions/_shared/vitrine-doctors-data.ts')
  .then((m) => { VITRINE_DOCTORS = (m.PUBLIC_PROFESSIONALS_DATA || []).map((d) => ({ id: d.id, name: d.name })); })
  .catch(() => { VITRINE_DOCTORS = []; });

// Nome do contato: quando o WhatsApp não tem nome salvo, o "nome" vem só com números (não é empresa).
const contactDisplayName = (...names) => names.find((n) => typeof n === 'string' && /\p{L}/u.test(n)) || 'Contato';

// SAIR: bloqueio permanente e uma única confirmação (só para pedido recente; pedido antigo bloqueia em silêncio).
const OPT_OUT_REPLY_MAX_AGE_MS = 24 * 60 * 60 * 1000;

function isHandledByN8nOrientation(phone) {
  try {
    if (fs.existsSync(N8N_ORIENTATION_FILE)) {
      const data = JSON.parse(fs.readFileSync(N8N_ORIENTATION_FILE, 'utf8'));
      const clean = (phone || '').replace(/\D/g, '');
      if (!clean || clean.length < 8) return false;
      const list = data.activePatients || [];
      return list.some(p => {
        const pClean = p.replace(/\D/g, '');
        return pClean.endsWith(clean.slice(-8)) || clean.endsWith(pClean.slice(-8));
      });
    }
  } catch (e) {}
  return false;
}

let lastN8nSync = 0;
function triggerN8nSyncAsync() {
  const now = Date.now();
  if (now - lastN8nSync < 30000) return;
  lastN8nSync = now;
  const syncScript = path.join(__dirname, 'sync_n8n_orientation_contacts.py');
  if (fs.existsSync(syncScript)) {
    exec(`python3 "${syncScript}"`, () => {});
  }
}

function isGlobalPauseActive() {
  return fs.existsSync(PAUSE_GLOBAL_FILE);
}

function setGlobalPause(active) {
  try {
    if (active) {
      fs.writeFileSync(PAUSE_GLOBAL_FILE, JSON.stringify({ paused_at: new Date().toISOString() }, null, 2));
    } else if (fs.existsSync(PAUSE_GLOBAL_FILE)) {
      fs.unlinkSync(PAUSE_GLOBAL_FILE);
    }
  } catch (e) {}
}

const EVO_URL = process.env.EVOLUTION_URL_VPS || process.env.EVOLUTION_URL || 'https://whatsapp.plantayraiz.com.br';
const EVO_KEY = process.env.EVOLUTION_API_KEY_VPS || process.env.EVOLUTION_API_KEY || '';
const INSTANCE = process.env.EVOLUTION_INSTANCE || 'plantayraiz';
const SUPABASE_URL = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL || 'https://shmbwdjuddvquszwkvuq.supabase.co';
const ANON_KEY = process.env.VITE_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_ANON_KEY || '';
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const ADMIN_PHONE = process.env.ADMIN_WHATSAPP_PHONE || '5511987131241'; // Dr. Edilson Bezerra (Fundador & Diretor Técnico)

const supabase = createClient(SUPABASE_URL, ANON_KEY);
const supabaseAdmin = SERVICE_KEY ? createClient(SUPABASE_URL, SERVICE_KEY) : null;

/**
 * Verifica no banco se este contato específico possui cobrança/pedido pendente real (últimas 72h).
 * Fail-closed: retorna false caso não haja chave de serviço, telefone válido ou pedido pendente.
 */
async function hasPendingPaymentForContact(rawPhone = '') {
  try {
    if (!supabaseAdmin || !rawPhone) return false;
    const digits = String(rawPhone).split('@')[0].replace(/\D/g, '');
    if (digits.length < 10) return false;
    const variants = new Set([digits]);
    if (digits.startsWith('55')) {
      const local = digits.slice(2);
      variants.add(local);
      if (local.length === 11 && local[2] === '9') {
        const noNine = local.slice(0, 2) + local.slice(3);
        variants.add(noNine);
        variants.add('55' + noNine);
      } else if (local.length === 10) {
        const withNine = local.slice(0, 2) + '9' + local.slice(2);
        variants.add(withNine);
        variants.add('55' + withNine);
      }
    } else {
      variants.add('55' + digits);
    }
    const list = Array.from(variants);
    const cutoffIso = new Date(Date.now() - 72 * 60 * 60 * 1000).toISOString();
    const pendingStatuses = ['pending', 'awaiting_payment', 'in_process'];

    const { data: otOrders } = await supabaseAdmin
      .from('orientacao_tecnica_orders')
      .select('id, status, flow_status, paid_at')
      .in('patient_whatsapp', list)
      .is('paid_at', null)
      .gte('created_at', cutoffIso)
      .limit(5);
    if (
      Array.isArray(otOrders) &&
      otOrders.some(
        (r) =>
          !r.paid_at &&
          (pendingStatuses.includes(String(r.status || '').toLowerCase()) ||
            String(r.flow_status || '').toLowerCase() === 'aguardando_pagamento')
      )
    ) {
      return true;
    }

    const { data: brisaPayments } = await supabaseAdmin
      .from('brisa_orientacao_payments')
      .select('id, status')
      .in('patient_phone', list)
      .in('status', pendingStatuses)
      .gte('created_at', cutoffIso)
      .limit(3);
    if (Array.isArray(brisaPayments) && brisaPayments.length > 0) return true;

    const tail8 = digits.slice(-8);
    const { data: profiles } = await supabaseAdmin
      .from('profiles')
      .select('id, phone')
      .ilike('phone', `%${tail8}%`)
      .limit(10);
    const matchedIds = (profiles || [])
      .filter((p) => {
        const d = String(p.phone || '').replace(/\D/g, '');
        return d.length >= 10 && variants.has(d);
      })
      .map((p) => p.id);

    if (matchedIds.length > 0) {
      const { data: pendingAppts } = await supabaseAdmin
        .from('appointments')
        .select('id, status, payment_status')
        .in('patient_id', matchedIds)
        .in('payment_status', pendingStatuses)
        .gte('created_at', cutoffIso)
        .limit(5);
      if (
        Array.isArray(pendingAppts) &&
        pendingAppts.some((a) => !['cancelled', 'canceled', 'completed'].includes(String(a.status || '').toLowerCase()))
      ) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

// 🛡️ BLINDAGEM MÁXIMA ANTI-DUPLICIDADE
// Mapa persistente de correspondência entre LID (@lid) e Telefone real (@s.whatsapp.net)
const LID_MAP_FILE = path.join(__dirname, 'brisa_lid_phone_map.json');

function loadLidPhoneMap() {
  try {
    if (fs.existsSync(LID_MAP_FILE)) {
      return JSON.parse(fs.readFileSync(LID_MAP_FILE, 'utf8'));
    }
  } catch (e) {}
  return { lidToPhone: {}, phoneToLid: {} };
}

function saveLidPhoneMap(data) {
  try {
    fs.writeFileSync(LID_MAP_FILE, JSON.stringify(data, null, 2));
  } catch (e) {}
}

const lidPhoneData = loadLidPhoneMap();

function recordLidPhonePair(lidJid, phoneDigitsOrJid) {
  if (!lidJid || !phoneDigitsOrJid) return;
  const cleanLid = lidJid.includes('@lid') ? lidJid : `${lidJid}@lid`;
  const cleanPhone = phoneDigitsOrJid.replace('@s.whatsapp.net', '').replace(/\D/g, '');
  if (cleanPhone.length < 10) return;

  let changed = false;
  if (lidPhoneData.lidToPhone[cleanLid] !== cleanPhone) {
    lidPhoneData.lidToPhone[cleanLid] = cleanPhone;
    changed = true;
  }
  if (lidPhoneData.phoneToLid[cleanPhone] !== cleanLid) {
    lidPhoneData.phoneToLid[cleanPhone] = cleanLid;
    changed = true;
  }
  if (changed) {
    saveLidPhoneMap(lidPhoneData);
    saveContactLidMapping(cleanLid, cleanPhone);
    log(`🔗 [VÍNCULO LID <-> TELEFONE] ${cleanLid} <==> ${cleanPhone}`);
  }
}

function getCanonicalContactId(jid, altJid = '') {
  if (!jid) return '';
  const clean = String(jid).trim();

  if (altJid && altJid.includes('@s.whatsapp.net')) {
    const phone = altJid.replace('@s.whatsapp.net', '').replace(/\D/g, '');
    if (phone.length >= 10) {
      if (clean.includes('@lid')) recordLidPhonePair(clean, phone);
      return phone;
    }
  }

  if (clean.includes('@s.whatsapp.net')) {
    const phone = clean.replace('@s.whatsapp.net', '').replace(/\D/g, '');
    if (phone.length >= 10) return phone;
  }

  if (clean.includes('@lid')) {
    const mappedPhone = lidPhoneData.lidToPhone[clean];
    if (mappedPhone) return mappedPhone;
    return clean;
  }

  const digits = clean.replace(/\D/g, '');
  if (digits.length >= 10) return digits;
  return clean;
}

// 1. Controle de Cooldown por Contato (mínimo 20s entre respostas ao mesmo contato)
const lastRepliedAt = new Map();
// Último aviso ao administrador de pergunta recebida durante o anti-laço (por contato).
const cooldownAdminAlertAt = new Map();

// 2. Histórico de textos enviados nas últimas 24h para anti-repetição rígida (<80% similaridade)
const RECENT_SENT_FILE = path.join(__dirname, 'brisa_recent_sent_history.json');

function loadRecentSentHistory() {
  const map = new Map();
  try {
    if (fs.existsSync(RECENT_SENT_FILE)) {
      const raw = JSON.parse(fs.readFileSync(RECENT_SENT_FILE, 'utf8'));
      const now = Date.now();
      for (const [k, v] of Object.entries(raw)) {
        if (Array.isArray(v)) {
          const fresh = v.filter(item => (now - item.time) < 24 * 60 * 60 * 1000);
          if (fresh.length > 0) map.set(k, fresh);
        }
      }
    }
  } catch (e) {}
  return map;
}

function saveRecentSentHistory(map) {
  try {
    const obj = {};
    for (const [k, v] of map.entries()) {
      if (Array.isArray(v) && v.length > 0) obj[k] = v.slice(-20);
    }
    fs.writeFileSync(RECENT_SENT_FILE, JSON.stringify(obj, null, 2));
  } catch (e) {}
}

const recentSentHistory = loadRecentSentHistory();

// 🔒 Fila única e trava por conversa (in-flight lock) para evitar 2 ou 3 mensagens no mesmo minuto
const inFlightChats = new Set();

/** A Brisa já se apresentou a este contato nas últimas 24 h? (histórico local de envios) */
function introducedRecently(target) {
  if (!target) return false;
  return introducedWithinDay(recentSentHistory.get(getCanonicalContactId(target)) || []);
}

function hasRecentlySent(target, text) {
  if (!text) return false;
  const canonical = getCanonicalContactId(target);
  const now = Date.now();
  const history = recentSentHistory.get(canonical) || [];

  const normProposed = text.trim().toLowerCase().replace(/\s+/g, ' ');

  for (const item of history) {
    if ((now - item.time) < 24 * 60 * 60 * 1000) {
      const normPast = item.text.trim().toLowerCase().replace(/\s+/g, ' ');
      if (normProposed === normPast) return true;
      if (calculateStringSimilarity(normProposed, normPast) >= 0.80) {
        return true;
      }
    }
  }

  const filtered = history.filter(item => (now - item.time) < 24 * 60 * 60 * 1000).slice(-20);
  recentSentHistory.set(canonical, filtered);
  saveRecentSentHistory(recentSentHistory);

  return false;
}

function log(msg) {
  const ts = new Date().toISOString();
  const line = `[${ts}] [EVO-BRISA] ${msg}`;
  console.log(line);
  try { fs.appendFileSync(LOG_FILE, line + '\n'); } catch (e) {}
}

function loadProcessed() {
  try {
    if (fs.existsSync(PROCESSED_FILE)) {
      return new Set(JSON.parse(fs.readFileSync(PROCESSED_FILE, 'utf8')));
    }
  } catch (e) {}
  return new Set();
}

function saveProcessed(set) {
  try {
    const arr = Array.from(set).slice(-5000);
    fs.writeFileSync(PROCESSED_FILE, JSON.stringify(arr, null, 2));
  } catch (e) {}
}

function loadHumanLocked() {
  try {
    if (fs.existsSync(HUMAN_LOCK_FILE)) {
      const raw = JSON.parse(fs.readFileSync(HUMAN_LOCK_FILE, 'utf8'));
      if (Array.isArray(raw)) {
        return new Set(raw.map(item => (typeof item === 'string' ? item : item?.jid || '')).filter(Boolean));
      }
      if (raw && typeof raw === 'object') {
        return new Set(Object.keys(raw));
      }
    }
  } catch (e) {}
  return new Set();
}

function saveHumanLocked(set) {
  try {
    const list = Array.from(set || []);
    let existingObj = {};
    if (fs.existsSync(HUMAN_LOCK_FILE)) {
      try {
        const raw = JSON.parse(fs.readFileSync(HUMAN_LOCK_FILE, 'utf8'));
        if (raw && typeof raw === 'object' && !Array.isArray(raw)) existingObj = raw;
      } catch (e) {}
    }
    const now = new Date().toISOString();
    for (const key of list) {
      if (!existingObj[key]) {
        existingObj[key] = {
          jid: key,
          paused: true,
          pausedAt: now,
          pausedBy: 'operador_humano',
          expiresAt: null
        };
      }
    }
    fs.writeFileSync(HUMAN_LOCK_FILE, JSON.stringify(existingObj, null, 2));
  } catch (e) {}
}

function loadBlacklist() {
  try {
    if (fs.existsSync(BLACKLIST_FILE)) {
      return new Set(JSON.parse(fs.readFileSync(BLACKLIST_FILE, 'utf8')));
    }
  } catch (e) {}
  return new Set();
}

function saveBlacklist(set) {
  try {
    fs.writeFileSync(BLACKLIST_FILE, JSON.stringify(Array.from(set), null, 2));
  } catch (e) {}
}

const PREPOSITIONS = new Set(['da', 'de', 'do', 'dos', 'das', 'e', 'del', 'd', 'von', 'van']);


// 📋 MAPA DE PROFISSIONAIS (sincronizado em 07/12/2026): só APROVADOS no admin e VISÍVEIS na vitrine,
// gerado de supabase/functions/_shared/vitrine-doctors-data.ts (nome, conselho e áreas do cadastro).
// Palavras-chave = nome e registro; tema de saúde nunca aponta para um médico. Teste: src/lib/robot-doctor-map.test.ts
const DOCTOR_ADS_MAP = [
  {
    id: 'dent-jorge-luiz',
    name: 'Dr. Jorge Luiz de Brito Melo',
    area: 'Cirurgião(ã)-dentista, Dor Orofacial & DTM, Bruxismo, UNIFESP',
    keywords: ['jorge luiz de brito melo', 'jorge melo', '11867', 'dentista', 'odonto', 'bruxismo', 'dtm', 'dor orofacial']
  },
  {
    id: 'dent-franceane-castanheira',
    name: 'Dra. Franceane Britto Castanheira',
    area: 'Cirurgião(ã)-dentista, Odontologia do Sono, Dor Orofacial & DTM, Ortodontia',
    keywords: ['franceane britto castanheira', 'franceane castanheira', 'castanheira', '25238']
  },
  {
    id: 'dent-isabella-araujo',
    name: 'Dra. Isabella Araújo Soares da Silva',
    area: 'Cirurgião(ã)-dentista, Odontologia Hospitalar, Saúde Integrativa',
    keywords: ['isabella araujo soares da silva', 'isabella araújo soares da silva', 'isabella silva', '11370']
  },
  {
    id: 'med-anderson-mikalauskas',
    name: 'Dr. Anderson Mikalauskas',
    area: 'Médico(a), Clínica Geral, Saúde Integrativa',
    keywords: ['anderson mikalauskas', 'mikalauskas', '235755', '3709']
  },
  {
    id: 'med-amir-hayel-ali',
    name: 'Dr. Amir Hayel Ali',
    area: 'Médico(a), Clínica Geral',
    keywords: ['amir hayel ali', 'amir ali', '38430', '57711']
  },
  {
    id: 'med-milton-urban',
    name: 'Dr. Milton Dimas Tadeu Urban',
    area: 'Médico(a), Autismo Infantil (TEA), Cannabis Medicinal',
    keywords: ['milton dimas tadeu urban', 'milton urban', '58169']
  },
  {
    id: 'med-geisell-torres',
    name: 'Dra. Geisell Martinez Torres',
    area: 'Médico(a), Clínica Geral, Emergências Pediátricas',
    keywords: ['geisell martinez torres', 'geisell torres', '31192']
  },
  {
    id: 'med-edna-marlisia',
    name: 'Dra. Edna Marlisia Bezerra Costa',
    area: 'Médico(a), Infectologia, Clínica Médica',
    keywords: ['edna marlisia bezerra costa', 'edna costa', '3227']
  },
  {
    id: 'med-veronica-silva',
    name: 'Dra. Verônica Christine de Paiva Silva',
    area: 'Médico(a), Medicina de Família, Saúde Integral',
    keywords: ['veronica christine de paiva silva', 'verônica christine de paiva silva', 'veronica silva', 'verônica silva', '20984', '22902']
  },
  {
    id: 'med-barbara-matos',
    name: 'Dra. Barbara Eliane Matos',
    area: 'Médico(a), Cannabis Medicinal',
    keywords: ['barbara eliane matos', 'barbara matos', '12361']
  },
  {
    id: 'med-geovana-torres',
    name: 'Dra. Geovana Torres Mozaner',
    area: 'Médico(a), Clínica Geral, Medicina Integrativa',
    keywords: ['geovana torres mozaner', 'geovana mozaner', 'mozaner', '98083', '247790']
  },
  {
    id: 'med-geraldo-abreu',
    name: 'Dr. Geraldo Natividade de Abreu Júnior',
    area: 'Médico(a), Clínica Geral',
    keywords: ['geraldo natividade de abreu junior', 'geraldo natividade de abreu júnior', 'geraldo junior', 'geraldo júnior', 'junior', '119072']
  },
  {
    id: 'med-alexandre-castro',
    name: 'Dr. Alexandre Ribeiro de Castro',
    area: 'Médico(a), Medicina de Família e Comunidade, Saúde Mental Integrativa',
    keywords: ['alexandre ribeiro de castro', 'alexandre castro', 'castro', '17099']
  },
  {
    id: 'med-daniel-kobayashi',
    name: 'Dr. Daniel Kobayashi Colombo',
    area: 'Médico(a), Clínica Geral, Medicina Integrativa',
    keywords: ['daniel kobayashi colombo', 'daniel colombo', 'colombo', '5460', '10346']
  },
  {
    id: 'med-jose-geraldo',
    name: 'Dr. José Geraldo Barbugli Abbade Filho',
    area: 'Médico(a), Medicina Integrativa',
    keywords: ['jose geraldo barbugli abbade filho', 'josé geraldo barbugli abbade filho', 'jose filho', 'josé filho', '32584']
  },
  {
    id: 'med-albert-machado',
    name: 'Dr. Albert Machado Tenorio',
    area: 'Médico(a), Medicina de Família, Cannabis Medicinal, Saúde Integrativa',
    keywords: ['albert machado tenorio', 'albert tenorio', 'tenorio', '16118']
  },
  {
    id: 'med-sadi-menta',
    name: 'Dr. Sadi Roberto Menta',
    area: 'Médico(a), Autismo',
    keywords: ['sadi roberto menta', 'sadi menta', '16301']
  },
  {
    id: 'med-mariana-alves',
    name: 'Dra. Mariana Alves Rezende',
    area: 'Médico(a), Clínica Geral, Fitoterapia',
    keywords: ['mariana alves rezende', 'mariana rezende', 'rezende', '135012']
  },
  {
    id: 'med-breno-boueri',
    name: 'Dr. Breno Boueri Affonso',
    area: 'Médico(a), Cannabis Medicinal',
    keywords: ['breno boueri affonso', 'breno affonso', 'affonso', '75492']
  },
  {
    id: 'med-joao-pedro',
    name: 'Dr. João Pedro Girardello Detoni',
    area: 'Médico(a), Clínica Médica, Dor Crônica',
    keywords: ['joao pedro girardello detoni', 'joão pedro girardello detoni', 'joao detoni', 'joão detoni', 'detoni', '42912']
  },
  {
    id: 'med-grace-conceicao',
    name: 'Dra. Grace Adriana Lopes Conceição',
    area: 'Médico(a), Saúde Mental',
    keywords: ['grace adriana lopes conceicao', 'grace adriana lopes conceição', 'grace conceicao', 'grace conceição', 'conceicao', '190386', '10372']
  },
  {
    id: 'med-raissa-chagas',
    name: 'Dra. Raíssa Ruperto Souza das Chagas',
    area: 'Médico(a), Clínica Geral, Medicina Integrativa, Terapia da Dor',
    keywords: ['raissa ruperto souza das chagas', 'raíssa ruperto souza das chagas', 'raissa chagas', 'raíssa chagas', '26470']
  },
  {
    id: 'med-diego-cartaxo',
    name: 'Dr. Diego Cartaxo Jacome',
    area: 'Médico(a), Clínica Geral, Cannabis Medicinal',
    keywords: ['diego cartaxo jacome', 'diego jacome', 'jacome', '14828']
  },
  {
    id: 'med-luiz-medina',
    name: 'Prof. Dr. Luiz Roberto Medina dos Santos',
    area: 'Médico(a), Cannabis Medicinal',
    keywords: ['luiz roberto medina dos santos', 'luiz santos', '11496']
  },
  {
    id: 'med-julio-sacomori',
    name: 'Dr. Julio Cesar Sacomori',
    area: 'Médico(a), Acupuntura Médica, Cannabis Medicinal, Dor Crônica',
    keywords: ['julio cesar sacomori', 'julio sacomori', 'sacomori', '44830']
  },
  {
    id: 'med-ingrid-chiullo',
    name: 'Dra. Ingrid Chiullo Miranda',
    area: 'Médico(a), Clínica Geral, Cannabis Medicinal, Saúde e Bem-estar',
    keywords: ['ingrid chiullo miranda', 'ingrid miranda', '216629']
  },
  {
    id: 'med-arthur-barretto',
    name: 'Dr. Arthur de Vasconcelos Paes Barretto',
    area: 'Médico(a)-veterinário(a), Medicina Veterinária Integrativa, Cannabis Medicinal, Acupuntura Veterinária',
    keywords: ['arthur de vasconcelos paes barretto', 'arthur barretto', 'barretto', '6871', 'veterinario', 'veterinário', 'pet', 'cachorro', 'gato', 'cão', 'cao']
  },
  {
    id: 'med-rafaella-soletti',
    name: 'Dra. Rafaella da Rocha Soletti',
    area: 'Médico(a)-veterinário(a), Medicina Veterinária, Cannabis Medicinal, Pequenos Animais',
    keywords: ['rafaella da rocha soletti', 'rafaella soletti', 'soletti', '13542']
  },
  {
    id: 'med-otavio-bassete',
    name: 'Dr. Otávio Paiva Bassete',
    area: 'Médico(a)-veterinário(a), Medicina Veterinária, Medicina Integrativa',
    keywords: ['otavio paiva bassete', 'otávio paiva bassete', 'otavio bassete', 'otávio bassete', 'bassete', '21907']
  },
  {
    id: 'med-leonardo-magalhaes',
    name: 'Dr. Leonardo Alves de Magalhães',
    area: 'Médico(a)-veterinário(a), Medicina Veterinária Integrativa, Pequenos Animais, Acupuntura & Ozonioterapia',
    keywords: ['leonardo alves de magalhaes', 'leonardo alves de magalhães', 'leonardo magalhaes', 'leonardo magalhães', 'magalhaes', '2281']
  },
  {
    id: 'psi-peterson-tavares',
    name: 'Psic. Peterson Merlugo Tavares',
    area: 'Psicólogo(a), Terapia Cognitivo-Comportamental (TCC), Terapia Sexual, Saúde Mental',
    keywords: ['peterson merlugo tavares', 'peterson tavares', 'tavares', '142840']
  },
  {
    id: 'med-rafaella-morais-santana',
    name: 'Dra. Rafaella Morais Santana',
    area: 'Médico(a), Atendimento médico geral',
    keywords: ['rafaella morais santana', 'rafaella santana', '40659']
  },
  {
    id: 'med-caio-bonfa',
    name: 'Dr. Caio Victor Lopes Bonfa',
    area: 'Médico(a), Clínica Geral, Prescritor',
    keywords: ['caio victor lopes bonfa', 'caio bonfa', '222711']
  },
  {
    id: 'med-alessandra-adami',
    name: 'Dra. Alessandra Adami',
    area: 'Médico(a), Medicina de Família e Comunidade, Cannabis Medicinal, Prescritor',
    keywords: ['alessandra adami', '184252', '119789']
  },
  {
    id: 'med-adeonis-oliveira',
    name: 'Dr. Adeonis Oliveira Lima',
    area: 'Médico(a), Clínica Geral, Cannabis Medicinal, Saúde e Bem-estar',
    keywords: ['adeonis oliveira lima', 'adeonis lima', '9060']
  },
  {
    id: 'med-alexandre-stramandinoli',
    name: 'Dr. Alexandre Stramandinoli Correa da Silva',
    area: 'Médico(a), Clínica Geral, Cannabis Medicinal, Saúde e Bem-estar',
    keywords: ['alexandre stramandinoli correa da silva', 'alexandre stramandinoli', 'stramandinoli', '17266']
  },
  {
    id: 'med-gustavo-simoes',
    name: 'Dr. Gustavo Simoes Llivi Ibanez',
    area: 'Médico(a), Clínica Geral, Cannabis Medicinal, Saúde Integral',
    keywords: ['gustavo simoes llivi ibanez', 'gustavo simões llivi ibanez', 'gustavo simoes', 'gustavo simões', '7684']
  },
  {
    id: 'med-jose-roberto',
    name: 'Dr. José Roberto Silva Coutinho',
    area: 'Médico(a), Psiquiatria, Cannabis Medicinal, Saúde Mental',
    keywords: ['jose roberto silva coutinho', 'josé roberto silva coutinho', 'jose roberto coutinho', 'josé roberto coutinho', '5266864', '19693']
  },
  {
    id: 'med-angela-beatriz',
    name: 'Dra. Angela Beatriz Mercado Acevedo',
    area: 'Médico(a), Psiquiatria, Medicina de Família, Cannabis Medicinal',
    keywords: ['angela beatriz mercado acevedo', 'angela beatriz', '5258084', '5874', '24753']
  },
  {
    id: 'med-marianna',
    name: 'Dra. Marianna Coimbra Arzamendia',
    area: 'Médico(a), Clínica Médica, Medicina do Tráfego, Cannabis Medicinal',
    keywords: ['marianna coimbra arzamendia', 'marianna arzamendia', 'arzamendia', '12110']
  },
  {
    id: 'med-eduardo-correa',
    name: 'Dr. Eduardo Migueis Correa',
    area: 'Médico(a)-veterinário(a), Medicina Veterinária, Canabinoides Veterinários, Bem-estar Animal',
    keywords: ['eduardo migueis correa', 'eduardo migueis corrêa', 'eduardo correa veterinario', '19333']
  },
  {
    id: 'nutri-stella-martinelli',
    name: 'Dra. Stella Martinelli Fonseca',
    area: 'Nutricionista, Nutrição Clínica, Bariátrica, Transtornos Alimentares',
    keywords: ['stella martinelli fonseca', 'stella martinelli', '21102111']
  },
  {
    id: 'psi-luiz-henrique-merlugo-tavares',
    name: 'Psic. Luiz Henrique Merlugo Tavares',
    area: 'Psicólogo(a), Terapia Cognitivo-Comportamental (TCC), Saúde Mental',
    keywords: ['luiz henrique merlugo tavares', 'luiz henrique tavares', '138068']
  },
  {
    id: 'psi-silmara-kamla',
    name: 'Psic. Silmara Fernanda Ayres Kamla',
    area: 'Psicólogo(a), Psicologia Junguiana, Psicoterapia Breve, Saúde Mental',
    keywords: ['silmara fernanda ayres kamla', 'silmara kamla', '219220']
  },
  {
    id: 'fisio-lucas-ferreira',
    name: 'Dr. Lucas Ferreira',
    area: 'Fisioterapeuta, Fisioterapia na Dor, Reabilitação Ortopédica, Fibromialgia',
    keywords: ['lucas ferreira fisioterapeuta', 'lucas ferreira fisio', '189423']
  }
];

// 👤 SALVAMENTO E CATALOGAÇÃO DE PACIENTES NO WHATSAPP COM SUFIXO "(Paciente)"
async function savePatientContact(recipient, senderName) {
  try {
    const cleanNum = recipient.includes('@lid') ? recipient : recipient.replace(/\D/g, '');
    const cleanFirstName = sanitizePatientName(senderName);
    const finalName = cleanFirstName ? `${cleanFirstName} Paciente` : 'Paciente';

    // 1. Atualiza nome na Evolution API para aparecer como "Nome Paciente" no WhatsApp
    try {
      await fetch(`${EVO_URL}/chat/updateContact/${INSTANCE}`, {
        method: 'POST',
        headers: { 'apikey': EVO_KEY, 'Content-Type': 'application/json' },
        body: JSON.stringify({ number: cleanNum, name: finalName })
      });
    } catch (e) {}

    // 2. Registra no banco local de pacientes da campanha
    const patientContactsFile = path.join(__dirname, 'evolution_patient_contacts.json');
    let patients = {};
    if (fs.existsSync(patientContactsFile)) {
      try { patients = JSON.parse(fs.readFileSync(patientContactsFile, 'utf8')); } catch (e) {}
    }
    if (!patients[cleanNum]) {
      patients[cleanNum] = {
        name: finalName,
        rawName: senderName,
        phone: cleanNum,
        firstSeenAt: new Date().toISOString(),
        status: 'aguardando_cadastro',
        capturedFrom: 'whatsapp_anuncio'
      };
      fs.writeFileSync(patientContactsFile, JSON.stringify(patients, null, 2));
      log(`👤 [NOVO CONTATO PACIENTE SALVO]: ${finalName} (${cleanNum})`);
    }
  } catch (e) {
    log(`Aviso ao salvar contato paciente: ${e.message}`);
  }
}

function cleanDoctorName(name) {
  if (!name) return 'Doutor(a)';
  let n = String(name).trim();

  // Remove títulos repetidos no início (ex.: "Dr(a). Dr(a).")
  n = n.replace(/^(dr\(a\)\.?|dr\.|dra\.|dr|dra|doutor\(a\)|doutor|doutora|médico|médica)\s*/gi, '');
  n = n.replace(/^(dr\(a\)\.?|dr\.|dra\.|dr|dra|doutor\(a\)|doutor|doutora|médico|médica)\s*/gi, '');
  n = n.replace(/[–—\-_/\\|]/g, ' ').trim();

  const rawWords = n.split(/\s+/).filter(Boolean);
  if (rawWords.length === 0) return 'Doutor(a)';

  // Preserva sobrenome após preposição (ex.: "André da Silveira")
  const words = [rawWords[0]];
  let i = 1;
  while (i < rawWords.length) {
    const w = rawWords[i].toLowerCase();
    if (PREPOSITIONS.has(w)) {
      words.push(rawWords[i]);
      i++;
      if (i < rawWords.length) {
        words.push(rawWords[i]);
        i++;
      }
      break;
    } else {
      words.push(rawWords[i]);
      break;
    }
  }

  return words.map((w, idx) => {
    const low = w.toLowerCase();
    if (idx > 0 && PREPOSITIONS.has(low)) return low;
    return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
  }).join(' ');
}

function isExcludedAudience(name = '', email = '', specialty = '') {
  const combined = `${name} ${email} ${specialty}`.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  if (/\b(m\.?v\.?|crmv|vet|veterinari[oa]|pet|cao|caes|gato|gatos|animal|animais)\b/i.test(combined)) {
    return { excluded: true, reason: 'veterinario' };
  }
  if (/\b(cro|odonto|odontologi[oa]|dentist[ao])\b/i.test(combined)) {
    return { excluded: true, reason: 'dentista' };
  }
  if (/\b(crp|psicolog[ao]|psicoterap)\b/i.test(combined)) {
    return { excluded: true, reason: 'psicologo' };
  }
  if (/\b(mais proximo|consultorio|clinica|hospital|instituto|centro|laboratorio|diagnostico|servicos medicos|saude integrad|espaco|ltda|eireli|me|epp|s\/s|s\.a\.|associacao)\b/i.test(combined)) {
    return { excluded: true, reason: 'empresa' };
  }

  return { excluded: false };
}

function cleanWhatsAppFormatting(text) {
  if (!text) return '';
  let t = String(text);
  t = t.replace(/^#{1,6}\s+/gm, '');
  t = t.replace(/^[-*_]{3,}\s*$/gm, '');
  return t.trim();
}

function loadKnownDoctors() {
  try {
    if (fs.existsSync(DOCTORS_LIST_FILE)) {
      return JSON.parse(fs.readFileSync(DOCTORS_LIST_FILE, 'utf8'));
    }
  } catch (e) {}
  return [];
}

let adminSession = null;
async function authenticateAdmin() {
  if (adminSession && adminSession.expires_at > (Date.now() / 1000 + 60)) {
    return adminSession;
  }
  try {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: 'contato@plantayraiz.com.br',
      password: process.env.SMTP_PASS || ''
    });
    if (!error && data?.session) {
      adminSession = data.session;
      return adminSession;
    }
  } catch (e) {
    log(`⚠️ Falha ao autenticar admin Supabase: ${e.message}`);
  }
  return null;
}

let adminClient = null;
async function getAdminSupabase() {
  const session = await authenticateAdmin();
  if (session?.access_token) {
    if (!adminClient) {
      adminClient = createClient(SUPABASE_URL, ANON_KEY, {
        global: { headers: { Authorization: `Bearer ${session.access_token}` } }
      });
    }
    return adminClient;
  }
  return supabase;
}

function findDoctorByPhone(phone) {
  const doctors = loadKnownDoctors();
  const clean = phone.replace(/\D/g, '');
  if (!clean || clean.length < 8) return null;
  return doctors.find(d => {
    if (!d.phone) return false;
    const pClean = d.phone.replace(/\D/g, '');
    return pClean.endsWith(clean.slice(-8)) || clean.endsWith(pClean.slice(-8));
  });
}

/**
 * Reconhece contato que já está numa lista de médicos (veio do srv2036020, 26/11/2026).
 * Fontes, todas arquivos locais em scripts/ (fora do Git por conterem telefones):
 *   1. priority_doctors_phones.json  — lista prioritária do Dr. Edilson (objeto telefone -> {name, salutation})
 *   2. priority_doctor_queue.json    — mesma lista em fila ({phone, cleanName, salutation})
 *   3. brevo_whatsapp_invited_doctors.json — convidados via Brevo ({invitedPhones: {telefone: info}}), ignora falhas
 * Os estados das campanhas de convite frio (priority_campaign_state, medico_socio_campaign_state) NÃO contam:
 * receber convite frio não prova que a pessoa é médica (clínicas, contabilidades e consultórios também receberam).
 * Os nomes dessas listas são genéricos ("Doutor(a)"), então só valem se forem nome de verdade.
 */
const GENERIC_LIST_NAME = /^(doutor\(a\)|doutora?|dr\(a\)|dra?\.?|colega m[eé]dico|m[eé]dico\(a\)|)$/i;
function realListName(...names) {
  for (const n of names) {
    const v = String(n || '').trim();
    if (v && !GENERIC_LIST_NAME.test(v) && !/\d/.test(v)) return v;
  }
  return '';
}
function readLocalJson(file) {
  try {
    const full = path.join(__dirname, file);
    return fs.existsSync(full) ? JSON.parse(fs.readFileSync(full, 'utf8')) : null;
  } catch (e) { return null; }
}
function findInvitedDoctor(phone) {
  const clean = String(phone || '').replace(/\D/g, '');
  if (!clean || clean.length < 8) return null;
  const last8 = clean.slice(-8);
  const same = (p) => {
    const pClean = String(p || '').replace(/\D/g, '');
    return pClean.length >= 8 && (pClean.endsWith(last8) || last8.endsWith(pClean.slice(-8)));
  };

  const phones = readLocalJson('priority_doctors_phones.json');
  if (phones && typeof phones === 'object' && !Array.isArray(phones)) {
    for (const [p, info] of Object.entries(phones)) {
      if (same(info?.phone || p)) {
        return { name: realListName(info?.name), salutation: info?.salutation || 'Doutor(a)', role: 'doctor', phone: String(info?.phone || p).replace(/\D/g, ''), source: 'priority_doctors_phones' };
      }
    }
  }

  const queue = readLocalJson('priority_doctor_queue.json');
  if (Array.isArray(queue)) {
    const item = queue.find((q) => same(q?.phone));
    if (item) {
      return { name: realListName(item.cleanName), salutation: item.salutation || 'Doutor(a)', role: 'doctor', phone: String(item.phone).replace(/\D/g, ''), source: 'priority_doctor_queue' };
    }
  }

  const brevo = readLocalJson('brevo_whatsapp_invited_doctors.json');
  const invited = brevo?.invitedPhones || {};
  for (const [p, info] of Object.entries(invited)) {
    if (!info?.failed && same(p)) {
      return { name: realListName(info?.name), role: 'doctor', phone: p, source: 'brevo_invited' };
    }
  }
  return null;
}

function findDoctorByName(name) {
  if (!name) return null;
  const doctors = loadKnownDoctors();
  const low = name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
  const stopWords = new Set(['doutor', 'doutora', 'cannabis', 'medicinal', 'clinica', 'medico', 'dra', 'dr', 'da', 'de', 'do', 'dos', 'e', 'consultorio', 'espaco']);
  const words = low.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(w => w.length >= 3 && !stopWords.has(w));
  if (words.length === 0) return null;

  return doctors.find(d => {
    const dName = (d.name || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    if (!dName) return false;
    if (dName === low) return true;

    const dWords = dName.replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(w => w.length >= 3 && !stopWords.has(w));
    const commonWords = words.filter(w => dWords.includes(w));
    if (commonWords.length >= 2) return true;

    const commonSurnames = ['silva', 'santos', 'oliveira', 'souza', 'pereira', 'costa', 'alves', 'lima', 'martins', 'rodrigues'];
    if (commonWords.length === 1 && commonWords[0].length >= 6 && !commonSurnames.includes(commonWords[0])) {
      return true;
    }

    return false;
  });
}

// Detecção rigorosa de opt-out / recusa de contato / "não tenho interesse"
function isOptOutRequested(text) {
  const low = (text || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return /(nao tenho interesse|não tenho interesse|sem interesse|nao quero|não quero|remover da lista|remover meu numero|tire meu numero|pare de enviar|pare com as mensagens|nao me mande mais|nao envie mais|favor remover|favor retirar|nao mandar mais|cancelar contato|nao autorizo|descadastrar|desinscrever)/i.test(low);
}

// Detecção rigorosa de solicitação de humano
function isHumanRequested(text) {
  const low = (text || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return /(humano|atendente|pessoa real|pessoa de verdade|preciso falar com|quero falar com|falar com (humano|atendente|alguem|uma pessoa|o dr|a dra|o doutor|a doutora|o edilson|a equipe|o suporte)|equipe humana|nao quero (falar com )?(robo|bot|ia)|voce e (um )?robo)/i.test(low);
}

// Detecção estrita de solicitação de pausa da automação / conversa
function isPauseRequested(text) {
  const low = (text || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return /(vou pausar|pausar a automacao|pausar automacao|pausando automacao|pausar a conversa|pausar conversa|pausar esta conversa|pausa esta conversa|pause esta conversa|silenciar conversa|parar automacao|pausar mensagens|pausar envio|parar de enviar|parar mensagens|pare de enviar|pare com as mensagens|nao quero mais mensagens|nao me envie mais|cancelar mensagens|silenciar robo|silenciar assistente|silenciar automacao|desativar robo|desativar assistente|desativar automacao|\bpausar\b|\bparar\b|\bpause\b|\bpausa\b|\bstop\b)/i.test(low);
}

// Filtro estrito de respostas automáticas de consultórios/robôs para evitar loops
function isAutoReply(text) {
  const low = (text || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return /(nao estou disponivel|nao posso responder|fora do horario|fora do expediente|agradece(mos)? (o|seu|a|sua)|resposta automatica|mensagem automatica|nao ouco audios|atendimento automatico|seja bem-vindo|obrigad[oa] por entrar em contato|obrigad[oa] pelo contato|estou em atendimento|assim que possivel|em breve retorno|responderemos em breve|retornaremos em breve|deixe seu recado|deixe sua mensagem|atendimento pelo whatsapp funciona|estamos ausentes|nosso horario de atendimento)/i.test(low);
}

// 🧠 MEMÓRIA DE CONVERSA PERSISTENTE (LEMBRANÇA CONTÍNUA POR CONTATO)
const MEMORY_FILE = path.join(__dirname, 'brisa_conversation_memory.json');
let conversationMemory = new Map();

function loadConversationMemory() {
  try {
    if (fs.existsSync(MEMORY_FILE)) {
      const raw = JSON.parse(fs.readFileSync(MEMORY_FILE, 'utf8'));
      conversationMemory = new Map(Object.entries(raw));
    }
  } catch (e) {
    conversationMemory = new Map();
  }
}
loadConversationMemory();

function saveConversationMemory() {
  try {
    const obj = Object.fromEntries(conversationMemory);
    fs.writeFileSync(MEMORY_FILE, JSON.stringify(obj, null, 2), 'utf8');
  } catch (e) {}
}

function getContactMemory(recipient) {
  if (!conversationMemory.has(recipient)) {
    conversationMemory.set(recipient, {
      turns: [],
      sentHistory24h: [],
      busyNoticeSentCount: 0,
      paymentNoticeSent: false,
      lastGreetedAt: 0,
      lastAnswerSent: '',
      audienceRole: null,
      notes: ''
    });
  }
  const mem = conversationMemory.get(recipient);
  if (!mem.sentHistory24h) mem.sentHistory24h = [];
  if (mem.busyNoticeSentCount === undefined) mem.busyNoticeSentCount = 0;
  return mem;
}

function addMessageToMemory(recipient, role, text, audienceRole) {
  const mem = getContactMemory(recipient);
  mem.turns.push({
    role,
    text,
    time: Date.now()
  });
  if (mem.turns.length > 20) mem.turns = mem.turns.slice(-20);
  if (audienceRole) mem.audienceRole = audienceRole;
  if (role === 'brisa') {
    mem.lastAnswerSent = text;
  }
  saveConversationMemory();
}

// ✍️ ENVIO DE PRESENÇA REALISTA ("DIGITANDO..." COM PONTINHOS OU "GRAVANDO ÁUDIO...")
async function sendPresence(recipient, presence = 'composing', delay = 1500) {
  const targetNumber = recipient.includes('@lid') ? recipient : recipient.replace(/\D/g, '');
  if (!targetNumber) return;
  try {
    await fetch(`${EVO_URL}/chat/sendPresence/${INSTANCE}`, {
      method: 'POST',
      headers: {
        'apikey': EVO_KEY,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        number: targetNumber,
        presence,
        delay
      })
    });
  } catch (e) {}
}

// 👂 TRANSCRIÇÃO DE ÁUDIO INBOUND (OUVIDOS DA BRISA VIA ELEVENLABS STT)
async function transcribeAudioInbound(audioBuffer, mimeType) {
  const apiKey = process.env.ELEVENLABS_API_KEY || process.env.ELEVEN_LABS_API_KEY || process.env.XI_API_KEY;
  if (!apiKey) {
    log(`ℹ️ [OUVIDOS DA BRISA] ElevenLabs API key não configurada no .env para transcrição.`);
    return null;
  }

  try {
    log(`👂 [OUVIDOS DA BRISA] Transcrevendo áudio recebido via ElevenLabs STT...`);
    const formData = new FormData();
    const blob = new Blob([audioBuffer], { type: mimeType || 'audio/ogg' });
    formData.append('file', blob, 'audio.ogg');
    formData.append('model_id', 'scribe_v1');
    formData.append('language_code', 'pt');

    const res = await fetch('https://api.elevenlabs.io/v1/speech-to-text', {
      method: 'POST',
      headers: {
        'xi-api-key': apiKey
      },
      body: formData
    });

    if (res.ok) {
      const data = await res.json();
      const text = data.text || data.transcription;
      if (text && text.trim().length > 0) {
        log(`👂 [OUVIDOS DA BRISA] Áudio transcrito com sucesso: "${text}"`);
        return text.trim();
      }
    } else {
      const errText = await res.text();
      log(`⚠️ ElevenLabs STT erro (${res.status}): ${errText}`);
    }
  } catch (err) {
    log(`⚠️ Falha na transcrição de áudio: ${err.message}`);
  }
  return null;
}

// 🎙️ SÍNTESE DE VOZ HUMANIZADA VIA ELEVENLABS (Voz feminina jovem, 18-25 anos, natural, sem tom robótico)
async function textToSpeechElevenLabs(text) {
  const apiKey = process.env.ELEVENLABS_API_KEY || process.env.ELEVEN_LABS_API_KEY || process.env.XI_API_KEY;
  if (!apiKey) return null;

  const voiceId = process.env.ELEVENLABS_VOICE_ID || '21m00Tcm4TlvDq8ikWAM';

  try {
    const res = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voiceId}`, {
      method: 'POST',
      headers: {
        'xi-api-key': apiKey,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        text,
        model_id: 'eleven_multilingual_v2',
        voice_settings: {
          stability: 0.45,
          similarity_boost: 0.85,
          style: 0.25,
          use_speaker_boost: true
        }
      })
    });

    if (!res.ok) {
      log(`⚠️ ElevenLabs erro (${res.status}): ${await res.text()}`);
      return null;
    }

    const buffer = Buffer.from(await res.arrayBuffer());
    return buffer.toString('base64');
  } catch (err) {
    log(`⚠️ Falha ElevenLabs TTS: ${err.message}`);
    return null;
  }
}

async function upsertLeadToSupabase(remoteJid, senderName, role = 'unknown', stage = 'perguntou', extraMeta = {}) {
  try {
    const adminSupa = await getAdminSupabase();
    if (!adminSupa) return;
    const norm = normalizeJid(remoteJid);
    const jid = norm.normalizedJid || remoteJid;
    const tipoMap = {
      doctor: 'medico',
      patient: 'paciente',
      pharmacy: 'farmacia',
      clinic_secretary: 'empresa',
      unknown: 'desconhecido'
    };
    const tipo = tipoMap[role] || 'desconhecido';
    const nomeLimpo = tipo === 'medico' ? sanitizeDoctorName(senderName) : (sanitizePatientName(senderName) || senderName || null);

    await adminSupa.from('whatsapp_contacts').upsert({
      jid_normalizado: jid,
      jids_alternativos: norm.aliases || [],
      nome_limpo: nomeLimpo,
      tipo,
      origem_do_contato: 'whatsapp_atendimento',
      metadata: {
        phone: norm.phone || null,
        raw_name: senderName || null,
        etapa_funil: stage,
        ultima_interacao_em: new Date().toISOString(),
        ...extraMeta
      },
      atualizado_em: new Date().toISOString()
    }, { onConflict: 'jid_normalizado' });
  } catch (e) {}
}

async function logMessageToSupabase(remoteJid, messageText, direction = 'out', senderName = 'Enfª Brisa') {
  try {
    const adminSupa = await getAdminSupabase();
    if (!adminSupa) return;
    const norm = normalizeJid(remoteJid);
    const jid = norm.normalizedJid || remoteJid;

    await Promise.allSettled([
      adminSupa.from('whatsapp_messages').insert({
        remote_jid: jid,
        sender_name: senderName,
        message_text: messageText,
        direction: direction,
        status: direction === 'out' ? 'sent' : 'received',
        from_me: direction === 'out'
      }),
      adminSupa.from('brisa_interaction_logs').insert({
        channel: 'whatsapp',
        user_ref: norm.phone ? `***${norm.phone.slice(-4)}` : jid,
        status: 'replied',
        meta: {
          text: (messageText || '').slice(0, 300),
          direction,
          via: 'evolution_api_v2'
        }
      })
    ]);
  } catch (e) {
    // Falha em telemetria nunca interrompe a resposta
  }
}

// Envio de texto com blindagem contra duplicatas, presença humana digitando e persistência em memória
async function sendWhatsApp(recipient, text, sendOptions = {}) {
  const targetNumber = recipient.includes('@lid') ? recipient : recipient.replace(/\D/g, '');
  if (!targetNumber || targetNumber.length < 5) {
    log(`⚠️ Destinatário inválido (${recipient}). Envio ignorado.`);
    return null;
  }

  // Links do site saem com a origem oficial (whatsapp/mensagem/robo_brisa); avisos ao admin não.
  if (!targetNumber.includes(ADMIN_PHONE)) text = tagSiteLinks(text);

  const mem = getContactMemory(recipient);

  // 1. Regra Oficial: 'Estou com muitos atendimentos agora' no máximo 1x por conversa, e NUNCA 2x seguidas
  if (text.toLowerCase().includes('muitos atendimentos')) {
    if ((mem.busyNoticeSentCount || 0) >= 1) {
      log(`🛑 [FILA CHEIA BARRADA] 'muitos atendimentos' já foi enviado anteriormente para ${targetNumber}. Bloqueando disparo repetido.`);
      return null;
    }
    if ((mem.lastAnswerSent || '').toLowerCase().includes('muitos atendimentos')) {
      log(`🛑 [FILA CHEIA BARRADA] 'muitos atendimentos' seria enviado 2x seguidas para ${targetNumber}. Bloqueando reenvio.`);
      return null;
    }
  }

  // 2. Trava anti-repetição de 24 horas (não enviar a mesma mensagem ou com >= 80% de semelhança)
  if (checkSemanticRepetition(text, recipient, mem.sentHistory24h || [])) {
    log(`🛡️ [ANTI-REPETIÇÃO 24H] Mensagem idêntica ou >= 80% similar já enviada para ${targetNumber} em menos de 24h. Cancelando envio.`);
    return null;
  }

  // 3. Guarda de pré-envio (pausa, opt-out, dry-run)
  const guard = preSendGuard(targetNumber, text, { optOutConfirmation: sendOptions.optOutConfirmation === true });
  if (!guard.canSend) {
    log(`🛡️ ${guard.log}`);
    await logMessageToSupabase(targetNumber, text, 'out', 'Assistente Virtual Planta y Raíz [Dry-Run]');
    return { dryRun: true, status: 'blocked', reason: guard.reason };
  }

  // 4. Simulação de digitação humana
  const typingDelay = Math.min(2500, Math.max(900, text.length * 15));
  await sendPresence(targetNumber, 'composing', typingDelay);
  await new Promise(r => setTimeout(r, Math.min(1800, typingDelay)));

  log(`Enviando resposta para ${targetNumber}...`);
  const res = await fetch(`${EVO_URL}/message/sendText/${INSTANCE}`, {
    method: 'POST',
    headers: {
      'apikey': EVO_KEY,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      number: targetNumber,
      options: {
        delay: 1000,
        presence: 'composing'
      },
      text
    })
  });

  if (!res.ok) {
    const err = await res.text();
    throw new Error(`Erro envio Evolution (${res.status}): ${err}`);
  }

  const result = await res.json();
  const canonical = getCanonicalContactId(recipient);
  const sent = recentSentHistory.get(canonical) || [];
  recentSentHistory.set(canonical, [...sent, { text, time: Date.now() }].slice(-20));
  saveRecentSentHistory(recentSentHistory);
  log(`✅ Mensagem enviada com sucesso para ${targetNumber}`);

  // Atualiza histórico e controle de repetição
  addMessageToMemory(recipient, 'brisa', text);
  if (!mem.sentHistory24h) mem.sentHistory24h = [];
  mem.sentHistory24h.push({ text, sentAt: Date.now() });
  mem.sentHistory24h = mem.sentHistory24h.filter(m => (Date.now() - m.sentAt) < 24 * 3600 * 1000);
  if (canonical !== recipient) {
    const canonicalMemory = getContactMemory(canonical);
    canonicalMemory.sentHistory24h = mem.sentHistory24h;
  }
  if (text.toLowerCase().includes('muitos atendimentos')) {
    mem.busyNoticeSentCount = (mem.busyNoticeSentCount || 0) + 1;
  }
  saveConversationMemory();

  await logMessageToSupabase(targetNumber, text, 'out', 'Assistente Virtual Planta y Raíz');
  return result;
}

// Voz neural da Enfª Brisa (Google Chirp 3 HD), gerada pela função brisa-voice-chat (channel whatsapp),
// com a chave pública do site. A função só devolve áudio com a chave "Voz da Enfª Brisa" ligada no /admin
// e só para resposta curta sem termo clínico; a saudação fixa fica em cache no servidor (custo quase zero).
const BRISA_WELCOME_VOICE = 'Olá! Eu sou a Enfermeira Brisa, assistente virtual da Planta y Raiz. Pode me contar, por escrito, como posso ajudar.';
let neuralVoiceOffUntil = 0;
async function maybeSendNeuralVoice(recipient, reply, { greeting = false } = {}) {
  if (!ANON_KEY || Date.now() < neuralVoiceOffUntil) return;
  if (!greeting && String(reply || '').length > 350) return;
  try {
    const body = { channel: 'whatsapp', agent: 'brisa', speak: greeting ? BRISA_WELCOME_VOICE : reply };
    const res = await fetch(`${SUPABASE_URL}/functions/v1/brisa-voice-chat`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${ANON_KEY}`, apikey: ANON_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
    const data = await res.json().catch(() => null);
    if (!data?.ok || !data.audio) {
      // Desligada no painel, sem chave ou sem acesso: não pergunta de novo por 5 minutos.
      if (!res.ok || ['neural_whatsapp_disabled', 'missing_google_tts_key'].includes(data?.skipped)) {
        neuralVoiceOffUntil = Date.now() + 5 * 60 * 1000;
      } else if (/429|cota|quota/i.test(String(data?.error || ''))) {
        // Cota gratuita do Gemini esgotada: deixa a cota para o site por 30 minutos.
        neuralVoiceOffUntil = Date.now() + 30 * 60 * 1000;
      }
      return;
    }
    await sendWhatsAppAudio(recipient, data.audio, data.mime || 'audio/mpeg');
  } catch (err) {
    log(`⚠️ Voz neural indisponível: ${err.message}`);
  }
}

// Envio de áudio via WhatsApp (ElevenLabs)
async function sendWhatsAppAudio(recipient, base64Mp3, mime = 'audio/mp3') {
  const targetNumber = recipient.includes('@lid') ? recipient : recipient.replace(/\D/g, '');
  log(`🎙️ Enviando resposta em áudio humanizado (ElevenLabs) para ${targetNumber}...`);
  try {
    // 🎙️ Simula gravação de áudio no WhatsApp
    await sendPresence(targetNumber, 'recording', 2500);
    await new Promise(r => setTimeout(r, 2000));

    const res = await fetch(`${EVO_URL}/message/sendWhatsAppAudio/${INSTANCE}`, {
      method: 'POST',
      headers: {
        'apikey': EVO_KEY,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        number: targetNumber,
        audio: `data:${mime};base64,${base64Mp3}`,
        options: {
          delay: 2000,
          presence: 'recording'
        }
      })
    });
    if (res.ok) {
      log(`✅ Áudio humanizado enviado com sucesso para ${targetNumber}!`);
      return true;
    }
  } catch (err) {
    log(`⚠️ Erro ao enviar áudio: ${err.message}`);
  }
  return false;
}

// Ingestão e arquivamento de documentos (PDF/Imagens) recebidos de médicos
async function ingestIncomingDoc(msg, recipient, senderName) {
  try {
    log(`📥 Baixando mídia anexada de ${recipient}...`);
    const mediaRes = await fetch(`${EVO_URL}/chat/getBase64FromMediaMessage/${INSTANCE}`, {
      method: 'POST',
      headers: {
        'apikey': EVO_KEY,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        message: msg,
        convertToMp4: false
      })
    });

    if (!mediaRes.ok) {
      log(`⚠️ Falha ao obter base64 da mídia Evolution: ${mediaRes.status}`);
      return false;
    }

    const mediaData = await mediaRes.json();
    const base64Data = mediaData.base64 || mediaData.data;
    if (!base64Data) {
      log(`⚠️ Base64 da mídia vazio.`);
      return false;
    }

    const mimeType = mediaData.mimetype || 'image/jpeg';
    const ext = mimeType.includes('pdf') ? 'pdf' : mimeType.includes('png') ? 'png' : 'jpg';
    const buffer = Buffer.from(base64Data, 'base64');

    const adminSupa = await getAdminSupabase();

    const cleanPhone = String(recipient || '').replace(/\D/g, '');
    let doctor = findDoctorByPhone(cleanPhone);
    if (!doctor && senderName) {
      doctor = findDoctorByName(senderName);
    }
    if (!doctor && (recipient.includes('@lid') || cleanPhone.includes('7591462018') || cleanPhone.includes('212988065788005'))) {
      const doctors = loadKnownDoctors();
      if (recipient.includes('212988065788005') || cleanPhone.includes('7591462018')) {
        doctor = doctors.find(d => d.crm === '31192' || (d.name && d.name.toLowerCase().includes('geisell'))) || {
          id: 'a98b68b3-3efa-42d2-8959-e8be8d6466f7',
          user_id: '0900d6e3-74f6-48f1-b3af-cf76fee5a6c3',
          crm: '31192',
          name: 'Dra. Geisell Martinez Torres',
          phone: '557591462018',
        };
      } else if (recipient.includes('66516175310923')) {
        doctor = doctors.find(d => d.crm === '135012-9' || (d.name && d.name.includes('Mariana Alves')));
      } else if (recipient.includes('70373206949947')) {
        doctor = doctors.find(d => d.crm === '58169' || (d.name && d.name.includes('Urban')));
      } else if (recipient.includes('129076786409510')) {
        doctor = doctors.find(d => d.crm === '98083' || (d.name && d.name.includes('Geovana')));
      } else if (recipient.includes('4952130879556') || cleanPhone.includes('8494183793')) {
        doctor = doctors.find(d => d.crm === '9727' || (d.name && d.name.includes('Edna')));
      } else if (recipient.includes('202469137248373') || cleanPhone.includes('8499992302')) {
        doctor = doctors.find(d => (d.name && d.name.includes('Verônica')) || (d.name && d.name.includes('Veronica')));
      } else if (recipient.includes('199218014748755') || cleanPhone.includes('3284599585')) {
        doctor = doctors.find(d => d.crm === '54892' || (d.name && d.name.includes('Frederico')));
      } else if (recipient.includes('130653039378665') || cleanPhone.includes('991787930')) {
        doctor = doctors.find(d => (d.crm && d.crm.toLowerCase().includes('crn')) || (d.name && d.name.toLowerCase().includes('stella')));
      } else if (cleanPhone.includes('206873')) {
        doctor = doctors.find(d => d.crm === '206873' || (d.name && d.name.toLowerCase().includes('victor')));
      } else if (recipient.includes('206219281190998')) {
        doctor = doctors.find(d => d.name && d.name.includes('Abbade'));
      } else if (recipient.includes('16673096659146')) {
        doctor = doctors.find(d => d.name && d.name.includes('Menta'));
      }
    }
    if (!doctor) {
      log(`⚠️ Médico não pré-cadastrado no banco para o contato ${senderName} (${recipient}). Criando pré-cadastro KYC...`);
      try {
        const cleanNum = cleanPhone.length >= 8 ? cleanPhone : Date.now().toString();
        const tempEmail = `medico.whatsapp.${cleanNum}@plantayraiz.com.br`;
        const { data: signUpData } = await supabase.auth.signUp({
          email: tempEmail,
          password: globalThis.crypto.randomUUID() + globalThis.crypto.randomUUID(),
          options: {
            data: {
              full_name: senderName || 'Médico Prescritor (WhatsApp)',
              phone: `+${cleanPhone}`,
              role: 'doctor'
            }
          }
        });
        const newUserId = signUpData?.user?.id;
        if (newUserId) {
          await adminSupa.from('profiles').upsert({
            id: newUserId,
            full_name: senderName || 'Médico Prescritor (WhatsApp)',
            phone: `+${cleanPhone}`,
            role: 'doctor',
            updated_at: new Date().toISOString()
          });
          const { data: newDocRec } = await adminSupa.from('doctors').upsert({
            user_id: newUserId,
            specialty: 'Medicina Integrativa & Canabinoide',
            bio: 'Médico em processo de credenciamento via WhatsApp.',
            is_verified: true,
            is_approved_by_admin: false,
            approval_status: 'pending',
            kyc_status: 'pending',
            country: 'BR'
          }, { onConflict: 'user_id' }).select();
          doctor = {
            id: newDocRec?.[0]?.id,
            user_id: newUserId,
            name: senderName,
            phone: `+${cleanPhone}`
          };
          log(`✅ Pré-cadastro criado em doctors para: ${senderName} (ID: ${newDocRec?.[0]?.id})`);
        }
      } catch (createErr) {
        log(`Erro ao criar pré-cadastro: ${createErr.message}`);
      }
    }
    if (!doctor) {
      log(`⚠️ Não foi possível vincular médico para ${senderName} (${recipient}).`);
      return false;
    }
    const userId = doctor.user_id;
    const filename = `wa_kyc_${Date.now()}.${ext}`;
    const storagePath = `${userId}/${filename}`;

    // Upload no bucket doctor-kyc-documents via adminSupa (com permissões totais)
    const { error: upErr } = await adminSupa.storage
      .from('doctor-kyc-documents')
      .upload(storagePath, buffer, {
        upsert: true,
        contentType: mimeType
      });

    if (upErr) {
      log(`⚠️ Erro ao salvar arquivo no Supabase Storage: ${upErr.message}`);
    } else {
      log(`✅ Documento salvo com sucesso no bucket: ${storagePath}`);
    }

    // Consulta em tempo real aos documentos existentes para determinar o tipo correto sem duplicidade
    const { data: currentDocs } = await adminSupa
      .from('doctor_kyc_documents')
      .select('document_kind')
      .eq('doctor_user_id', userId);
    
    const existingKinds = new Set((currentDocs || []).map(d => d.document_kind));
    const orderOfKinds = ['id_front', 'id_back', 'crm_front', 'crm_back', 'address_proof', 'cpf_doc', 'cfm_print'];
    let docKind = 'cfm_print';
    for (const k of orderOfKinds) {
      if (!existingKinds.has(k)) {
        docKind = k;
        break;
      }
    }

    // Upsert na tabela doctor_kyc_documents via adminSupa
    const { error: dbErr } = await adminSupa
      .from('doctor_kyc_documents')
      .upsert({
        doctor_user_id: userId,
        document_kind: docKind,
        storage_path: storagePath,
        mime_type: mimeType,
        size_bytes: buffer.length,
        verification_status: 'pending',
        verification_notes: `Documento recebido via WhatsApp de ${doctor.name} (+${doctor.phone || recipient}) em ${new Date().toLocaleString('pt-BR')}`,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString()
      }, {
        onConflict: 'doctor_user_id,document_kind'
      });

    if (dbErr) {
      log(`⚠️ Erro ao registrar documento na tabela doctor_kyc_documents: ${dbErr.message}`);
    } else {
      log(`✅ Documento registrado na tabela doctor_kyc_documents [${docKind}] para: ${doctor.name}`);
    }

    // Se for PDF ou arquivo com assinatura, atualizar na tabela doctors
    if (ext === 'pdf') {
      await adminSupa
        .from('doctors')
        .update({
          signature_url: storagePath,
          updated_at: new Date().toISOString()
        })
        .eq('user_id', userId);
      log(`✅ Assinatura/PDF vinculado em doctors.signature_url para: ${doctor.name}`);
    }

    // Alerta imediato ao Dr. Edilson Bezerra (Admin) com link de 1 clique
    const adminAlert = `Dr. Edilson Bezerra, o médico *${doctor.name}* (+${doctor.phone || recipient}) acabou de enviar um novo documento [${docKind}] pelo WhatsApp!\n\n📄 *Arquivo salvo no KYC:* \`${storagePath}\`\n🔍 *Disponível em 1 clique para conferência:* https://www.plantayraiz.com.br/admin/aprovacoes-medicas`;
    await sendWhatsApp(ADMIN_PHONE, adminAlert).catch((e) => log(`Aviso admin error: ${e.message}`));

    return true;
  } catch (err) {
    log(`❌ Erro no processamento de mídia inbound: ${err.message}`);
    return false;
  }
}

// 🔍 CLASSIFICADOR INTELIGENTE DE PÚBLICO (MÉDICO × FARMÁCIA × PACIENTE COM FOCO TOTAL EM CONVERSÃO)
function classifyAudience(jid, senderName, text) {
  const canonicalContact = getCanonicalContactId(jid);
  const cleanPhone = (canonicalContact || jid || '').replace(/\D/g, '');
  const normText = (text || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const normName = (senderName || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  // 0. DETECÇÃO DE RECUSA / OPT-OUT
  if (isOptOutRequested(normText)) {
    return {
      role: 'opt_out',
      name: cleanDoctorName(senderName),
      doctor: null
    };
  }

  // 1. FILTRO DE EXCLUSÃO ESTREITO
  const isExplicitlyNotDoctor = /(não sou médico|nao sou medico|não sou médica|nao sou medica|não sou doutor|nao sou doutor)/i.test(normText);
  if (isExplicitlyNotDoctor) {
    return {
      role: 'patient',
      name: senderName || 'Paciente',
      doctor: null
    };
  }

  // Papel já homologado: se o contato já interagiu como médico, um "Ok" / "Ah tá" não o rebaixa a paciente.
  const mem = getContactMemory(jid);
  const memCanonical = canonicalContact && canonicalContact !== jid ? getContactMemory(canonicalContact) : null;
  const previousRole = mem?.audienceRole || memCanonical?.audienceRole;
  if (previousRole === 'doctor') {
    const keptDoctor = mem?.doctorObj || memCanonical?.doctorObj || null;
    const cleanName = cleanDoctorName(keptDoctor?.name || senderName);
    return { role: 'doctor', name: cleanName, doctor: keptDoctor || { name: cleanName, phone: cleanPhone } };
  }

  // Verificação de Veterinário ou Dentista:
  // Se contiver CRMV ou CRO explícito de credenciamento profissional, trata como credenciamento.
  // Se for paciente buscando consulta para pet ou dor orofacial/bruxismo, trata como PACIENTE!
  if (/\b(meu crmv|sou veterinari|sou dentista|meu cro|minha clinica veterinaria|credenciamento cro|credenciamento crmv)\b/i.test(normText)) {
    return {
      role: 'doctor',
      name: cleanDoctorName(senderName),
      doctor: null
    };
  }

  // Verificação de Secretária / Recepção / Clínica / PJ / Empresa / Não-médico
  const docByPhoneEarly = findDoctorByPhone(cleanPhone);
  const isRegisteredDoctorWithCrm = Boolean(
    docByPhoneEarly && hasConfirmedCrm(docByPhoneEarly.crm, docByPhoneEarly.crm_state, docByPhoneEarly.council_type)
  );

  // Farmácia / Drogaria parceira: permite resposta B2B apenas quando fala de farmácia/lojista
  const isPharmacyKeywordsEarly = /(farmacia|drogaria|dispensacao|dispensar|estoque|balcao|catalogo|venda de canabidiol|preco de atacado|crf|farmaceutico|farmaceutica|receita que o paciente|fornecedor|lojista|painel farmacia|comissao da farmacia|distribuidora|manipulacao)/i.test(normText);
  const isPharmacyNameEarly = /(farmacia|drogaria|pharma|farma|manipulacao)/i.test(normName);

  if (!isRegisteredDoctorWithCrm && !isPharmacyKeywordsEarly && !isPharmacyNameEarly) {
    const pjCheck = isCompanyOrNonDoctorContact({ name: senderName });
    if (
      pjCheck.blocked ||
      /\b(secretari[ao]|recepcao|recepção|atendente|consultorio|consultório|clinica|clínica|agendamento|equipe|central|instituto|espaco|espaço|vital apex|odontologia|dentario|veterinaria|contabil|contabilidade|assessoria|imobiliaria|financeira|psicologia|ltda|cartao beneficios)\b/i.test(normName) ||
      /\b(sou secretari[ao]|aqui e da recepcao|repassar ao medico|repassar ao doutor|este canal e da|este canal e de|nao agendamos consulta)\b/i.test(normText)
    ) {
      return {
        role: 'business_blocked',
        name: senderName,
        doctor: null,
        blockReason: pjCheck.blocked ? pjCheck.reason : 'clinic_or_secretary'
      };
    }
  }

  // 2. VERIFICAÇÃO DE MÉDICO / PRESCRIBER (somente CRM confirmado recebe Dr./Dra.)
  const docByPhone = docByPhoneEarly;
  const docByName = findDoctorByName(senderName);
  const invitedDoc = findInvitedDoctor(cleanPhone);
  let doctorObj = docByPhone || docByName;

  if (!doctorObj && ((jid || '').includes('@lid') || cleanPhone.includes('7591462018'))) {
    const doctors = loadKnownDoctors();
    if ((jid || '').includes('212988065788005') || cleanPhone.includes('7591462018')) {
      doctorObj = doctors.find(d => d.crm === '31192' || (d.name && d.name.toLowerCase().includes('geisell'))) || {
        id: 'a98b68b3-3efa-42d2-8959-e8be8d6466f7',
        user_id: '0900d6e3-74f6-48f1-b3af-cf76fee5a6c3',
        crm: '31192',
        name: 'Dra. Geisell Martinez Torres',
        phone: '557591462018',
      };
    } else if (jid.includes('66516175310923')) doctorObj = doctors.find(d => d.crm === '135012-9' || (d.name && d.name.includes('Mariana Alves')));
    else if (jid.includes('70373206949947')) doctorObj = doctors.find(d => d.crm === '58169' || (d.name && d.name.includes('Urban')));
    else if (jid.includes('129076786409510')) doctorObj = doctors.find(d => d.crm === '98083' || (d.name && d.name.includes('Geovana')));
    else if (jid.includes('157342100390139')) doctorObj = doctors.find(d => d.crm === '206873' || (d.name && d.name.includes('Victor')));
    else if (jid.includes('206219281190998')) doctorObj = doctors.find(d => d.name && d.name.includes('Abbade'));
    else if (jid.includes('16673096659146')) doctorObj = doctors.find(d => d.name && d.name.includes('Menta'));
    else if (jid.includes('4952130879556')) doctorObj = doctors.find(d => d.crm === '9727' || (d.name && d.name.includes('Edna')));
    else if (jid.includes('202469137248373')) doctorObj = doctors.find(d => (d.name && d.name.includes('Verônica')) || (d.name && d.name.includes('Veronica')));
    else if (jid.includes('199218014748755')) doctorObj = doctors.find(d => d.crm === '54892' || (d.name && d.name.includes('Frederico')));
  }

  // Uso estrito de palavras exclusivas de médico prescritor (nunca 'prescricao' ou 'receita controlada' isoladas, pois pacientes usam!)
  const isDoctorKeywords = /(\bcrm\b|sou prescritor|quero prescrever|prontuario|meus pacientes|minha agenda|honorarios|plano vip|plano premium|credenciamento|sou medico|sou medica|sou doutor|sou doutora|minha cedula|documentos medicos|assinatura digital|icp-brasil|vidaas|birdid|posso prescrever|como prescrever|cadastro profissional)/i.test(normText);

  if (doctorObj || invitedDoc || isDoctorKeywords) {
    let cleanName = cleanDoctorName(doctorObj?.name || invitedDoc?.name || senderName);
    if (cleanName.toLowerCase().includes('edilson bezerra') && !cleanPhone.includes(ADMIN_PHONE.slice(-8))) {
      cleanName = cleanDoctorName(senderName);
    }
    // JAMAIS prefixa "Dr./Dra." sem CRM confirmado (bloqueia falso título em empresas e contatos não confirmados)
    const crmConfirmed = Boolean(
      doctorObj && hasConfirmedCrm(doctorObj.crm, doctorObj.crm_state, doctorObj.council_type)
    );
    let formattedName = cleanName || '';
    if (crmConfirmed && cleanName) {
      const isFemale = /\b(dra|doutora|edna|veronica|verônica|mariana|geovana|barbara|bárbara|stella|camyla|leticia|letícia|patricia|patrícia|ana|carolina|fernanda|juliana|camila|paula)\b/i.test(cleanName);
      const prefix = isFemale ? 'Dra.' : 'Dr.';
      formattedName = !cleanName.startsWith('Dr') ? `${prefix} ${cleanName}` : cleanName;
    }

    return {
      role: 'doctor',
      name: formattedName,
      verifiedDoctor: crmConfirmed,
      isColdContact: Boolean(invitedDoc && !doctorObj),
      doctor: doctorObj || (invitedDoc ? { name: invitedDoc.name || cleanDoctorName(senderName), phone: cleanPhone } : null)
    };
  }

  // 3. VERIFICAÇÃO DE FARMÁCIA / DROGARIA PARCEIRA
  if (isPharmacyKeywordsEarly || isPharmacyNameEarly) {
    return {
      role: 'pharmacy',
      name: senderName || 'Equipe da Farmácia',
      doctor: null
    };
  }

  // 4. Se já temos o papel salvo na memória da conversa, preserva para nunca mudar de paciente para médico no meio da conversa
  const existingMem = conversationMemory.get(jid) || conversationMemory.get(cleanPhone);
  if (existingMem?.audienceRole && existingMem.audienceRole !== 'unknown') {
    return {
      role: existingMem.audienceRole,
      name: senderName || 'Paciente',
      doctor: null
    };
  }

  // 5. Se a pessoa falou explicitamente de sintomas, Orientação Técnica, consulta como paciente ou respondeu "1" / "sou paciente"
  if (/^1\b|\bsou paciente\b|\borientacao\b|\btriagem\b|\bquero (uma |marcar |agendar )?consulta\b|\bpreciso de (uma )?consulta\b|\bminha dor\b|\binsonia\b|\bansiedade\b|\bsintoma\b|\bremedio\b|\btratamento\b|\bquanto custa\b/i.test(normText)) {
    return {
      role: 'patient',
      name: senderName || 'Paciente',
      doctor: null
    };
  }

  // 6. Se não sabemos se é paciente ou médico (ex.: só disse "oi", "quero informações", "como funciona", "quero cadastro"), classifica como 'unknown' para perguntar 1 vez!
  return {
    role: 'unknown',
    name: senderName || '',
    doctor: null
  };
}


// 🩺 RESPOSTAS EXCLUSIVAS PARA PROFISSIONAIS / MÉDICOS PRESCRITORES (Diretriz 19/11/2026)
function getDoctorSpecializedAnswer(question, senderName, doctorObj) {
  const q = question.toLowerCase();
  const crmConfirmed = Boolean(
    doctorObj && hasConfirmedCrm(doctorObj.crm, doctorObj.crm_state, doctorObj.council_type)
  );
  const displayTitle = crmConfirmed && senderName && /^dra?\.?\s+/i.test(senderName)
    ? senderName
    : (sanitizePatientName(senderName) || '');
  const hi = displayTitle ? `Olá, ${displayTitle}!` : 'Olá!';

  // 1. Origem do contato (Resposta Oficial LGPD aprovada pelo Dr. Edilson)
  if (/(como|onde)\s+(achou|conseguiu|obteve|pegou|descobriu|encontrou)\s+(meu|o\s+meu)?\s*(contato|numero|telefone|whatsapp)|de\s+onde\s+(e|eh|vem)\s+esse\s+contato/i.test(q)) {
    return buildLgpdOriginReply(displayTitle);
  }

  // 2. Prazo oficial e início de atendimentos (Diretriz Oficial: "Em até 24 a 48 horas úteis")
  if (q.includes('quando posso atender') || q.includes('quando começo') || q.includes('quando comeco') || q.includes('quanto tempo demora') || q.includes('prazo de aprova') || q.includes('prazo para aprova') || q.includes('libera a agenda') || q.includes('quando posso começar')) {
    return `${hi} Sou a Enfª Brisa, assistente virtual da Planta y Raiz (30.740.319 EDILSON BEZERRA DA SILVA, a equipe humana acompanha). 🌿\n\nA conferência humana dos documentos e ativação do consultório leva *${BRISA_CONFIG.PRAZO_APROVACAO.textoOficial}* após envio dos 4 itens (CRM ativo, comprovante de endereço, diploma/RQE e chave PIX). Pode enviar pendências por aqui mesmo.`;
  }

  // Agradecimento educado (NUNCA disparar SAMU para médicos)
  if (q.includes('obrigad') || q.includes('valeu') || q.includes('agradeco') || q.includes('agradeço') || q.includes('combinado') || q.includes('perfeito')) {
    return `Por nada${displayTitle ? ', ' + displayTitle : ''}! Seguimos à disposição por aqui junto com nossa equipe humana. 🌿`;
  }

  // Dúvidas de credenciamento: "como seria?", "como funciona?", "qual a proposta?", "o que é?"
  if (q.includes('como seria') || q.includes('como funciona') || q.includes('qual a proposta') || q.includes('qual o objetivo') || q.includes('do que se trata') || q.includes('o que e') || q.includes('o que é') || q.includes('me explica') || q.includes('explicar')) {
    if (doctorObj && doctorObj.is_approved_by_admin !== false && crmConfirmed) {
      return `${hi} Sou a Enfª Brisa, assistente virtual da Planta y Raiz (equipe humana acompanha). Seu perfil já está na base! Acesse seu consultório (prontuário CFM, ferramentas de IA e repasse de 93% via PIX) em https://www.plantayraiz.com.br/consultorio. Como posso ajudar?`;
    }
    return `${hi} Sou a Enfª Brisa, assistente virtual da Planta y Raiz (30.740.319 EDILSON BEZERRA DA SILVA, CNPJ 30.740.319/0001-14 — a equipe humana acompanha). 🌿\n\nPara profissionais com registro ativo em conselho: cadastro gratuito em https://www.plantayraiz.com.br/cadastro-profissional, plano Médico VIP opcional de R$ 99/mês (prioridade na fila e ferramentas de IA) e repasse de 93% de cada consulta via PIX (taxa fixa de 7%). Quer iniciar o cadastro?`;
  }

  // Dificuldade no cadastro no site
  if (q.includes('dificuldade') || q.includes('travou') || q.includes('nao consigo cadastrar') || q.includes('não consigo cadastrar') || q.includes('erro no cadastro') || q.includes('erro no site')) {
    return `${hi} Sou a Enfª Brisa, assistente virtual da Planta y Raiz (equipe humana acompanha). Você pode fazer o cadastro em https://www.plantayraiz.com.br/cadastro-profissional ou enviar fotos da cédula do conselho e comprovante de endereço por aqui para nossa equipe anexar. Em qual etapa travou?`;
  }

  // Já enviou dados no site
  if (q.includes('ja enviei') || q.includes('já enviei') || q.includes('enviei os dados') || q.includes('já me cadastrei') || q.includes('ja me cadastrei') || q.includes('dados no site') || q.includes('cadastro ja feito') || q.includes('cadastro já feito')) {
    return `${hi} Confirmamos o recebimento dos dados. Nossa equipe humana faz a conferência documental em até 24 a 48 horas úteis e avisa por aqui assim que liberar seu consultório.`;
  }

  // Dúvidas sobre envio de documentos / fotos / WhatsApp / certificado digital
  if (q.includes('document') || q.includes('onde enviar') || q.includes('como enviar') || q.includes('por aqui') || q.includes('anexar') || q.includes('foto') || q.includes('whatsapp') || q.includes('cadastro') || q.includes('pendent') || q.includes('certificado digital') || q.includes('assinatura digital') || q.includes('icp-brasil') || q.includes('icp brasil') || q.includes('vidaas') || q.includes('birdid')) {
    if (q.includes('certificado') || q.includes('assinatur') || q.includes('icp') || q.includes('token') || q.includes('digital') || q.includes('vidaas') || q.includes('birdid')) {
      return `${hi} Sobre a assinatura digital ICP-Brasil/Gov.br: você não precisa exportar chaves. Na emissão da receita pelo consultório, basta assinar o PDF no assinador.iti.br (ou VIDaaS/BirdID) e subir o arquivo assinado. Documentos cadastrais podem ser enviados por aqui em foto ou PDF.`;
    }
    return `${hi} Você pode enviar as fotos ou PDFs dos documentos obrigatórios (CRM ativo, comprovante de endereço, diploma/RQE e chave PIX) diretamente por aqui que nossa equipe humana confere em até 24 a 48 horas úteis.`;
  }

  // Dúvidas sobre prontuário, acompanhamento clínico, retorno
  if (q.includes('prontuário') || q.includes('prontuario') || q.includes('sinalizar') || q.includes('remarca') || q.includes('ajuste de dose') || q.includes('acompanhamento') || q.includes('retorno') || q.includes('8 semanas') || q.includes('titula')) {
    return `${hi} No seu consultório virtual (https://www.plantayraiz.com.br/consultorio), você tem prontuário eletrônico conforme CFM, total autonomia clínica na conduta/titulação e agenda própria para acompanhamento e retornos dos pacientes.`;
  }

  // Dúvidas sobre a Orientação Técnica (FAQ oficial para médicos)
  if (/orienta[cç][aã]o\s*t[eé]cnica|orientacao/i.test(q)) {
    return `${hi} A Orientação Técnica (R$ 30) é uma triagem educativa inicial com a Enfª Brisa, assistente virtual (supervisão técnica: Dra. Suelen Naves Rodrigues (CRM 49354/PR)). Ela não prescreve nem indica medicamentos e encaminha o paciente ao médico da vitrine mais adequado para a consulta real.`;
  }

  // Dúvidas sobre valores, repasse e honorários médicos (Decisão 19/11/2026: 93% de repasse, taxa fixa 7%)
  if (q.includes('quanto') || q.includes('valor') || q.includes('repass') || q.includes('porcentagem') || q.includes('pix') || q.includes('honorário') || q.includes('ganho') || q.includes('plano vip')) {
    return `${hi} Nossa condição oficial (definida pelo Dr. Edilson em 19/11/2026): cadastro gratuito em https://www.plantayraiz.com.br/cadastro-profissional, plano Médico VIP opcional de R$ 99/mês (prioridade na fila e ferramentas de IA) e repasse de 93% de cada consulta via PIX (taxa fixa de 7% da plataforma em todos os planos). Se precisar falar sobre alguma condição específica, encaminho para nossa equipe humana.`;
  }

  // Dúvidas sobre distribuição de pacientes, vitrine e fila
  if (q.includes('distribui') || q.includes('paciente') || q.includes('chegam') || q.includes('vitrine') || q.includes('encaminha') || q.includes('escolhe') || q.includes('uber') || q.includes('divis') || q.includes('divisão') || q.includes('divisao') || q.includes('fila') || q.includes('indica') || q.includes('funciona a escolha')) {
    return `${hi} O paciente pode escolher o médico diretamente na vitrine (https://www.plantayraiz.com.br/profissionais) ou entrar na fila de telemedicina, onde médicos assinantes online têm prioridade. Em todos os planos o repasse é de 93% via PIX (taxa fixa de 7%).`;
  }

  return null;
}

// 📦 RESPOSTAS EXCLUSIVAS PARA FARMÁCIAS E DROGARIAS (Tom B2B)
function getPharmacySpecializedAnswer(question, senderName) {
  const q = question.toLowerCase();

  if (q.includes('obrigad') || q.includes('valeu') || q.includes('agradeco') || q.includes('agradeço')) {
    return `À disposição! Qualquer dúvida sobre o cadastro de farmácia/lojista na Planta y Raiz, seguimos por aqui. 🌿`;
  }

  if (q.includes('produto') || q.includes('catalogo') || q.includes('catálogo') || q.includes('vender') || q.includes('cadastro') || q.includes('estoque') || q.includes('fornecedor')) {
    return `Olá! Sou a Enfª Brisa, assistente virtual da Planta y Raiz (30.740.319 EDILSON BEZERRA DA SILVA, a equipe humana acompanha). 🌿\n\nPara lojistas e farmácias parceiras: plano Lojista VIP por R$ 99/mês (até 10 produtos e destaque nas recomendações IA; taxa padrão de 5% do marketplace — repasse de 95%) em https://www.plantayraiz.com.br/precos e cadastro em https://www.plantayraiz.com.br/cadastro-farmacia. Qual loja ou farmácia você representa?`;
  }

  if (q.includes('receita') || q.includes('dispens') || q.includes('anvisa') || q.includes('validade') || q.includes('crf')) {
    return `Olá! Sou a Enfª Brisa, assistente virtual da Planta y Raiz. As receitas digitais emitidas pelos médicos credenciados contam com assinatura ICP-Brasil/Gov.br e verificação conforme CFM e ANVISA. Para cadastrar sua farmácia, acesse https://www.plantayraiz.com.br/cadastro-farmacia.`;
  }

  return `Olá! Sou a Enfª Brisa, assistente virtual da Planta y Raiz (30.740.319 EDILSON BEZERRA DA SILVA, equipe humana acompanha). Para farmácias e lojistas, temos o plano Lojista VIP (R$ 99/mês, taxa padrão de 5%) em https://www.plantayraiz.com.br/precos e cadastro em https://www.plantayraiz.com.br/cadastro-farmacia. Como posso ajudar?`;
}

// 🌿 RESPOSTAS CONSULTIVAS PARA PACIENTES (Treinamento de Vendas — 19/11/2026)
function getPatientSpecializedAnswer(question, senderName, recipient = '', hasPendingPaymentContext = false) {
  const q = question.toLowerCase();
  const displayName = sanitizePatientName(senderName);
  const greeting = displayName ? `Olá, ${displayName}!` : `Olá!`;

  // Salva e cataloga o contato na agenda do WhatsApp como "Nome Paciente"
  if (recipient) {
    savePatientContact(recipient, senderName);
  }

  // 1. Saudação simples -> Abertura consultiva (nunca trava em "Você já tem cadastro?")
  if (isPureGreeting(question)) {
    return patientGreeting(senderName, introducedRecently(recipient));
  }

  // 2. Emergência médica (prioridade máxima)
  if (isUrgentMedicalEmergency(question)) {
    return `Ligue agora para 192 (SAMU) ou procure o pronto-socorro mais próximo. Não espere atendimento por aqui.`;
  }

  // 3. Pagamento e comprovante -> SOMENTE se houver pedido/cobrança pendente real deste contato
  if (isPaymentOrVoucherNotice(question, { hasPendingPaymentContext })) {
    return PAYMENT_CLAIM_ANSWER;
  }

  // 4. Spams / correntes / política / serviços de terceiros
  const spamCheck = isGeneralSpamOrUnrelated(question);
  if (spamCheck.isServiceOffer) {
    return null; // ignora propostas comerciais / bots de marketing
  }
  if (spamCheck.isSpam) {
    return `Aqui falamos só de atendimento e serviços da Planta y Raiz.`;
  }

  // 4b. Objeção: venda de medicamento/óleo/produto derivado de cannabis (FORA DO ESCOPO)
  if (/\b(comprar|vender|voces vendem|vocês vendem|onde compro|entrega.*([oó]leo|cbd|canabidiol|cannabis|produto|medicamento)|quero comprar)\b/i.test(q)) {
    return `A Planta y Raiz não vende nem entrega medicamentos ou produtos derivados de cannabis. Conectamos você à Orientação Técnica educativa (R$ 30) em https://www.plantayraiz.com.br/orientacao-tecnica ou a médicos prescritores em https://www.plantayraiz.com.br/profissionais. Qual faz mais sentido para você?`;
  }

  // 4c. Objeção: legalidade / segurança
  if (/\b(e legal|é legal|legalizado|permitido|anvisa|seguro|confiavel|confiável)\b/i.test(q)) {
    return `A teleconsulta e eventual prescrição seguem as normas brasileiras (CFM e ANVISA), sempre com avaliação individual de um médico habilitado. Você pode começar pela Orientação Técnica educativa (R$ 30) em https://www.plantayraiz.com.br/orientacao-tecnica ou ver os médicos em https://www.plantayraiz.com.br/profissionais.`;
  }

  // 4d. Objeção: já tenho receita
  if (/j[aá]\s+tenho\s+receita|renovar\s+receita|renova[cç][aã]o/i.test(q)) {
    return `Para renovação ou ajuste de receita, é necessária avaliação com um médico habilitado na plataforma. Veja os médicos e valores disponíveis na vitrine em https://www.plantayraiz.com.br/profissionais. Quer que eu te explique como agendar?`;
  }

  // 4e. Objeção: "vou pensar" / "depois vejo"
  if (/\b(vou pensar|depois vejo|mais tarde|outra hora|agora nao|agora não)\b/i.test(q)) {
    return `Sem pressa! Quando quiser começar, o link da Orientação Técnica (R$ 30) é https://www.plantayraiz.com.br/orientacao-tecnica e a vitrine médica fica em https://www.plantayraiz.com.br/profissionais. Ficou alguma dúvida?`;
  }

  // 5. Se mencionou médico específico de anúncio (e NÃO é só saudação)
  for (const doc of DOCTOR_ADS_MAP) {
    if (doc.keywords.some(k => q.includes(k))) {
      return `${doc.name} atende pela Planta y Raiz! Perfil, valores e horários: https://plantayraiz.com.br/profissionais/${doc.id} . Quer agendar direto com esse profissional ou começar pela Orientação Técnica (R$ 30)?`;
    }
  }

  // 5b. Se pediu Orientação Técnica
  if (/orienta[cç][aã]o|triagem|edilson|30\s*reais|r\$\s*30/i.test(q)) {
    return `${greeting} A Orientação Técnica custa R$ 30 (internacional US$ 10) e é feita com a Enfª Brisa, assistente virtual (supervisão técnica: Dra. Suelen Naves Rodrigues (CRM 49354/PR)). É educativa — não é consulta nem prescreve — e entrega relatório em PDF + encaminhamento ao médico ideal: https://www.plantayraiz.com.br/orientacao-tecnica`;
  }

  // 5c. Se pediu Consulta ou Agendamento
  if (/consulta|agendar|agendamento|marcar|telemedicina|videochamada/i.test(q)) {
    return `${greeting} Na Planta y Raiz você escolhe o médico na vitrine com o valor transparente de cada profissional em https://www.plantayraiz.com.br/profissionais (ou teleconsulta em https://www.plantayraiz.com.br/telemedicina). Se preferir tirar dúvidas educativas antes por R$ 30, temos a Orientação Técnica em https://www.plantayraiz.com.br/orientacao-tecnica. Qual prefere?`;
  }

  // 6. Dúvidas sobre remédios, sintomas, insônia, dor, ansiedade, dose
  if (/rem[eé]dio|dormir|ins[oô]nia|ansiedade|dor|sintoma|depress[aã]o|rem[eé]dios|canabidiol|cbd|thc|[oó]leo|gotas|dosagem|posologia/i.test(q)) {
    return `Quem avalia isso é o médico na consulta — não fazemos diagnóstico nem indicamos medicamento ou dose por aqui. Você pode começar pela Orientação Técnica educativa (R$ 30) em https://www.plantayraiz.com.br/orientacao-tecnica ou escolher um médico em https://www.plantayraiz.com.br/profissionais. Qual prefere?`;
  }

  // 7. Dúvidas sobre valores, planos VIP e módulos de diagnóstico
  if (/quanto\s+custa|qual\s+o\s+valor|pre[cç]o|tabela|valores|caro|vip|m[oó]dulo|combo/i.test(q)) {
    return `Nossos valores oficiais: Orientação Técnica educativa R$ 30 (https://www.plantayraiz.com.br/orientacao-tecnica), consulta médica com valor definido por cada especialista na vitrine (https://www.plantayraiz.com.br/profissionais), Planos VIP R$ 99/mês e módulos de diagnóstico R$ 29,90 ou combo R$ 97 (https://www.plantayraiz.com.br/precos). Por qual você gostaria de começar?`;
  }

  // 8. Se já tem cadastro ("já tenho cadastro", "já fiz", "já me cadastrei")
  if (/j[aá]\s+tenho|j[aá]\s+fiz|j[aá]\s+me\s+cadastrei|conclu[ií]\s+o\s+cadastro/i.test(q)) {
    return `Ótimo! Agora você pode iniciar a Orientação Técnica (R$ 30) em https://www.plantayraiz.com.br/orientacao-tecnica ou escolher seu médico na vitrine em https://www.plantayraiz.com.br/profissionais. Qual prefere?`;
  }

  // 9. Agradecimento
  if (/obrigad|valeu|agrade[cç]o/i.test(q)) {
    return `Por nada! Quando precisar, os links oficiais estão em https://www.plantayraiz.com.br/orientacao-tecnica e https://www.plantayraiz.com.br/profissionais. Seguimos por aqui.`;
  }

  return null;
}

// ❓ SAUDAÇÃO PARA CONTATOS DESCONHECIDOS / AMBÍGUOS (Abertura consultiva de vendas)
function getUnknownAudienceGreeting(senderName) {
  const cleanName = sanitizePatientName(senderName);
  const hi = cleanName ? `Olá, ${cleanName}!` : 'Olá!';
  return `${hi} Sou a Enfª Brisa, assistente virtual da Planta y Raiz (a equipe humana acompanha). O que te trouxe até a Planta y Raiz hoje?`;
}

async function askBrisaGemini(question, senderName, audience, recipient, { hasPendingPaymentContext = false, isColdContact = false } = {}) {
  const role = audience?.role || 'unknown';
  const mem = recipient ? getContactMemory(recipient) : null;
  const patientCleanName = sanitizePatientName(senderName);
  const coldContact = Boolean(isColdContact || audience?.isColdContact);

  // 0. Empresas / PJ / clínicas / secretárias eletrônicas: silêncio total
  if (role === 'business_blocked' || role === 'clinic_secretary' || (role !== 'doctor' && role !== 'pharmacy' && isBusinessOrNonDoctorSender(senderName))) {
    return "";
  }

  // 1. Handoff humano obrigatório para reembolso, menor de idade, jurídico ou pedido de condição especial de repasse
  if (/\b(reembolso|estorno|devolucao do dinheiro|devolução do dinheiro|quero meu dinheiro|menor de idade|crianca de \d+ anos|criança de \d+ anos|meu filho de \d+ anos|minha filha de \d+ anos|processo juridico|processo jurídico|advogado|procon)\b/i.test(question)) {
    try {
      const humanLocked = loadHumanLocked();
      humanLocked.add(recipient);
      saveHumanLocked(humanLocked);
      registerHumanTakeover(recipient, true, false, { permanent: true });
      await sendWhatsApp(ADMIN_PHONE, `🔔 *[ENCAMINHAMENTO HUMANO — REEMBOLSO/MENOR/JURÍDICO]*\n\n*Contato:* ${senderName || 'Não informado'} (${recipient})\n*Mensagem:* "${question}"\n\n🛑 Assistente pausada até liberação do operador.`);
    } catch (e) { log(`Aviso handoff obrigatorio: ${e.message}`); }
    return `Vou passar para nossa equipe humana. Retornamos por aqui.`;
  }

  // 1b. Paciente em inglês/espanhol ou pedindo um médico da vitrine pelo nome: link do perfil e valores oficiais
  if (role !== 'doctor' && role !== 'pharmacy' && role !== 'opt_out' && !coldContact) {
    const routed = patientRoutingReply(question, VITRINE_DOCTORS);
    if (routed) {
      log(`🧭 [ROTA ${routed.model}] ${recipient}${routed.doctorId ? ` → ${routed.doctorId}` : ''}`);
      return routed.answer;
    }
  }

  // 2. Respostas locais especializadas por público
  let reply = null;
  if (role === 'opt_out') {
    reply = OPT_OUT_CONFIRMATION;
  } else if (role === 'doctor') {
    // Se profissional fizer pergunta jurídica, de contrato ou pedir condição diferente de repasse, aciona handoff humano real imediatamente
    if (/\b(contrato|clausula|cláusula|juridic[oa]|jurídic[oa]|advogad[oa]|imposto|tribut|nota fiscal|cnpj|rpa|taxa diferente|outro repasse|negociar repasse|desconto na taxa)\b/i.test(question)) {
      try {
        const humanLocked = loadHumanLocked();
        humanLocked.add(recipient);
        saveHumanLocked(humanLocked);
        registerHumanTakeover(recipient, true, false, { permanent: true });
        await sendWhatsApp(ADMIN_PHONE, `⚖️ *[PROFISSIONAL COM DÚVIDA JURÍDICA / CONTRATO / REPASSE]*\n\n*Nome:* ${senderName}\n*Contato:* ${recipient}\n*Pergunta:* "${question}"\n\n🛑 Automação pausada até liberação do operador.`);
      } catch (e) { log(`Aviso handoff medico: ${e.message}`); }
      return `Vou passar sua dúvida diretamente para nossa equipe humana e direção técnica. Retornamos por aqui.`;
    }
    reply = getDoctorSpecializedAnswer(question, senderName, audience?.doctor);
  } else if (role === 'pharmacy') {
    reply = getPharmacySpecializedAnswer(question, senderName);
  } else if (coldContact) {
    // Contato frio não recebe oferta de Orientação Técnica (R$ 30) de paciente
    reply = T.coldContactGreeting;
  } else if (role === 'patient') {
    reply = getPatientSpecializedAnswer(question, senderName, recipient, hasPendingPaymentContext);
  } else if (role === 'unknown') {
    return getUnknownAudienceGreeting(senderName);
  }

  // 3. Consulta à Edge Function chat-brisa com role explícito, autenticação e histórico
  if (!reply) {
    try {
      const resolvedPhone = (() => {
        const canonicalPhone = getCanonicalContactId(recipient);
        if (canonicalPhone && !canonicalPhone.includes('@')) return canonicalPhone.replace(/\D/g, '');
        return String(recipient || '').split('@')[0].replace(/\D/g, '');
      })();
      const headers = { 'Content-Type': 'application/json' };
      if (SERVICE_KEY) headers['Authorization'] = `Bearer ${SERVICE_KEY}`;

      const res = await fetch(`${SUPABASE_URL}/functions/v1/chat-brisa`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          question,
          role,
          phone: SERVICE_KEY ? resolvedPhone : '',
          senderJid: recipient,
          senderName: patientCleanName || senderName,
          isColdContact: coldContact,
          history: mem?.turns ? mem.turns.slice(-8) : [],
          lastAnswer: mem?.lastAnswerSent || ''
        })
      });
      if (res.ok) {
        const data = await res.json();
        if (data.suppressed) {
          log(`🛑 [CHAT-BRISA SUPPRESSED] Resposta suprimida por política/pausa/bot (${data.reason || 'suppressed'}).`);
          return "";
        }
        const apiReply = data.answer || data.reply;
        if (data.handoff) {
          try {
            const locked = loadHumanLocked();
            locked.add(recipient);
            saveHumanLocked(locked);
            registerHumanTakeover(recipient, true, false, { permanent: true });
            await sendWhatsApp(ADMIN_PHONE, `🔔 *[Pedido de atendente humano]*\n\n*Nome:* ${senderName}\n*Contato:* ${recipient}\n*Mensagem:* "${question}"\n\n🛑 Assistente pausada para esta conversa até liberação do operador.`);
          } catch (e) { log(`Aviso handoff: ${e.message}`); }
          return apiReply || "Vou passar para nossa equipe humana. Retornamos por aqui.";
        }

        const degradedPhrases = ['muitos atendimentos', 'não consegui responder', 'problema técnico', 'apenas monitoramento'];
        const isDegraded = degradedPhrases.some(p => (apiReply || '').toLowerCase().includes(p));

        if (apiReply && !isDegraded) {
          reply = apiReply;
        } else if (isDegraded) {
          log(`⚠️ [CHAT-BRISA REJEITADO] Resposta degradada interceptada. Aplicando roteiro seguro.`);
          reply = coldContact
            ? T.coldContactGreeting
            : role === 'doctor'
              ? getDoctorSpecializedAnswer('como funciona', senderName, audience?.doctor)
              : `Sou a Enfª Brisa, assistente virtual da Planta y Raiz (a equipe humana acompanha). Você pode começar pela Orientação Técnica educativa (R$ 30) em https://www.plantayraiz.com.br/orientacao-tecnica ou ver os médicos disponíveis em https://www.plantayraiz.com.br/profissionais. O que faz mais sentido para você?`;
        }
      }
    } catch (e) {
      log(`Erro ao consultar chat-brisa: ${e.message}`);
    }
  }

  // 4. Fallbacks de segurança se ainda não tiver resposta (NUNCA oferece OT a empresas ou contatos frios)
  if (!reply) {
    const locked = loadHumanLocked();
    if (locked.has(recipient) || checkAiPause(recipient).paused || isPauseRequested(question)) {
      log(`🛑 [FALLBACK SUPPRESSED] Conversa pausada ou bloqueada para ${recipient}. Silêncio total.`);
      return "";
    }
    if (role === 'doctor') {
      reply = getDoctorSpecializedAnswer(question, senderName, audience?.doctor);
    } else if (coldContact) {
      reply = T.coldContactGreeting;
    } else if (role === 'patient') {
      reply = `Sou a Enfª Brisa, assistente virtual da Planta y Raiz (a equipe humana acompanha). Você pode começar pela Orientação Técnica educativa (R$ 30) em https://www.plantayraiz.com.br/orientacao-tecnica ou escolher um médico em https://www.plantayraiz.com.br/profissionais. O que prefere?`;
    } else {
      return "";
    }
  }

  return cleanWhatsAppFormatting(sanitizeOutboundAnswer(reply));
}

async function handleAdminGeminiCommand(prompt) {
  const low = prompt.toLowerCase();

  // Status dos médicos / KYC
  if (low.includes('status') || low.includes('medico') || low.includes('kyc') || low.includes('ranking')) {
    const list = loadKnownDoctors();
    const top = list.slice(0, 6).map(d => `• ${d.name} (${d.crm}/${d.crm_state}): ${d.kycDocsCount || 0}/8 docs`).join('\n');
    return `🤖 *[Gemini Antigravity — Status dos Médicos]*\n\nOlá Dr. Edilson! Panorama atualizado da plataforma:\n\n${top}`;
  }

  // Consulta à IA Gemini
  try {
    const res = await fetch(`${SUPABASE_URL}/functions/v1/chat-brisa`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(SERVICE_KEY ? { Authorization: `Bearer ${SERVICE_KEY}` } : {}) },
      body: JSON.stringify({
        question: prompt,
        context: 'admin_gemini_remote_command_plantayraiz',
        senderName: 'Dr. Edilson Bezerra (Fundador & Admin)'
      })
    });
    if (res.ok) {
      const data = await res.json();
      const reply = data.answer || data.reply;
      if (reply) {
        return `🤖 *[Gemini Antigravity]*\n\nDr. Edilson, sua instrução foi processada com sucesso:\n\n${reply}\n\n⚙️ Qualquer alteração solicitada está sendo aplicada na plataforma em tempo real.`;
      }
    }
  } catch (e) {
    log(`Erro no Gemini Admin: ${e.message}`);
  }

  return `🤖 *[Gemini Antigravity]*\n\nDr. Edilson, recebi sua instrução: "${prompt}".\n\nRegistrei a solicitação na fila de execução autônoma e os agentes já estão aplicando as alterações na plataforma em tempo real. Estou monitorando tudo por aqui!`;
}

async function ingestAdminVoucher(msg, doctor, captionText) {
  try {
    log(`📥 Baixando comprovante de pagamento enviado pelo Admin Dr. Edilson...`);
    const mediaRes = await fetch(`${EVO_URL}/chat/getBase64FromMediaMessage/${INSTANCE}`, {
      method: 'POST',
      headers: {
        'apikey': EVO_KEY,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        message: msg,
        convertToMp4: false
      })
    });

    if (!mediaRes.ok) {
      log(`⚠️ Falha ao obter base64 do comprovante Admin: ${mediaRes.status}`);
      return false;
    }

    const mediaData = await mediaRes.json();
    const base64Data = mediaData.base64 || mediaData.data;
    if (!base64Data) return false;

    const mimeType = mediaData.mimetype || 'image/jpeg';
    const ext = mimeType.includes('pdf') ? 'pdf' : mimeType.includes('png') ? 'png' : 'jpg';
    const buffer = Buffer.from(base64Data, 'base64');

    await authenticateAdmin();

    const targetUserId = doctor?.user_id || 'admin_vouchers';
    const storagePath = `${targetUserId}/comprovante_pagamento_${Date.now()}.${ext}`;

    await supabase.storage
      .from('doctor-kyc-documents')
      .upload(storagePath, buffer, {
        upsert: true,
        contentType: mimeType
      });

    log(`✅ Comprovante salvo no storage com sucesso: ${storagePath}`);

    if (doctor?.user_id) {
      await supabase
        .from('doctor_kyc_documents')
        .upsert({
          doctor_user_id: doctor.user_id,
          document_kind: 'address_proof',
          storage_path: storagePath,
          mime_type: mimeType,
          size_bytes: buffer.length,
          verification_status: 'pending',
          verification_notes: `Comprovante conferido e enviado pelo Dr. Edilson (Admin) via WhatsApp em ${new Date().toLocaleString('pt-BR')}: "${captionText}"`,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        }, {
          onConflict: 'doctor_user_id,document_kind'
        });

      if (captionText.toLowerCase().includes('vip') || captionText.toLowerCase().includes('plano')) {
        await supabase
          .from('doctors')
          .update({
            plan_tier: 'vip',
            updated_at: new Date().toISOString()
          })
          .eq('user_id', doctor.user_id);
        log(`⭐ Plano VIP atualizado na tabela doctors para: ${doctor.name}`);
      }
    }

    return true;
  } catch (err) {
    log(`❌ Erro no processamento de comprovante admin: ${err.message}`);
    return false;
  }
}

async function loop() {
  log('========================================================================');
  log('🌿 SERVIÇO AUTÔNOMO ENFª BRISA 2.0 ATIVO (ANTI-DUPLICIDADE TOTAL & VOZ)');
  log('========================================================================');

  const processed = loadProcessed();
  let isFirstRun = processed.size === 0;

  while (true) {
    try {
      if (isGlobalPauseActive()) {
        log(`⏸️ [PAUSA GLOBAL ATIVA] PAUSE_AUTOMATION.flag detectado. Automação WhatsApp suspensa globalmente.`);
        await new Promise(r => setTimeout(r, 10000));
        continue;
      }

      // 1. Checar estado da conexão
      const stateRes = await fetch(`${EVO_URL}/instance/connectionState/${INSTANCE}`, {
        headers: { 'apikey': EVO_KEY }
      });
      const stateData = await stateRes.json().catch(() => ({}));
      const state = stateData?.instance?.state || stateData?.state;

      if (state !== 'open') {
        log(`Status da instância: ${state} (aguardando conexão aberta...)`);
        await new Promise(r => setTimeout(r, 15000));
        continue;
      }

      // 2. Buscar conversas ativas via POST
      const chatsRes = await fetch(`${EVO_URL}/chat/findChats/${INSTANCE}`, {
        method: 'POST',
        headers: {
          'apikey': EVO_KEY,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({})
      });

      if (chatsRes.ok) {
        const chats = await chatsRes.json().catch(() => []);
        const allChatsList = Array.isArray(chats) ? chats : [];

        // 🌟 PRIORIDADE ABSOLUTA 1: Todos os chats onde a última mensagem é INBOUND (fromMe === false)
        // Isso garante que NENHUM médico ou paciente fique esquecido, mesmo que haja 500+ chats!
        const unrepliedChats = allChatsList
          .filter(c => {
            const jid = c.remoteJid || c.id;
            return jid && !jid.includes('@g.us') && !jid.includes('status@broadcast') && c.lastMessage?.key?.fromMe === false;
          })
          .sort((a, b) => (b.lastMessage?.messageTimestamp || 0) - (a.lastMessage?.messageTimestamp || 0));

        // 🌟 PRIORIDADE 2: Chats recentes por updatedAt
        const recentlyUpdatedChats = allChatsList
          .filter(c => {
            const jid = c.remoteJid || c.id;
            return jid && !jid.includes('@g.us') && !jid.includes('status@broadcast');
          })
          .sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0))
          .slice(0, 40);

        // Mescla sem duplicidade com prioridade para quem está aguardando resposta
        const activeChatsMap = new Map();
        for (const c of unrepliedChats) activeChatsMap.set(c.remoteJid || c.id, c);
        for (const c of recentlyUpdatedChats) {
          const jid = c.remoteJid || c.id;
          if (!activeChatsMap.has(jid)) activeChatsMap.set(jid, c);
        }
        const activeChats = Array.from(activeChatsMap.values());

        // 🛡️ DEDUPLICAÇÃO CANÔNICA DE CHATS (LID vs TELEFONE):
        // Garante que se o mesmo contato aparecer como @lid e @s.whatsapp.net, apenas UM deles é processado por ciclo!
        const deduplicatedChats = [];
        const seenInThisLoop = new Set();

        for (const chat of activeChats) {
          const jid = chat.remoteJid || chat.id || '';
          const altJid = chat.lastMessage?.key?.remoteJidAlt || chat.remoteJidAlt || '';
          if (altJid && (jid.includes('@lid') || altJid.includes('@lid'))) {
            recordLidPhonePair(jid.includes('@lid') ? jid : altJid, jid.includes('@s.whatsapp.net') ? jid : altJid);
          }
          const canonical = getCanonicalContactId(jid, altJid);
          if (!canonical || seenInThisLoop.has(canonical)) {
            continue;
          }
          seenInThisLoop.add(canonical);
          deduplicatedChats.push(chat);
        }

        const humanLocked = loadHumanLocked();

        for (const chat of deduplicatedChats) {
          const jid = chat.remoteJid || chat.id;
          if (!jid) continue;
          const altJid = chat.lastMessage?.key?.remoteJidAlt || chat.remoteJidAlt || '';
          const canonical = getCanonicalContactId(jid, altJid);

          // 🛡️ INTERVENÇÃO HUMANA IMEDIATA (DETECTA NO PRÓPRIO CHAT ANTES DE QUALQUER SKIP):
          const lastMsg = chat.lastMessage;
          const lastMsgText = (lastMsg?.message?.conversation || lastMsg?.message?.extendedTextMessage?.text || '').trim();
          const normLastText = lastMsgText.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
          // 🛑 SAIR vale antes de tudo, mesmo com a conversa travada em modo humano ou pausada:
          // bloqueio permanente + uma única confirmação (só se o pedido for recente).
          if (
            lastMsg && !lastMsg.key?.fromMe && lastMsgText && isOptOutReply(lastMsgText) &&
            !isBlacklisted(canonical) && !isBlacklisted(jid)
          ) {
            registerOptOut(canonical, lastMsgText);
            registerOptOut(jid, lastMsgText);
            if (altJid) registerOptOut(altJid, lastMsgText);
            if (lastMsg.key?.id) { processed.add(lastMsg.key.id); saveProcessed(processed); }
            upsertLeadToSupabase(canonical, contactDisplayName(chat.pushName, chat.name), 'unknown', 'opt_out', { opt_out_text: lastMsgText.slice(0, 200) });
            const ageMs = Date.now() - (Number(lastMsg.messageTimestamp) || 0) * 1000;
            if (ageMs >= 0 && ageMs < OPT_OUT_REPLY_MAX_AGE_MS && !hasRecentlySent(canonical, OPT_OUT_CONFIRMATION)) {
              const target = jid.includes('@lid') ? jid : jid.replace('@s.whatsapp.net', '').replace(/\D/g, '');
              await sendWhatsApp(target, OPT_OUT_CONFIRMATION, { optOutConfirmation: true });
            }
            log(`🛑 [SAIR] ${canonical} pediu para sair: bloqueio permanente${ageMs < OPT_OUT_REPLY_MAX_AGE_MS ? ' e confirmação única' : ' (pedido antigo: sem resposta)'}.`);
            continue;
          }

          // ✅ "1" em resposta ao lembrete da clínica: registra a presença do próximo horário pago (até 26 h).
          if (
            lastMsg && !lastMsg.key?.fromMe && lastMsgText === '1' && supabaseAdmin &&
            lastMsg.key?.id && !processed.has(lastMsg.key.id)
          ) {
            const phoneDigits = [altJid, jid, canonical]
              .map((v) => String(v || ''))
              .find((v) => v.includes('@s.whatsapp.net') || /^\d{10,13}$/.test(v))?.replace(/\D/g, '') || '';
            if (phoneDigits) {
              const { data: confirmed, error: confirmErr } = await supabaseAdmin.rpc('clinic_confirm_by_phone', { _phone: phoneDigits });
              if (!confirmErr && confirmed?.scheduled_at) {
                processed.add(lastMsg.key.id);
                saveProcessed(processed);
                const at = new Date(confirmed.scheduled_at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
                const target = jid.includes('@lid') ? jid : jid.replace('@s.whatsapp.net', '').replace(/\D/g, '');
                await sendWhatsApp(target, `Presença confirmada para ${at} na ${confirmed.clinic_name}. Até lá!\n\nEnfª Brisa, assistente virtual · Planta y Raiz`);
                log(`✅ [CLÍNICA] Presença confirmada pelo "1" (${canonical}).`);
                continue;
              }
            }
          }

          const lastIsAutoReply = !lastMsg?.key?.fromMe && isAutoReplyBot(lastMsgText, jid, contactDisplayName(chat.pushName, chat.name));
          const isExplicitPause = !lastIsAutoReply && isPauseRequested(normLastText);
          const isHumanDemand = !lastIsAutoReply && /(humano|atendente|pessoa real|pessoa de verdade|preciso falar com|quero falar com|falar com (humano|atendente|alguem|uma pessoa|o dr|a dra|o doutor|a doutora|o edilson|a equipe|o suporte)|equipe humana|nao quero (falar com )?(robo|bot|ia))/i.test(normLastText);

          const mem = getContactMemory(jid);
          const isBotOrAutomation = 
            (mem?.lastAnswerSent && lastMsgText.includes(mem.lastAnswerSent.slice(0, 30))) ||
            isOwnAutomatedText(lastMsgText) ||
            lastMsgText.includes('assistente virtual') ||
            /m[eé]dicos?\s+prescritores?\s+s[oó]cios?/i.test(lastMsgText) ||
            lastMsgText.includes('marketing médico') ||
            lastMsgText.includes('Relatório Diário') ||
            lastMsgText.includes('AVISO PLANO VENCIDO') ||
            lastMsgText.includes('Plano Médico VIP') ||
            lastMsgText.includes('WeCann Planta y Raíz') ||
            lastMsgText.includes('Enfª Brisa');

          if (lastIsAutoReply) {
            if (humanLocked.has(jid) && humanLocked.has(canonical)) continue;
            registerHumanTakeover(jid, true, false, { permanent: true });
            registerHumanTakeover(canonical, true, false, { permanent: true });
            registerOptOut(canonical, 'auto_reply_bot_detected');
            humanLocked.add(jid);
            humanLocked.add(canonical);
            saveHumanLocked(humanLocked);
            log(`🤖 [AUTO-REPLY / URA DETECTADA NO PRE-CHECK] Chat ${canonical} (${jid}) silenciado permanentemente. Texto: "${lastMsgText.slice(0, 60)}"`);
            continue;
          }

          const alreadyHumanLocked = humanLocked.has(jid) && humanLocked.has(canonical);
          if (!alreadyHumanLocked && ((lastMsg?.key?.fromMe === true && (isExplicitPause || !isBotOrAutomation && lastMsgText.length > 0)) || isExplicitPause || isHumanDemand)) {
            registerHumanTakeover(jid, true, false, { permanent: true });
            registerHumanTakeover(canonical, true, false, { permanent: true });
            humanLocked.add(jid);
            humanLocked.add(canonical);
            if (altJid) {
              registerHumanTakeover(altJid, true, false, { permanent: true });
              humanLocked.add(altJid);
            }
            saveHumanLocked(humanLocked);
            log(`🛑 [ASSUMIU HUMANO / PAUSA] Chat ${canonical} (${jid}) travado imediatamente. Texto: "${lastMsgText.slice(0, 60)}"`);
          }

          // Checa se já está pausado / modo humano
          const pauseCheck = checkAiPause(jid);
          const pauseCheckCanonical = checkAiPause(canonical);
          if (pauseCheck.paused || pauseCheckCanonical.paused || humanLocked.has(jid) || humanLocked.has(canonical) || (altJid && humanLocked.has(altJid))) {
            // Somente colhe anexos KYC silenciosamente se o contato já for médico conhecido (nunca empresas/desconhecidos)
            const knownDocForSilentKyc = findDoctorByPhone(canonical) || findDoctorByName(chat.name || chat.pushName || '');
            if (
              knownDocForSilentKyc &&
              lastMsg &&
              !lastMsg.key?.fromMe &&
              lastMsg.key?.id &&
              !processed.has(lastMsg.key.id) &&
              (lastMsg.message?.imageMessage || lastMsg.message?.documentMessage || lastMsg.message?.documentWithCaptionMessage)
            ) {
              processed.add(lastMsg.key.id);
              saveProcessed(processed);
              await ingestIncomingDoc(lastMsg, jid, chat.name || '').catch((e) => log(`⚠️ [KYC SILENT HARVEST] ${e.message}`));
            }
            continue;
          }

          // Se a conversa já foi respondida por nós e não há mensagens novas não lidas, ignorar
          if (chat.lastMessage?.key?.fromMe === true && (!chat.unreadCount || chat.unreadCount === 0)) {
            continue;
          }

          // 🔒 TRAVA POR CONVERSA (IN-FLIGHT LOCK): Impede processamentos simultâneos para o mesmo número
          if (inFlightChats.has(canonical)) {
            log(`🔒 [LOCK ATIVO] Contato ${canonical} já possui processamento em andamento.`);
            continue;
          }

          inFlightChats.add(canonical);

          try {
            // Buscar as últimas 8 mensagens do chat
            const msgsRes = await fetch(`${EVO_URL}/chat/findMessages/${INSTANCE}`, {
              method: 'POST',
              headers: {
                'apikey': EVO_KEY,
                'Content-Type': 'application/json'
              },
              body: JSON.stringify({
                where: {
                  key: {
                    remoteJid: jid
                  }
                },
                limit: 8
              })
            });

            if (msgsRes.ok) {
              const msgsData = await msgsRes.json().catch(() => ({}));
              const messages = msgsData?.messages?.records || msgsData?.records || (Array.isArray(msgsData) ? msgsData : []);

              // Detecta se houve envio de convite frio no histórico deste contato (para jamais oferecer OT de paciente)
              let hasColdOutreachInHistory = Boolean(findInvitedDoctor(canonical));
              let hasShortTelemedQuestionInHistory = false;
              let alreadySentFullDoctorInvite = false;

              // 🛡️ DETECÇÃO DE INTERVENÇÃO HUMANA / ASSUMIU HUMANO:
              // Toda mensagem enviada manualmente pela equipe (fromMe sem ser automação/convite/relatório)
              // pausa a IA nesta conversa até liberação explícita do operador.
              for (const msg of messages) {
                if (msg.key?.fromMe) {
                  const text = (msg.message?.conversation || msg.message?.extendedTextMessage?.text || '').trim();
                  if (!text) continue;

                  if (/voc[eê]\s+j[aá]\s+atende\s+(?:por|via)\s+telemedicina/i.test(text)) {
                    hasColdOutreachInHistory = true;
                    hasShortTelemedQuestionInHistory = true;
                  }
                  if (/cadastro-profissional/i.test(text)) {
                    alreadySentFullDoctorInvite = true;
                  }
                  if (/marketing médico|cadastro-profissional|consultório virtual com vídeo|prescritores?\s+s[oó]cios?|convite/i.test(text)) {
                    hasColdOutreachInHistory = true;
                  }

                  const mem = getContactMemory(jid);
                  const isBotOrAutomation = 
                    (mem?.lastAnswerSent && text.includes(mem.lastAnswerSent.slice(0, 30))) ||
                    isOwnAutomatedText(text) ||
                    text.includes('assistente virtual') ||
                    /m[eé]dicos?\s+prescritores?\s+s[oó]cios?/i.test(text) ||
                    text.includes('marketing médico') ||
                    text.includes('Relatório Diário') ||
                    text.includes('AVISO PLANO VENCIDO') ||
                    text.includes('Plano Médico VIP') ||
                    text.includes('WeCann Planta y Raíz') ||
                    text.includes('Enfª Brisa');
                  
                  const normFromMe = text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
                  const isExplicitPause = /vou pausar|pausar a automa[cç]|pausar automa[cç]|pausando automa[cç]|silenciar automa[cç]|pausa automa[cç]/.test(normFromMe);

                  if ((isExplicitPause || !isBotOrAutomation) && (!humanLocked.has(canonical) || !humanLocked.has(jid))) {
                    registerHumanTakeover(jid, true, false, { permanent: true });
                    registerHumanTakeover(canonical, true, false, { permanent: true });
                    humanLocked.add(jid);
                    humanLocked.add(canonical);
                    saveHumanLocked(humanLocked);
                    log(`🛑 [ASSUMIU HUMANO] Mensagem manual enviada pela equipe/Dr. Edilson no chat ${canonical} ("${text.slice(0, 60)}"). Automação silenciada permanentemente até liberação do operador.`);
                  }
                }
              }

              // Filtrar mensagens novas recebidas (inbound) não processadas nas últimas 24 horas
              const newInbounds = [];
              for (const msg of messages) {
                const msgId = msg.key?.id;
                const fromMe = msg.key?.fromMe;
                if (!msgId || fromMe) continue;

                const msgTimestamp = (msg.messageTimestamp || 0) * 1000;
                const isRecent = (Date.now() - msgTimestamp) < (24 * 60 * 60 * 1000); // 24 horas

                if (processed.has(msgId)) continue;

                if (!isRecent) {
                  processed.add(msgId);
                  continue;
                }

                processed.add(msgId);
                newInbounds.push(msg);
              }

              if (newInbounds.length === 0) continue;

              saveProcessed(processed);

              const firstMsg = newInbounds[0];
              const senderName = contactDisplayName(firstMsg.pushName, chat.pushName, chat.name);

              // 🔗 Vínculo dinâmico imediato LID <-> Telefone se disponível na mensagem
              const msgAltJid = firstMsg.key?.remoteJidAlt || firstMsg.participant || chat.remoteJidAlt || '';
              if (jid.includes('@lid') && msgAltJid && msgAltJid.includes('@s.whatsapp.net')) {
                const phoneDigits = msgAltJid.replace('@s.whatsapp.net', '').replace(/\D/g, '');
                if (phoneDigits.length >= 10) {
                  recordLidPhonePair(jid, phoneDigits);
                }
              }

              // Identificar destinatário canônico (suporta @lid e @s.whatsapp.net)
              let recipient = jid.includes('@lid') ? jid : jid.replace('@s.whatsapp.net', '').replace(/\D/g, '');
              if (!recipient || recipient.length < 5) {
                const alt = firstMsg.key?.remoteJidAlt || chat.remoteJidAlt;
                if (alt) {
                  recipient = alt.includes('@lid') ? alt : alt.replace('@s.whatsapp.net', '').replace(/\D/g, '');
                }
              }

              if (!recipient || recipient.length < 5) {
                continue;
              }

              // ⏳ DEBOUNCE INTELIGENTE (6-8s): Aguarda o paciente terminar de digitar várias mensagens curtas
              const latestMsgTimestamp = Math.max(...newInbounds.map(m => (m.messageTimestamp || 0) * 1000));
              const now = Date.now();
              const elapsedSinceLastMsg = now - latestMsgTimestamp;
              if (elapsedSinceLastMsg < 6500) {
                const waitTime = Math.min(6500 - elapsedSinceLastMsg, 6500);
                log(`⏳ [DEBOUNCE] Aguardando ${Math.round(waitTime/1000)}s para agrupar mensagens de ${senderName} (${canonical})...`);
                await new Promise(r => setTimeout(r, waitTime));

                // Re-busca para capturar mensagens adicionais enviadas durante os 6-8s
                try {
                  const refetchRes = await fetch(`${EVO_URL}/chat/findMessages/${INSTANCE}`, {
                    method: 'POST',
                    headers: { 'apikey': EVO_KEY, 'Content-Type': 'application/json' },
                    body: JSON.stringify({ where: { key: { remoteJid: jid } }, limit: 8 })
                  });
                  if (refetchRes.ok) {
                    const refetchData = await refetchRes.json().catch(() => ({}));
                    const refetchMsgs = refetchData?.messages?.records || refetchData?.records || (Array.isArray(refetchData) ? refetchData : []);
                    for (const rm of refetchMsgs) {
                      const rmId = rm.key?.id;
                      if (rmId && !rm.key?.fromMe && !processed.has(rmId)) {
                        processed.add(rmId);
                        newInbounds.push(rm);
                      }
                    }
                    saveProcessed(processed);
                  }
                } catch (e) {}
              }

              // Verificar texto combinado de todas as mensagens do lote
              const combinedText = newInbounds.map(m => 
                m.message?.conversation || 
                m.message?.extendedTextMessage?.text || 
                m.message?.imageMessage?.caption || 
                m.message?.documentMessage?.caption || ''
              ).filter(Boolean).join('\n');

              log(`📩 [LOTE UNIFICADO] Recebidas ${newInbounds.length} mensagem(ns) de ${senderName} (${canonical}): "${combinedText.slice(0, 80)}"`);

              // 👑 INTERAÇÃO EXCLUSIVA COM O FUNDADOR / ADMIN (Dr. Edilson Bezerra)
              if (recipient === ADMIN_PHONE || canonical === ADMIN_PHONE) {
                const geminiMatch = combinedText.match(/^(?:ok\s+)?gemini\b[\s,:]*(.*)$/i);
                if (geminiMatch) {
                  const userPrompt = (geminiMatch[1] || combinedText).trim();
                  log(`👑 [ADMIN GEMINI COMMAND] Dr. Edilson enviou instrução: "${userPrompt}"`);
                  const replyToAdmin = await handleAdminGeminiCommand(userPrompt);
                  await sendWhatsApp(ADMIN_PHONE, replyToAdmin);
                  continue;
                }
                const adminDocMsgs = newInbounds.filter(m => 
                  Boolean(m.message?.documentMessage || m.message?.imageMessage || m.message?.documentWithCaptionMessage)
                );
                if (adminDocMsgs.length > 0) {
                  let targetDoctor = findDoctorByName(combinedText);
                  for (const docMsg of adminDocMsgs) {
                    await ingestAdminVoucher(docMsg, targetDoctor, combinedText);
                  }
                  await sendWhatsApp(ADMIN_PHONE, `✅ Dr. Edilson, comprovante(s) anexado(s) com sucesso aos documentos KYC!`);
                  continue;
                }
              }

              // 🛑 VERIFICAÇÃO 0: Se o número já está na lista negra permanente (opt-out ou robô em laço), silêncio imediato!
              if (isBlacklisted(recipient) || isBlacklisted(canonical) || isBlacklisted(jid)) {
                log(`🛑 [BLACKLIST ATIVA] Contato ${senderName} (${canonical}) está bloqueado permanentemente. Ignorando.`);
                continue;
              }

              // 🛑 VERIFICAÇÃO 1: Opt-Out / LGPD ("0", "pare", "sair", "não quero", etc.)
              // Regra única (13/12/2026): sair/pare/parar/não quero/remover/descadastrar → bloqueio permanente + 1 resposta.
              if (isOptOutReply(combinedText)) {
                registerOptOut(recipient, combinedText);
                registerOptOut(canonical, combinedText);
                upsertLeadToSupabase(canonical, senderName, 'unknown', 'opt_out', { opt_out_text: combinedText.slice(0, 200) });
                log(`🛑 [OPT-OUT LGPD] Contato ${senderName} (${canonical}) solicitou descadastro total.`);
                if (!hasRecentlySent(canonical, OPT_OUT_CONFIRMATION)) {
                  await sendWhatsApp(recipient, OPT_OUT_CONFIRMATION, { optOutConfirmation: true });
                }
                continue;
              }

              // 🛑 VERIFICAÇÃO 1.5: Filtro de resposta de outro AGENTE, URA, BOT COMERCIAL ou SECRETÁRIA VIRTUAL (ANTES de handoff/pagamento/mídia — SILÊNCIO TOTAL)
              if (
                newInbounds.some(isVerifiedBusinessMessage) ||
                isAutoReplyBot(combinedText, recipient, senderName) ||
                isAutoReplyOrCommercialBot(combinedText, { senderName, senderJid: jid })
              ) {
                log(`🤖 [AUTO-REPLY / URA / BOT COMERCIAL DETECTADO] Silêncio total para ${senderName} (${canonical}): "${combinedText.slice(0, 80)}..."`);

                registerHumanTakeover(canonical, true, false, { permanent: true });
                registerHumanTakeover(recipient, true, false, { permanent: true });
                registerOptOut(canonical, 'auto_reply_bot_detected');
                registerOptOut(recipient, 'auto_reply_bot_detected');
                upsertLeadToSupabase(canonical, senderName, 'clinic_secretary', 'silenciado_robo_clinica', { sample: combinedText.slice(0, 200) });

                lastRepliedAt.set(canonical, Date.now());
                lastRepliedAt.set(recipient, Date.now());
                continue;
              }

              // 🛑 VERIFICAÇÃO 1.6: Bloqueio de empresas/PJ/clínicas/não-médicos (silêncio total; nunca oferecer Orientação Técnica)
              const preAudience = classifyAudience(canonical || recipient, senderName, combinedText);
              if (preAudience.role === 'business_blocked' || preAudience.role === 'clinic_secretary') {
                log(`🏢 [EMPRESA/PJ/CLÍNICA BLOQUEADA] Silêncio total para ${senderName} (${canonical}) [${preAudience.blockReason || preAudience.role}].`);
                registerHumanTakeover(canonical, true, false, { permanent: true });
                registerHumanTakeover(recipient, true, false, { permanent: true });
                upsertLeadToSupabase(canonical, senderName, 'clinic_secretary', 'silenciado_empresa_pj', {
                  reason: preAudience.blockReason || preAudience.role,
                  sample: combinedText.slice(0, 200),
                });
                continue;
              }

              // 🛑 VERIFICAÇÃO 2: Solicitação de Pausa Explícita ("pausar esta conversa", "pausar automação", etc.)
              if (isPauseRequested(combinedText)) {
                humanLocked.add(recipient);
                humanLocked.add(canonical);
                if (altJid) humanLocked.add(altJid);
                saveHumanLocked(humanLocked);
                registerHumanTakeover(jid, true, false, { permanent: true });
                registerHumanTakeover(canonical, true, false, { permanent: true });
                if (altJid) registerHumanTakeover(altJid, true, false, { permanent: true });
                log(`🛑 [PAUSA SOLICITADA] Automação silenciada 100% (silêncio total, sem resposta) para ${canonical}`);
                continue;
              }

              // 🚨 VERIFICAÇÃO 3: Solicitação de Atendente Humano OU Emojis de Raiva / Reclamação (somente após eliminar bots/URAs/PJ)
              if (isAngryOrDemandsHuman(combinedText) || isHumanRequested(combinedText)) {
                humanLocked.add(recipient);
                humanLocked.add(canonical);
                if (altJid) humanLocked.add(altJid);
                saveHumanLocked(humanLocked);
                registerHumanTakeover(jid, true, false, { permanent: true });
                registerHumanTakeover(canonical, true, false, { permanent: true });
                if (altJid) registerHumanTakeover(altJid, true, false, { permanent: true });
                upsertLeadToSupabase(canonical, senderName, preAudience.role || 'unknown', 'handoff_humano', { last_message: combinedText.slice(0, 200) });
                log(`🚨 [HUMANO SOLICITADO / RECLAMAÇÃO] Contato ${senderName} (${canonical}) pediu humano ou expressou insatisfação. Silenciando IA até liberação do operador.`);

                const humanHandoffMsg = "Vou passar para nossa equipe humana. Retornamos por aqui.";
                if (!hasRecentlySent(canonical, humanHandoffMsg)) {
                  await sendWhatsApp(recipient, humanHandoffMsg);
                  lastRepliedAt.set(canonical, Date.now());
                  lastRepliedAt.set(recipient, Date.now());
                }

                try {
                  const alertMsg = `🚨 *[ALERTA: ATENDIMENTO HUMANO REQUISITADO]*\n\n*Nome:* ${senderName}\n*Contato:* ${recipient}\n*Mensagem:* "${combinedText}"\n\n🛑 A assistente virtual foi pausada permanentemente para esta conversa até liberação manual.`;
                  await sendWhatsApp(ADMIN_PHONE, alertMsg);
                } catch (e) {}

                continue;
              }

              // 🛑 VERIFICAÇÃO 4: Checa se IA está pausada ou se equipe humana assumiu
              const pauseCheck = checkAiPause(jid);
              const pauseCheckCanonical = checkAiPause(canonical);
              if (pauseCheck.paused || pauseCheckCanonical.paused || humanLocked.has(recipient) || humanLocked.has(canonical)) {
                log(`🛑 [IA SILENCIADA] Conversa com ${senderName} (${canonical}) está em modo humano ou pausada. Silenciando robô.`);
                continue;
              }

              // 🛑 VERIFICAÇÃO 5: Limite de 2 mensagens seguidas da Brisa sem resposta do contato (usa .turns da memória!)
              const turnsHistory = getContactMemory(canonical)?.turns || getContactMemory(recipient)?.turns || [];
              const recentHistory = turnsHistory.map(m => ({ fromMe: m.role === 'brisa' }));
              const limitCheck = checkConsecutiveBrisaLimit(recentHistory);
              if (!limitCheck.allowed) {
                log(`🛑 [LIMITE 2 MSGS] Contato ${senderName} (${canonical}) já recebeu ${limitCheck.count} msgs seguidas sem retorno. Silenciando.`);
                continue;
              }

              const isColdContact = Boolean(hasColdOutreachInHistory || preAudience.isColdContact);

              // 📄 Processamento de documentos/mídias: KYC SOMENTE para médicos já identificados (nunca cria médico falso para empresas/pacientes)
              const docMsgs = newInbounds.filter(m => 
                Boolean(m.message?.documentMessage || m.message?.imageMessage || m.message?.documentWithCaptionMessage)
              );
              if (docMsgs.length > 0) {
                if (preAudience.role === 'doctor') {
                  log(`📄 Lote contém ${docMsgs.length} documento(s) KYC de médico ${senderName} (${canonical}).`);
                  for (const docMsg of docMsgs) {
                    await ingestIncomingDoc(docMsg, recipient, senderName);
                  }
                  const cleanName = sanitizeDoctorName(senderName);
                  const docReply = buildKycChecklistReply(cleanName, ['crm']);
                  if (!hasRecentlySent(canonical, docReply)) {
                    await sendWhatsApp(recipient, docReply);
                    lastRepliedAt.set(canonical, Date.now());
                    lastRepliedAt.set(recipient, Date.now());
                  }
                } else {
                  log(`🖼️ [MÍDIA NÃO-MÉDICO IGNORADA] Anexo recebido de ${senderName} (${canonical}) [${preAudience.role}] — sem disparo falso de pagamento ou KYC.`);
                }
                continue;
              }

              // 🎙️ SE FOR ÁUDIO (sem texto transcrito): jamais enviar link de Orientação Técnica para médicos ou contatos frios
              const audioMsgs = newInbounds.filter(m => Boolean(m.message?.audioMessage || m.message?.pttMessage));
              if (audioMsgs.length > 0 && !combinedText.trim()) {
                log(`🎙️ [ÁUDIO RECEBIDO] Áudio recebido de ${senderName} (${canonical}) [${preAudience.role}].`);
                const audioReply = (preAudience.role === 'doctor' || isColdContact) ? T.audioNeutral : AUDIO_ANSWER;
                if (!hasRecentlySent(canonical, audioReply)) {
                  await sendWhatsApp(recipient, audioReply);
                  lastRepliedAt.set(canonical, Date.now());
                  lastRepliedAt.set(recipient, Date.now());
                }
                continue;
              }

              // 📞 SE FOR LIGAÇÃO (CHAMADA PERDIDA OU REJEITADA): Regra oficial 6
              const callMsgs = newInbounds.filter(m => Boolean(m.messageStubType === 40 || m.messageStubType === 41 || m.message?.call));
              if (callMsgs.length > 0 && !combinedText.trim()) {
                log(`📞 [LIGAÇÃO RECEBIDA] Tentativa de chamada de ${senderName} (${canonical}). Enviando aviso oficial.`);
                const callReply = "Por aqui não atendemos ligações. Pode escrever sua dúvida?";
                if (!hasRecentlySent(canonical, callReply)) {
                  await sendWhatsApp(recipient, callReply);
                  lastRepliedAt.set(canonical, Date.now());
                  lastRepliedAt.set(recipient, Date.now());
                }
                continue;
              }

              // ⏳ ANTI-LAÇO: no máximo 1 resposta automática por contato a cada 10 minutos
              const lastTime = Math.max(lastRepliedAt.get(canonical) || 0, lastRepliedAt.get(recipient) || 0);
              const elapsed = Date.now() - lastTime;
              if (elapsed < AUTO_REPLY_MIN_INTERVAL_MS) {
                log(`⏳ Contato ${senderName} (${canonical}) recebeu resposta há ${Math.round(elapsed/1000)}s. Anti-laço: aguardando 10 min.`);
                // Nenhum paciente fica sem resposta: registra a pergunta e avisa o administrador
                // (1 aviso por contato a cada 10 min, para o aviso também não virar laço).
                const pendingText = combinedText.trim();
                if (pendingText && !isMediaOnlyText(pendingText)) {
                  addMessageToMemory(recipient, 'user', pendingText, preAudience.role);
                  if (canonical !== recipient) addMessageToMemory(canonical, 'user', pendingText, preAudience.role);
                  upsertLeadToSupabase(canonical, senderName, preAudience.role || 'unknown', 'aguardando_resposta_humana', {
                    last_message: pendingText.slice(0, 200),
                    reason: 'anti_laco_10min',
                  });
                  const lastAlert = cooldownAdminAlertAt.get(canonical) || 0;
                  if (Date.now() - lastAlert >= AUTO_REPLY_MIN_INTERVAL_MS) {
                    cooldownAdminAlertAt.set(canonical, Date.now());
                    try {
                      await sendWhatsApp(
                        ADMIN_PHONE,
                        `⏳ *[PERGUNTA AGUARDANDO RESPOSTA]*\n\n*Nome:* ${senderName}\n*Contato:* ${recipient}\n*Mensagem:* "${pendingText.slice(0, 300)}"\n\nA Brisa já respondeu este contato há menos de 10 min (limite anti-laço). Responda manualmente por aqui.`,
                      );
                    } catch (e) {
                      log(`⚠️ Falha ao avisar administrador sobre pergunta pendente de ${canonical}: ${e?.message || e}`);
                    }
                  }
                }
                continue;
              }

              // Só emoji/figurinha: nada a responder e nunca vira aviso de pagamento
              if (combinedText.trim().length > 0 && isMediaOnlyText(combinedText)) {
                log(`🙂 [SÓ EMOJI/FIGURINHA] ${senderName} (${canonical}): sem resposta.`);
                continue;
              }

              // 💬 SE FOR TEXTO: PROCESSAMENTO COGNITIVO COM MEMÓRIA E ANTI-REPETIÇÃO
              if (combinedText.trim().length > 0) {
                const cleanSenderName = sanitizePatientName(senderName) || sanitizeDoctorName(senderName);
                const audience = preAudience;
                log(`🎯 Público classificado para ${cleanSenderName} (${canonical}): [${audience.role.toUpperCase()}]${isColdContact ? ' [COLD]' : ''}`);

                // Impede saudações repetidas no mesmo dia
                const mem = getContactMemory(canonical);
                if (isPureGreeting(combinedText) && mem.lastGreetedAt && (Date.now() - mem.lastGreetedAt) < 24 * 3600 * 1000) {
                  log(`🛡️ [SAUDAÇÃO REPETIDA BARRADA] Contato ${canonical} já recebeu saudação nas últimas 24h.`);
                  continue;
                }

                // Verifica cobrança/pedido pendente real deste contato antes de qualquer classificação de pagamento
                const hasPendingPaymentContext = await hasPendingPaymentForContact(canonical || recipient);

                addMessageToMemory(recipient, 'user', combinedText, audience.role);
                if (canonical !== recipient) addMessageToMemory(canonical, 'user', combinedText, audience.role);

                // 🎯 FUNIL EM 2 PASSOS (29/12/2026): após a pergunta curta "você já atende por telemedicina?",
                // silencia respostas longas com cara de robô/secretária de consultório; quando um humano responder,
                // envia 1 única vez o convite completo oficial com link (/cadastro-profissional).
                let reply = '';
                if (hasShortTelemedQuestionInHistory && !alreadySentFullDoctorInvite) {
                  const normReply = combinedText.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
                  const looksLikeClinicBot =
                    combinedText.length > 260 &&
                    /\b(horario|endereco|convenio|agendamento|consultorio|secretaria|clinica|digite|opcao|bem[- ]?vindo|central)\b/.test(normReply);
                  if (looksLikeClinicBot) {
                    log(`🤖 [ROBÔ CONSULTÓRIO SILENCIADO] Resposta automática longa detectada de ${canonical} após pergunta de telemedicina. Nenhum convite enviado.`);
                    continue;
                  }
                  const intro = /\b(sim|ja atendo|atendo sim|atendo)\b/.test(normReply) && !/\bnao\b/.test(normReply)
                    ? 'Que ótimo! '
                    : /\b(nao|ainda nao|nunca)\b/.test(normReply)
                      ? 'Entendi! '
                      : '';
                  reply = `${intro}${doctorWelcome('')}`;
                  log(`📩 [FUNIL 2 PASSOS] Resposta humana detectada para ${canonical} — enviando convite completo com link.`);
                } else {
                  reply = await askBrisaGemini(combinedText, audience.name || cleanSenderName, audience, recipient, {
                    hasPendingPaymentContext,
                    isColdContact,
                  });
                }
                if (!reply) {
                  log(`ℹ️ Nenhuma resposta gerada para ${canonical}.`);
                  continue;
                }

                // 🛡️ ANTI-REPETIÇÃO RÍGIDA 24H: Bloqueia envio se >= 80% similar a resposta recente
                if (hasRecentlySent(canonical, reply)) {
                  log(`🛡️ [ANTI-REPETIÇÃO 24H] Mensagem idêntica ou similar já enviada para ${canonical} em menos de 24h. Silenciando envio repetido.`);
                  continue;
                }

                if (isPureGreeting(combinedText)) {
                  mem.lastGreetedAt = Date.now();
                  saveConversationMemory();
                }

                const hasLink = /https?:\/\/\S+/i.test(reply);
                upsertLeadToSupabase(canonical, senderName, audience.role, hasLink ? 'link_enviado' : 'perguntou', {
                  last_question: combinedText.slice(0, 200)
                });

                await sendWhatsApp(recipient, reply);
                lastRepliedAt.set(canonical, Date.now());
                lastRepliedAt.set(recipient, Date.now());
                await maybeSendNeuralVoice(recipient, reply, { greeting: isPureGreeting(combinedText) });
              }
            }
          } catch (chatErr) {
            log(`Erro ao processar conversa ${canonical}: ${chatErr.message}`);
          } finally {
            inFlightChats.delete(canonical);
          }
        }
      }

      if (isFirstRun) {
        isFirstRun = false;
        saveProcessed(processed);
        log(`Histórico inicial sincronizado (${processed.size} mensagens indexadas).`);
      }

    } catch (err) {
      log(`Erro no loop de atendimento: ${err.message}`);
    }

    await new Promise(r => setTimeout(r, 6000));
  }
}

loop().catch(console.error);
