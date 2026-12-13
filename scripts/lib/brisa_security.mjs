/**
 * scripts/lib/brisa_security.mjs
 * 
 * Camada de Segurança, Higienização e Blindagem Anti-Repetição (Fase 2 - S1 a S8)
 * Assistente Virtual Planta y Raíz — plantayraiz.com.br
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { BRISA_CONFIG, buildKycChecklistReply } from '../brisa_onboarding_config.mjs';
import {
  isAutoReplyOrCommercialBot,
  isBusinessOrNonDoctorSender,
  isPaymentClaimText,
} from '../../supabase/functions/_shared/brisa-response-policy.mjs';
import { FORBIDDEN_PHRASES, T as BRISA_TEXTS } from '../../supabase/functions/_shared/brisa-templates.mjs';
const OPT_OUT_CONFIRMATION_TEXT = BRISA_TEXTS.optOut;
import {
  hasConfirmedCrm,
  isBusinessHoursBRT,
  isOutreachHoursAllowed,
  parseOutreachHoursSpec,
  isCompanyOrNonDoctorContact,
} from '../../supabase/functions/_shared/whatsapp-outreach-guard.mjs';

export {
  hasConfirmedCrm,
  isBusinessHoursBRT,
  isOutreachHoursAllowed,
  parseOutreachHoursSpec,
  isBusinessOrNonDoctorSender,
  isCompanyOrNonDoctorContact,
};

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const STATE_DIR = path.join(__dirname, '..');
const HUMAN_LOCK_FILE = path.join(STATE_DIR, 'evolution_human_mode_contacts.json');
const BLACKLIST_FILE = path.join(STATE_DIR, 'evolution_optout_blacklist.json');
const CONTACTS_MAP_FILE = path.join(STATE_DIR, 'whatsapp_contacts_map.json');

// Memória de debounce (8 segundos) por contato
const pendingDebounceMap = new Map();

// Memória de histórico recente para anti-repetição
const recentRepliesMap = new Map();

// ============================================================================
// S1. IDENTIFICADOR ÚNICO (normalizeJid)
// ============================================================================
export function normalizeJid(rawJid, additionalData = {}) {
  if (!rawJid) return { normalizedJid: '', aliases: [], phone: '', isLid: false };

  let raw = String(rawJid).trim().toLowerCase();
  const isLid = raw.endsWith('@lid');
  const isGroup = raw.endsWith('@g.us');

  // Remove sufixos comuns do WhatsApp
  let cleanId = raw.replace('@s.whatsapp.net', '').replace('@c.us', '').replace('@lid', '');
  let phone = '';
  let normalizedJid = '';
  const aliases = new Set([raw]);

  if (isLid) {
    // É um Linked Identity (ID opaco do WhatsApp)
    normalizedJid = `${cleanId}@lid`;
    
    // Tenta resolver para telefone real se o mapa em disco ou additionalData tiver o vínculo
    const knownPhone = additionalData.phone || lookupPhoneFromLid(normalizedJid);
    if (knownPhone) {
      phone = normalizePhoneDigits(knownPhone);
      aliases.add(`${phone}@s.whatsapp.net`);
      aliases.add(phone);
    }
  } else if (!isGroup) {
    phone = normalizePhoneDigits(cleanId);
    normalizedJid = `${phone}@s.whatsapp.net`;
    aliases.add(phone);
    aliases.add(`${phone}@c.us`);

    if (additionalData.lid) {
      const lidClean = String(additionalData.lid).replace(/@.*/, '');
      aliases.add(`${lidClean}@lid`);
    }
  } else {
    normalizedJid = raw;
  }

  return {
    normalizedJid,
    aliases: Array.from(aliases),
    phone,
    isLid,
    isGroup
  };
}

export function normalizePhoneDigits(phone) {
  if (!phone) return '';
  let digits = String(phone).replace(/\D/g, '');
  if (digits.startsWith('0')) digits = digits.slice(1);
  if (digits.length === 10 || digits.length === 11) digits = `55${digits}`;
  return digits;
}

function lookupPhoneFromLid(lidJid) {
  try {
    if (fs.existsSync(CONTACTS_MAP_FILE)) {
      const map = JSON.parse(fs.readFileSync(CONTACTS_MAP_FILE, 'utf8'));
      if (map[lidJid]) return map[lidJid];
    }
    const altFile = path.join(STATE_DIR, 'brisa_lid_phone_map.json');
    if (fs.existsSync(altFile)) {
      const alt = JSON.parse(fs.readFileSync(altFile, 'utf8'));
      if (alt.lidToPhone && alt.lidToPhone[lidJid]) return alt.lidToPhone[lidJid];
      if (alt[lidJid]) return alt[lidJid];
    }
  } catch (e) {}
  return null;
}

export function saveContactLidMapping(lidJid, phoneDigits) {
  if (!lidJid || !phoneDigits) return;
  try {
    let map = {};
    if (fs.existsSync(CONTACTS_MAP_FILE)) {
      map = JSON.parse(fs.readFileSync(CONTACTS_MAP_FILE, 'utf8'));
    }
    map[lidJid] = phoneDigits;
    map[phoneDigits] = lidJid;
    fs.writeFileSync(CONTACTS_MAP_FILE, JSON.stringify(map, null, 2));

    const altFile = path.join(STATE_DIR, 'brisa_lid_phone_map.json');
    let alt = { lidToPhone: {}, phoneToLid: {} };
    if (fs.existsSync(altFile)) {
      try { alt = JSON.parse(fs.readFileSync(altFile, 'utf8')); } catch (e) {}
    }
    if (!alt.lidToPhone) alt.lidToPhone = {};
    if (!alt.phoneToLid) alt.phoneToLid = {};
    alt.lidToPhone[lidJid] = phoneDigits;
    alt.phoneToLid[phoneDigits] = lidJid;
    fs.writeFileSync(altFile, JSON.stringify(alt, null, 2));
  } catch (e) {}
}

// ============================================================================
// S2. PAUSA QUE FUNCIONA & DETECÇÃO DE ATENDENTE HUMANO (24h)
// ============================================================================
export function loadHumanLocked() {
  try {
    if (fs.existsSync(HUMAN_LOCK_FILE)) {
      const raw = JSON.parse(fs.readFileSync(HUMAN_LOCK_FILE, 'utf8'));
      if (Array.isArray(raw)) return new Map(raw.map(item => typeof item === 'string' ? [item, { jid: item, paused: true, reason: 'pausa_solicitada', expiresAt: null }] : [item.jid, item]));
      if (raw && typeof raw === 'object') return new Map(Object.entries(raw));
    }
  } catch (e) {}
  return new Map();
}

export function saveHumanLocked(map) {
  try {
    const obj = {};
    for (const [k, v] of map.entries()) {
      obj[k] = v;
    }
    fs.writeFileSync(HUMAN_LOCK_FILE, JSON.stringify(obj, null, 2));
  } catch (e) {}
}

/**
 * Checagem de pausa da IA para um contato
 */
export function checkAiPause(jid, options = {}) {
  const norm = normalizeJid(jid);
  const locked = loadHumanLocked();
  const now = Date.now();

  for (const alias of norm.aliases) {
    if (locked.has(alias)) {
      const record = locked.get(alias);
      if (record.expiresAt && now > record.expiresAt) {
        // Expirou a pausa de 24h
        locked.delete(alias);
        saveHumanLocked(locked);
        continue;
      }
      return {
        paused: true,
        reason: record.reason || 'pausa_solicitada',
        pausedAt: record.pausedAt,
        expiresAt: record.expiresAt,
        pausedBy: record.pausedBy || 'operador'
      };
    }
  }

  return { paused: false };
}

/**
 * Registra intervenção humana (WhatsApp Web ou app móvel) silenciando a IA por 24h
 */
export function registerHumanTakeover(jid, fromMe, isBrisaBot = false, options = {}) {
  if (!fromMe || isBrisaBot) return false;

  const norm = normalizeJid(jid);
  const locked = loadHumanLocked();
  const now = Date.now();
  const expiresAt = options.permanent ? null : now + (24 * 60 * 60 * 1000); // 24 horas

  const record = {
    jid: norm.normalizedJid,
    paused: true,
    reason: 'atendimento_humano_whatsapp_web',
    pausedAt: new Date(now).toISOString(),
    pausedBy: 'equipe_humana',
    expiresAt
  };

  for (const alias of norm.aliases) {
    locked.set(alias, record);
  }

  saveHumanLocked(locked);
  return true;
}

/**
 * Reativa a IA para um contato (comando REATIVAR_IA <numero>)
 */
export function unpauseAi(jid) {
  const norm = normalizeJid(jid);
  const locked = loadHumanLocked();

  for (const alias of norm.aliases) {
    locked.delete(alias);
  }

  saveHumanLocked(locked);
  return true;
}

// ============================================================================
// S3. PARAR (OPT-OUT COM ZERO TOLERÂNCIA) & ROBÔS EM LAÇO BLOQUEADOS
// ============================================================================
const OPT_OUT_START_REGEX = /^\s*(0|pare|parar|sair|remova|remover|descadastrar|bloquear|cancela|cancelar|chega|stop)\b/i;
const OPT_OUT_ANYWHERE_REGEX = /\b(nao\s+quero|não\s+quero|nao\s+tenho\s+interesse|não\s+tenho\s+interesse|sem\s+interesse|nao\s+enviem?\s+mais|não\s+enviem?\s+mais|nao\s+me\s+mande|não\s+me\s+mande|pare\s+de\s+enviar|parar\s+de\s+enviar|pare\s+com\s+as\s+mensagens|remover\s+(da\s+lista|meu\s+numero)|tire\s+meu\s+numero|descadastrar|desinscrever|sair\s+da\s+lista|nao\s+autorizo)\b/i;

export const PERMANENT_BOT_BLACKLIST = [
  '5511979977802',
  '5511979977802@s.whatsapp.net',
  '5511979977802@c.us',
  '53206709227635',
  '53206709227635@lid',
  '53206709227635@s.whatsapp.net',
  '551153045378',
  '551153045378@s.whatsapp.net',
  '551153045378@c.us',
  '558381838356',
  '558381838356@s.whatsapp.net',
  '558381838356@c.us',
  '185405248905250',
  '185405248905250@lid',
  '185405248905250@s.whatsapp.net'
];

export function loadBlacklist() {
  const set = new Set(PERMANENT_BOT_BLACKLIST);
  try {
    if (fs.existsSync(BLACKLIST_FILE)) {
      const data = JSON.parse(fs.readFileSync(BLACKLIST_FILE, 'utf8'));
      const items = Array.isArray(data) ? data : (typeof data === 'object' && data ? Object.keys(data) : []);
      for (const item of items) set.add(item);
    }
  } catch (e) {}
  return set;
}

export function saveBlacklist(set) {
  try {
    fs.writeFileSync(BLACKLIST_FILE, JSON.stringify(Array.from(set), null, 2));
  } catch (e) {}
}

export function isOptOutRequested(text = '') {
  if (!text) return false;
  const clean = text.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return (
    OPT_OUT_START_REGEX.test(clean) ||
    OPT_OUT_ANYWHERE_REGEX.test(clean) ||
    clean === '0' ||
    clean.includes('este numero ja pediu o encerramento') ||
    clean.includes('este número já pediu o encerramento')
  );
}

export function registerOptOut(jid, text = '') {
  const norm = normalizeJid(jid);
  const blacklist = loadBlacklist();
  const locked = loadHumanLocked();

  for (const alias of norm.aliases) {
    blacklist.add(alias);
    locked.delete(alias); // Opt-out tem precedência permanente sobre pausa temporária
  }

  saveBlacklist(blacklist);
  saveHumanLocked(locked);

  return {
    success: true,
    confirmationReply: "Entendido, removi seu número. Obrigada pela atenção."
  };
}

export function isBlacklisted(jid) {
  const norm = normalizeJid(jid);
  const blacklist = loadBlacklist();
  return norm.aliases.some(alias => blacklist.has(alias));
}

// ============================================================================
// S4. ANTI-ROBÔ DE CONSULTÓRIO & LIMITE DE MENSAGENS SEGUIDAS
// ============================================================================
const AUTO_REPLY_PATTERNS = [
  // 1. Mensagens automáticas clássicas e avisos de ausência
  /agradece\s+(o\s+seu|seu)?\s*contato/i,
  /agradecemos\s+(o\s+seu|seu)?\s*contato/i,
  /obrigad[ao]\s+pela\s+mensagem/i,
  /mensagem\s+autom[aá]tica/i,
  /esta\s+[eé]\s+uma\s+resposta\s+autom[aá]tica/i,
  /resposta\s+autom[aá]tica/i,
  /hor[aá]rio\s+de\s+atendimento/i,
  /n[aã]o\s+estamos\s+dispon[ií]veis/i,
  /estou\s+em\s+atendimento/i,
  /em\s+f[eé]rias/i,
  /n[aã]o\s+ou[çc]o\s+[aá]udios/i,
  /deixe\s+sua\s+mensagem/i,
  /retornaremos\s+em\s+breve/i,
  /atendimento\s+eletr[oô]nico/i,
  /autoatendimento/i,
  /an[uú]ncios\s+interrompidos/i,
  /canal\s+exclusivo\s+de\s+agendamento/i,
  /no\s+momento\s+n[aã]o\s+podemos\s+atender/i,
  /fora\s+do\s+hor[aá]rio/i,
  /logo\s+mais\s+retornaremos/i,

  // 2. Identificação explícita de Outro Agente, Chatbot, IA ou Secretária Virtual
  /sou\s+(o|a|um|uma)?\s*(assistente\s+virtual|intelig[eê]ncia\s+artificial|ia\b|bot\b|rob[oô]|atendente\s+virtual|secret[aá]ri[ao]\s+virtual)/i,
  /sou\s+(o|a)?\s*chatbot/i,
  /assistente\s+virtual/i,
  /secret[aá]ri[ao]\s+virtual/i,
  /secret[aá]ri[ao]\s+eletr[oô]nic[ao]/i,
  /atendimento\s+automatizado/i,
  /sistema\s+automatizado/i,
  /atendente\s+digital/i,
  /powered\s+by\s+(ai|ia|chatgpt|openai|typebot|evolution|manychat|zenvia|blip)/i,
  /desenvolvido\s+por\s+.*(ia|ai|bot|tecnologia)/i,

  // 3. Menus numéricos interativos de bots ("Digite 1 para...", "Escolha uma opção:")
  /digite\s+[1-9]\s+(para|se)/i,
  /escolha\s+(uma\s+das\s+)?op[cç][oõ]es/i,
  /selecione\s+(uma\s+)?op[cç][aã]o/i,
  /responda\s+com\s+(o\s+n[uú]mero|[1-9])/i,
  /envie\s+[1-9]\s+para/i,
  /pressione\s+[1-9]/i,
  /op[cç][aã]o\s+[1-9]\s*[:–-]/i,
  /menu\s+principal/i,
  /para\s+voltar\s+ao\s+menu/i,
  /para\s+falar\s+com\s+atendente\s+digite/i,
  /para\s+encerrar\s+digite/i,

  // 4. Frases clássicas de abertura de bot para bot e secretárias eletrônicas de clínicas
  /como\s+posso\s+(te\s+)?ajudar\s+hoje\s*\?/i,
  /em\s+que\s+posso\s+(te\s+)?ajudar\s*\?/i,
  /qual\s+o\s+motivo\s+do\s+seu\s+contato\s*\?/i,
  /para\s+iniciarmos\s+o\s+atendimento/i,
  /este\s+canal\s+[eé]\s+(da|do|de|exclusivo)/i,
  /n[aã]o\s+consigo\s+verificar\s+cadastro/i,
  /n[aã]o\s+agendamos\s+consulta[s]?\s+por\s+aqui/i,
  /agendamento\s+de\s+consultas?\s+(apenas|somente|pelo)/i,
  /bem[\s-]*vind[oa]\(a\)?\s+(ao|a|à)\s+(cl[ií]nica|consult[oó]rio|instituto|centro|espa[cç]o|central)/i,
  /consult[oó]rio\s+dr[a]?\.?\s+.*agendamento/i,
  /para\s+agendar\s+(sua\s+)?consulta\s+(ligue|acesse|clique|envie)/i
];

export function isAutoReplyBot(text = '', senderJid = '', senderName = '') {
  // Avisos de sistema da Meta ou WhatsApp ou números em laço bloqueados
  if (senderJid) {
    if (senderJid.includes('status@') || senderJid.includes('@newsletter') || senderJid.includes('@g.us') || senderJid === '0@s.whatsapp.net') {
      return true;
    }
    if (isBlacklisted(senderJid)) {
      return true;
    }
  }

  if (isAutoReplyOrCommercialBot(text, { senderName, senderJid })) {
    return true;
  }

  if (!text) return false;

  const clean = text.trim();
  return AUTO_REPLY_PATTERNS.some(regex => regex.test(clean));
}

/**
 * Garante o limite estrito de no máximo 2 mensagens da Brisa seguidas
 * sem que o contato tenha respondido no meio.
 */
export function checkConsecutiveBrisaLimit(recentMessages = []) {
  if (!Array.isArray(recentMessages) || recentMessages.length === 0) return { allowed: true, count: 0 };

  let consecutiveBrisaCount = 0;
  for (let i = recentMessages.length - 1; i >= 0; i--) {
    const msg = recentMessages[i];
    if (msg.fromMe) {
      consecutiveBrisaCount++;
    } else {
      break; // O contato falou! Reseta o contador
    }
  }

  return {
    allowed: consecutiveBrisaCount < 2,
    count: consecutiveBrisaCount
  };
}

// ============================================================================
// S5. CÁLCULO DE SIMILARIDADE E ANTI-REPETIÇÃO EM 24 HORAS
// ============================================================================
export function calculateStringSimilarity(str1, str2) {
  if (!str1 || !str2) return 0;
  const s1 = String(str1).toLowerCase().replace(/\s+/g, ' ').trim();
  const s2 = String(str2).toLowerCase().replace(/\s+/g, ' ').trim();
  if (s1 === s2) return 1.0;
  if (s1.length < 2 || s2.length < 2) return 0;

  const getBigrams = (str) => {
    const bigrams = new Map();
    for (let i = 0; i < str.length - 1; i++) {
      const bigram = str.substring(i, i + 2);
      bigrams.set(bigram, (bigrams.get(bigram) || 0) + 1);
    }
    return bigrams;
  };

  const bg1 = getBigrams(s1);
  const bg2 = getBigrams(s2);
  let intersection = 0;
  for (const [k, count1] of bg1.entries()) {
    if (bg2.has(k)) {
      intersection += Math.min(count1, bg2.get(k));
    }
  }
  const total = (s1.length - 1) + (s2.length - 1);
  return total > 0 ? (2 * intersection) / total : 0;
}

export function debounceIncomingMessage(jid, text, onFlushCallback, delayMs = 8000) {
  const norm = normalizeJid(jid);
  const key = norm.normalizedJid;

  if (pendingDebounceMap.has(key)) {
    const entry = pendingDebounceMap.get(key);
    clearTimeout(entry.timer);
    entry.texts.push(text);
    entry.timer = setTimeout(() => {
      pendingDebounceMap.delete(key);
      const combined = entry.texts.join('\n');
      onFlushCallback(key, combined);
    }, delayMs);
  } else {
    const entry = {
      texts: [text],
      timer: setTimeout(() => {
        pendingDebounceMap.delete(key);
        const combined = entry.texts.join('\n');
        onFlushCallback(key, combined);
      }, delayMs)
    };
    pendingDebounceMap.set(key, entry);
  }
}

/**
 * Trava anti-repetição de 24 horas: não enviar mensagem se idêntica ou >= 80% de semelhança.
 */
export function checkSemanticRepetition(proposedText, jid, sentHistory = []) {
  if (!proposedText) return false;

  const norm = normalizeJid(jid);
  const key = norm.normalizedJid;
  const history = recentRepliesMap.get(key) || [];

  const normProposed = proposedText.toLowerCase().replace(/\s+/g, ' ').trim();

  // 1. Compara com mensagens recentes em memória da sessão
  for (const past of history) {
    const normPast = past.toLowerCase().replace(/\s+/g, ' ').trim();
    if (normProposed === normPast) return true;
    if (calculateStringSimilarity(normProposed, normPast) >= 0.80) return true;
  }

  // 2. Compara com histórico de 24 horas persistido
  if (Array.isArray(sentHistory)) {
    const now = Date.now();
    for (const item of sentHistory) {
      if (item && item.text) {
        const itemAge = item.sentAt ? (now - item.sentAt) : 0;
        if (itemAge < 24 * 3600 * 1000) {
          const pastText = String(item.text).toLowerCase().replace(/\s+/g, ' ').trim();
          if (normProposed === pastText) return true;
          if (calculateStringSimilarity(normProposed, pastText) >= 0.80) return true;
        }
      }
    }
  }

  return false;
}

// ============================================================================
// S6. DOCUMENTO DE MÉDICO NUNCA É PAGAMENTO
// ============================================================================
export function isDoctorKycMedia(messageObject, contactType = 'medico', isRecruitmentConversation = true) {
  const m = messageObject?.message || messageObject;
  const hasMedia = Boolean(
    m?.documentMessage ||
    m?.imageMessage ||
    m?.documentWithCaptionMessage ||
    m?.pdfMessage
  );

  if (!hasMedia) return false;

  // Se o contato for médico, ou se a conversa for de credenciamento, É KYC! NUNCA PAGAMENTO!
  if (contactType === 'medico' || isRecruitmentConversation) {
    return true;
  }

  return false;
}

export function classifyDoctorDocumentType(filename = '', caption = '', mimeType = '') {
  const combined = `${filename} ${caption} ${mimeType}`.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  if (/\b(pix|chave)\b|chave_pix|comprovante_pix/i.test(combined)) {
    return 'chave_pix';
  }
  if (/crm|conselho|carteira|registro|medico|medica/i.test(combined)) {
    return 'crm';
  }
  if (/diploma|rqe|especialista|especializa[çc][aã]o|pos|gradua/i.test(combined)) {
    return 'diploma_ou_rqe';
  }
  if (/resid[eê]ncia|endere[çc]o|luz|agua|comprovante|iptu/i.test(combined)) {
    return 'comprovante_residencia';
  }

  return 'crm'; // Default seguro para documento médico
}

// ============================================================================
// S7. HIGIENIZAÇÃO E SANITIZAÇÃO DE NOMES
// ============================================================================
const PREPOSITIONS = new Set(['da', 'de', 'do', 'dos', 'das', 'e', 'del', 'd', 'von', 'van']);
const GENERIC_PROFILE_WORDS = new Set([
  'consultorio', 'clinica', 'recepcao', 'agendamento', 'equipe', 'secretaria',
  'central', 'espaco', 'instituto', 'centro', 'atendimento', 'saude', 'medicina',
  'odonto', 'odontologia', 'vital', 'global', 'cards', 'backup', 'backupvacjup',
  'projeto', 'laboratorio', 'consulmed', 'imedicos', 'renoveja', 'oralface',
  'terracannabis', 'psicologa', 'psiquiatra', 'urologia', 'veterinaria', 'medico',
  'medica', 'doutor', 'doutora', 'paciente', 'usuario', 'cliente', 'contato'
]);

function normalizeWordAscii(word = '') {
  return String(word).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z]/g, '');
}

export function sanitizeDoctorName(rawName) {
  if (!rawName) return 'Doutor(a)';

  let n = String(rawName).trim();

  // Se o nome for puramente numérico (ex.: "129076786409510"), descarta
  if (/^\d{8,}$/.test(n)) {
    return 'Doutor(a)';
  }

  // Bloqueia PJ, empresas, clínicas e não-médicos (jamais sanitizar empresa como médico)
  if (isCompanyOrNonDoctorContact({ name: n }).blocked) {
    return '';
  }

  // Remove títulos repetidos no início
  n = n.replace(/^(dr\(a\)\.?|dr\.|dra\.|dr|dra|doutor\(a\)|doutor|doutora|médico|médica)\s*/gi, '');
  n = n.replace(/^(dr\(a\)\.?|dr\.|dra\.|dr|dra|doutor\(a\)|doutor|doutora|médico|médica)\s*/gi, '');
  
  // Corrige "A Verônica" para "Verônica" quando "A" ou "O" for prefixo isolado
  n = n.replace(/^[aAoO]\s+([A-ZÁ-Ú])/g, '$1');
  n = n.replace(/[–—\-_/\\|]/g, ' ').trim();

  const words = n.split(/\s+/).filter(w => {
    const cleanW = normalizeWordAscii(w);
    return cleanW.length > 0 && !GENERIC_PROFILE_WORDS.has(cleanW);
  });
  if (words.length === 0) return 'Doutor(a)';

  // Preserva o primeiro nome e sobrenome respeitando preposições
  const cleanWords = [words[0]];
  let i = 1;
  while (i < words.length) {
    const w = words[i].toLowerCase();
    if (PREPOSITIONS.has(w)) {
      cleanWords.push(words[i]);
      i++;
      if (i < words.length) {
        cleanWords.push(words[i]);
        i++;
      }
      break;
    } else {
      cleanWords.push(words[i]);
      break;
    }
  }

  const result = cleanWords.map((w, idx) => {
    const low = w.toLowerCase();
    if (idx > 0 && PREPOSITIONS.has(low)) return low;
    return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
  }).join(' ');

  return result || 'Doutor(a)';
}

/**
 * Sanitiza o nome informado pelo paciente:
 * - Nunca usa nome de usuário, e-mail, números ou nomes comerciais ("Consultório", "Recepção", "Vital") como nome.
 * - Não usa "Dr." ou "Dra." para pacientes.
 * - Retorna o primeiro nome limpo ou vazio.
 */
export function sanitizePatientName(rawName) {
  if (!rawName) return '';
  let n = String(rawName).trim();
  // Se contiver números ou @ ou caracteres típicos de username (ex.: "franciscopego263", "user_123"), descarta pois é username
  if (/\d/.test(n) || /[@_]/.test(n)) {
    return '';
  }
  if (isBusinessOrNonDoctorSender(n)) {
    return '';
  }
  const normFull = n.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (/\b(consultorio|clinica|recepcao|agendamento|equipe|secretaria|central|espaco|instituto|vital\s+apex|odontologia|dentario|vacinas|urologia|veterinaria|terracannabis|renoveja|imedicos|consulmed)\b/i.test(normFull)) {
    return '';
  }
  // Remove títulos indevidos para paciente
  n = n.replace(/^(dr\(a\)\.?|dr\.|dra\.|dr|dra|doutor\(a\)|doutor|doutora|paciente|usuario|user)\s*/gi, '');
  // Remove pontuações
  n = n.replace(/[–—\-_/\\|@.#$%&*!?:;=]/g, ' ').trim();
  const words = n.split(/\s+/).filter(Boolean);
  if (words.length === 0) return '';
  let first = words[0];
  const firstAscii = normalizeWordAscii(first);
  if (first.length < 2 || first.length > 20 || GENERIC_PROFILE_WORDS.has(firstAscii)) {
    return '';
  }
  return first.charAt(0).toUpperCase() + first.slice(1).toLowerCase();
}

// ============================================================================
// S8. CLASSIFICADORES RÁPIDOS DE INTENÇÃO E SEGURANÇA
// ============================================================================

export function isPureGreeting(text = '') {
  if (!text) return false;
  const clean = text.trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const pattern = /^(oi|ola|bom dia|boa tarde|boa noite|opa|ei|oie|ok|qk|blz|beleza|tudo bem|td bem|salve|alo|alô)\b[\s!?.😊🌿🩺👍]*$/i;
  return pattern.test(clean);
}

/**
 * Fail-closed: NUNCA classifica mensagem como aviso de pagamento sem contexto real
 * de cobrança/pedido pendente pertencente ao próprio contato (`hasPendingPaymentContext === true`).
 */
export function isPaymentOrVoucherNotice(text = '', options = {}) {
  if (!text) return false;
  if (options?.hasPendingPaymentContext !== true) return false;
  return isPaymentClaimText(text);
}

export function isUrgentMedicalEmergency(text = '') {
  if (!text) return false;
  const clean = text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return /(suicid|tirar minha vida|me matar|infarto|parada cardiaca|falta de ar|dor.*peito|dor forte|me machucar|socorro urgente|samu|192)/i.test(clean);
}

export function isAngryOrDemandsHuman(text = '') {
  if (!text) return false;
  const clean = String(text).toLowerCase();

  // 1. Emojis de raiva e descontentamento explícito
  const angryEmojis = /[\u{1F621}\u{1F620}\u{1F92C}\u{1F624}\u{1F44E}\u{1F4A9}]/u; // 😡 😠 🤬 😤 👎 💩
  if (angryEmojis.test(text)) return true;

  // 2. Pedido explícito para falar com humano ou atendente
  const humanKeywords = /\b(atendente|humano|pessoa|falar com alguem|falar com alguém|falar com atendente|falar com humano|atendente humano|quero um humano|quero falar com uma pessoa|chama alguem|chama alguém|passa pra alguem|passa pra alguém|quero uma pessoa|secretaria humana)\b/i;
  if (humanKeywords.test(clean)) return true;

  // 3. Reclamação grave / termos de indignação ou jurídicos
  const complaintKeywords = /\b(absurdo|golpe|palha[cç]ada|propaganda enganosa|vou processar|procon|pol[ií]cia|processo|fraude|vergonha|incompetente|horr[ií]vel|p[eé]ssimo|me sentindo enganado|me sentindo enganada|furada)\b/i;
  if (complaintKeywords.test(clean)) return true;

  return false;
}

export function isGeneralSpamOrUnrelated(text = '') {
  if (!text) return false;
  const clean = text.toLowerCase();
  // Correntes, propaganda política, bots de venda de secretária virtual
  const isChain = /(passe para|compartilhe com 10|abencoada semana|jesus te ama|versiculo do dia|deus abencoe|oracao de hoje)/i.test(clean);
  const isPolitics = /(lula|bolsonaro|deputado|senador|vereador|eleicoes|voto|partido politico)/i.test(clean);
  const isServiceOffer = /(secretaria virtual|aumente suas vendas|servico de marketing|prospeccao ativa|desenvolvimento de sites|venda de seguidores|disparador em massa)/i.test(clean);
  return { isSpam: isChain || isPolitics || isServiceOffer, isServiceOffer };
}

// Detecção estrita de solicitação de pausa da automação / conversa
export function isPauseRequested(text = '') {
  if (!text) return false;
  const low = String(text).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  return /(vou pausar|pausar a automacao|pausar automacao|pausando automacao|pausar a conversa|pausar conversa|pausar esta conversa|pausa esta conversa|pause esta conversa|silenciar conversa|parar automacao|pausar mensagens|pausar envio|parar de enviar|parar mensagens|pare de enviar|pare com as mensagens|nao quero mais mensagens|nao me envie mais|cancelar mensagens|silenciar robo|silenciar assistente|silenciar automacao|desativar robo|desativar assistente|desativar automacao|\bpausar\b|\bparar\b|\bpause\b|\bpausa\b|\bstop\b)/i.test(low);
}

// ============================================================================
// GUARDA DE PRÉ-ENVIO (PRE-SEND GUARD)
// Executado imediatamente antes do disparo na Evolution API
// ============================================================================
export function preSendGuard(jid, text, options = {}) {
  const cleanText = String(text || '').trim();

  // 0a. NUNCA permitir que mensagem automática afirme ser agente humano (CFM / CDC)
  if (/\bsou\s+(um\s+|uma\s+)?(agente\s+humano|atendente\s+humano|humano|pessoa\s+real|pessoa\s+de\s+verdade)\b/i.test(cleanText)) {
    return {
      canSend: false,
      reason: 'FORBIDDEN_HUMAN_CLAIM',
      log: `[BLOQUEIO ÉTICO] Mensagem barrada por afirmar ser humano para ${jid}: "${cleanText.slice(0, 60)}"`
    };
  }

  // 0b. NUNCA enviar link cru sem frase explicativa
  if (/^https?:\/\/\S+$/i.test(cleanText)) {
    return {
      canSend: false,
      reason: 'BARE_LINK_BLOCKED',
      log: `[BLOQUEIO LINK CRU] Mensagem barrada por conter apenas link sem explicação para ${jid}: "${cleanText}"`
    };
  }

  // 0c. NUNCA disparar frases proibidas (sócio, participação nos lucros, taxa zero, alerta falso de pagamento, etc.)
  for (const re of [...FORBIDDEN_PHRASES, /\bs[oó]ci[oa](?:\(a\)|s)?\b/i]) {
    if (re.test(cleanText)) {
      return {
        canSend: false,
        reason: 'FORBIDDEN_COPY_BLOCKED',
        log: `[BLOQUEIO TEXTO PROIBIDO] Mensagem barrada (${re}) para ${jid}: "${cleanText.slice(0, 80)}"`
      };
    }
  }

  // 0d. Regras estritas de disparo ativo (outreach): janela configurada (24x7 por padrão ou OUTREACH_HOURS), bloqueio PJ e CRM confirmado para Dr(a).
  if (options.isOutreach) {
    if (!isOutreachHoursAllowed(options.now || new Date(), options.outreachHours)) {
      const hoursCfg = parseOutreachHoursSpec(options.outreachHours);
      return {
        canSend: false,
        reason: 'OUTSIDE_OUTREACH_HOURS_BRT',
        log: `[BLOQUEIO HORÁRIO] Disparo fora da janela configurada (${hoursCfg.label}) barrado para ${jid}.`
      };
    }
    if (options.contact) {
      const pj = isCompanyOrNonDoctorContact(options.contact);
      if (pj.blocked) {
        return {
          canSend: false,
          reason: `BLOCKED_PJ_OR_NON_DOCTOR:${pj.reason}`,
          log: `[BLOQUEIO PJ/NÃO-MÉDICO] Disparo barrado para ${jid} (${pj.reason}).`
        };
      }
    }
    const crmOk = Boolean(options.crmConfirmed) || hasConfirmedCrm(
      options.contact?.crm,
      options.contact?.crmState || options.contact?.crm_state,
      options.contact?.councilType || options.contact?.council_type,
    );
    if (!crmOk && /\b(ol[aá],?\s*)?(dr\(a\)\.?|dr\.|dra\.)\b/i.test(cleanText)) {
      return {
        canSend: false,
        reason: 'UNCONFIRMED_CRM_HONORIFIC_BLOCKED',
        log: `[BLOQUEIO DR(A) SEM CRM] Prefixo Dr(a). barrado sem CRM confirmado para ${jid}.`
      };
    }
  }

  // 1. Está no modo DRY-RUN?
  if (BRISA_CONFIG.DRY_RUN && !options.bypassDryRun) {
    return {
      canSend: false,
      reason: 'DRY_RUN_ACTIVE',
      log: `[DRY-RUN] Simulação de envio para ${jid}: "${text.slice(0, 60)}..." (Disparo cancelado com sucesso)`
    };
  }

  // A confirmação única do SAIR é a única mensagem que passa pela lista de bloqueio e pela pausa
  // (o número já foi bloqueado antes do envio, de propósito).
  if (options.optOutConfirmation === true && cleanText === OPT_OUT_CONFIRMATION_TEXT) {
    return { canSend: true };
  }

  // 2. Contato está na blacklist de opt-out?
  if (isBlacklisted(jid)) {
    return {
      canSend: false,
      reason: 'OPTOUT_BLACKLIST',
      log: `[BLOQUEIO OPT-OUT] Contato ${jid} solicitou exclusão. Disparo barrado na camada de envio.`
    };
  }

  // 3. IA está pausada ou assumiu humano?
  const pauseState = checkAiPause(jid);
  if (pauseState.paused) {
    return {
      canSend: false,
      reason: 'AI_PAUSED',
      log: `[BLOQUEIO PAUSA] IA pausada para ${jid} (${pauseState.reason}). Disparo barrado na camada de envio.`
    };
  }

  return { canSend: true };
}
