#!/usr/bin/env node
/**
 * scripts/agent_lista_convite_whatsapp.mjs
 *
 * Convite por WhatsApp para uma lista de profissionais entregue pelo dono (decisão de 15/12/2026,
 * aprovada como exceção à regra de 13/12). Os números ficam só no CRM (tabela leads, campo source),
 * nunca no repositório.
 *
 * - 1 convite a cada 15 minutos, segunda a sábado, 09h–19h (Brasília);
 * - antes de cada envio: lista de saída (whatsapp_optouts + lista local), pausa global, guarda de pré-envio
 *   e conferência de que o número existe no WhatsApp;
 * - saudação neutra ("Olá! Tudo bem?"), sem nome e sem Dr(a).; sempre com "responda SAIR";
 * - o resultado fica no próprio lead (metadata.convite_whatsapp), então nenhum número recebe duas vezes.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.join(__dirname, '..', '.env'), quiet: true });

const { preSendGuard, normalizeJid } = await import('./lib/brisa_security.mjs');

export const LIST_SOURCE = process.env.LISTA_CONVITE_SOURCE || 'lista-convite-20261215';
export const CADENCE_MS = Math.max(15 * 60 * 1000, Number(process.env.LISTA_CONVITE_CADENCE_MS || 15 * 60 * 1000));
const OUTREACH_HOURS = '09-19';
const PENDING = ['aguardando_confirmacao', 'pendente'];
const PAUSE_FILE = path.join(__dirname, 'PAUSE_AUTOMATION.flag');
const LOCAL_BLACKLIST = path.join(__dirname, 'evolution_optout_blacklist.json');
const LOG_FILE = path.join(__dirname, 'lista_convite_whatsapp.log');
const LOCK_FILE = path.join(__dirname, 'lista_convite_whatsapp.pid.lock');

export const INVITE_TEXT = [
  'Olá! Tudo bem?',
  'Sou a Enfª Brisa, assistente virtual da Planta y Raiz, plataforma de telemedicina e cannabis medicinal.',
  'Profissionais de saúde podem se cadastrar grátis e atender pacientes por vídeo e chat: https://plantayraiz.com.br/cadastro-profissional?utm_source=whatsapp&utm_medium=convite&utm_campaign=lista-20261215',
  'O cadastro leva 3 minutos.',
  'Se não quiser receber, responda SAIR.',
  'Enfª Brisa, assistente virtual · Planta y Raiz',
].join('\n');

const mask = (n = '') => {
  const d = String(n).replace(/\D/g, '');
  return d.length > 6 ? `${d.slice(0, 4)}****${d.slice(-2)}` : '****';
};
const phoneKey = (raw = '') => {
  const d = String(raw || '').replace(/\D/g, '');
  return d.length >= 10 ? d.slice(-8) : '';
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function log(msg) {
  const line = `[${new Date().toISOString()}] ${msg}`;
  console.log(line);
  try { fs.appendFileSync(LOG_FILE, `${line}\n`); } catch { /* log é opcional */ }
}

/** Segunda a sábado, 09:00–18:59 em Brasília. */
export function isInviteWindow(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo', weekday: 'short', hour: '2-digit', hourCycle: 'h23',
  }).formatToParts(now);
  const wd = parts.find((p) => p.type === 'weekday')?.value;
  const hour = Number(parts.find((p) => p.type === 'hour')?.value);
  return wd !== 'Sun' && hour >= 9 && hour < 19;
}

function dbConfig() {
  const url = String(process.env.OUTREACH_SUPABASE_URL || process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const key = String(process.env.OUTREACH_SUPABASE_SERVICE_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '');
  // Só o banco oficial independente.
  if (!url || !key || !/wodtrijccrliolbsvtyk/.test(url)) return null;
  return { rest: `${url}/rest/v1`, key };
}

async function db(cfg, pathAndQuery, init = {}) {
  const res = await fetch(`${cfg.rest}/${pathAndQuery}`, {
    ...init,
    headers: { apikey: cfg.key, Authorization: `Bearer ${cfg.key}`, 'Content-Type': 'application/json', ...(init.headers || {}) },
  });
  if (!res.ok) throw new Error(`banco HTTP ${res.status}`);
  return res.status === 204 ? null : res.json().catch(() => null);
}

async function markLead(cfg, lead, result, extra = {}) {
  const metadata = { ...(lead.metadata || {}), convite_whatsapp: result, convite_whatsapp_em: new Date().toISOString(), ...extra };
  const body = { metadata, updated_at: new Date().toISOString() };
  if (result === 'enviado') body.status = 'contacted';
  if (result === 'bloqueado_saida') body.status = 'lost';
  await db(cfg, `leads?id=eq.${lead.id}`, { method: 'PATCH', body: JSON.stringify(body), headers: { Prefer: 'return=minimal' } });
}

async function blockedKeys(cfg) {
  const keys = new Set();
  const optouts = await db(cfg, 'whatsapp_optouts?select=jid_normalizado&limit=100000');
  for (const o of optouts || []) { const k = phoneKey(o.jid_normalizado); if (k) keys.add(k); }
  try {
    const raw = JSON.parse(fs.readFileSync(LOCAL_BLACKLIST, 'utf8'));
    const items = Array.isArray(raw) ? raw : Object.keys(raw || {});
    for (const it of items) { const k = phoneKey(typeof it === 'string' ? it : it?.jid || it?.phone); if (k) keys.add(k); }
  } catch { /* sem lista local */ }
  return keys;
}

function evo() {
  return {
    url: (process.env.EVOLUTION_URL_VPS || process.env.EVOLUTION_API_URL || 'https://whatsapp.plantayraiz.com.br').replace(/\/+$/, ''),
    key: process.env.EVOLUTION_API_KEY_VPS || process.env.EVOLUTION_API_KEY || '',
    instance: process.env.EVOLUTION_INSTANCE || 'plantayraiz',
  };
}

async function whatsappJid(number) {
  const { url, key, instance } = evo();
  const res = await fetch(`${url}/chat/whatsappNumbers/${encodeURIComponent(instance)}`, {
    method: 'POST', headers: { apikey: key, 'Content-Type': 'application/json' }, body: JSON.stringify({ numbers: [number] }),
  });
  if (!res.ok) throw new Error(`Evolution HTTP ${res.status}`);
  const data = await res.json();
  const hit = (Array.isArray(data) ? data : []).find((r) => r && r.exists);
  return hit ? String(hit.jid || '') : null;
}

async function sendText(number, text) {
  const { url, key, instance } = evo();
  const res = await fetch(`${url}/message/sendText/${encodeURIComponent(instance)}`, {
    method: 'POST', headers: { apikey: key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ number, text, options: { delay: 2000, presence: 'composing' } }),
  });
  if (!res.ok) throw new Error(`Evolution HTTP ${res.status}`);
}

async function alreadyProcessedKeys(cfg, excludeLeadId) {
  const keys = new Set();
  const rows = await db(
    cfg,
    `leads?select=id,whatsapp,metadata&source=eq.${encodeURIComponent(LIST_SOURCE)}&limit=5000`,
  );
  for (const r of rows || []) {
    if (r.id === excludeLeadId) continue;
    const status = String(r.metadata?.convite_whatsapp || '');
    if (status && !PENDING.includes(status)) {
      const k = phoneKey(r.whatsapp);
      if (k) keys.add(k);
    }
  }
  return keys;
}

const SHORT_QUESTION_TEXT =
  'Olá! Desculpa o incômodo, mas você já atende por telemedicina? Sim ou não?\nSe não quiser receber, responda SAIR.';

function resolveMessageText(lead) {
  if (process.env.LISTA_CONVITE_SHORT_QUESTION === 'true') return SHORT_QUESTION_TEXT;
  const custom = String(lead?.metadata?.mensagem_custom || '').trim();
  if (!custom) return INVITE_TEXT;
  return /\bSAIR\b/i.test(custom) ? custom : `${custom}\nSe não quiser receber, responda SAIR.`;
}

/** Um passo: devolve 'enviado' (espera 15 min), 'pulado' (tenta o próximo já), 'espera' ou 'fim'. */
async function step(cfg) {
  if (fs.existsSync(PAUSE_FILE)) return 'espera';
  if (!isInviteWindow()) return 'espera';
  const leads = await db(
    cfg,
    `leads?select=id,name,whatsapp,metadata&source=eq.${encodeURIComponent(LIST_SOURCE)}&metadata->>convite_whatsapp=in.(aguardando_confirmacao,pendente)&order=created_at.asc,id.asc&limit=500`,
  );
  const lead = (leads || []).find((l) => PENDING.includes(String(l.metadata?.convite_whatsapp || '')));
  if (!lead) return 'fim';
  const number = String(lead.whatsapp || '').replace(/\D/g, '');
  const [blocked, processed] = await Promise.all([blockedKeys(cfg), alreadyProcessedKeys(cfg, lead.id)]);
  if (!phoneKey(number)) { await markLead(cfg, lead, 'numero_invalido'); return 'pulado'; }
  if (blocked.has(phoneKey(number))) { await markLead(cfg, lead, 'bloqueado_saida'); log(`⛔ ${mask(number)} pediu para sair — não enviado`); return 'pulado'; }
  if (processed.has(phoneKey(number))) { await markLead(cfg, lead, 'duplicado_ja_enviado'); log(`↷ ${mask(number)} já processado antes — não repetido`); return 'pulado'; }
  const jid = await whatsappJid(number);
  if (!jid) { await markLead(cfg, lead, 'sem_whatsapp'); log(`↷ ${mask(number)} não tem WhatsApp`); return 'pulado'; }
  const textToSend = resolveMessageText(lead);
  const guard = preSendGuard(normalizeJid(jid).normalizedJid || jid, textToSend, {
    isOutreach: true, outreachHours: OUTREACH_HOURS, contact: { name: lead.name || '', phone: number }, crmConfirmed: false,
  });
  if (!guard.canSend) {
    log(`🛡️ ${mask(number)} barrado: ${guard.reason}`);
    if (/HOURS|DRY_RUN|PAUSE/.test(String(guard.reason))) return 'espera';
    await markLead(cfg, lead, 'barrado', { motivo: guard.reason });
    return 'pulado';
  }
  await sendText(number, textToSend);
  await markLead(cfg, lead, 'enviado');
  log(`✅ convite enviado para ${mask(number)}`);
  return 'enviado';
}

async function main() {
  try {
    const old = Number(fs.readFileSync(LOCK_FILE, 'utf8'));
    if (old && old !== process.pid) { try { process.kill(old, 0); log('Outro processo já está rodando. Saindo.'); process.exit(0); } catch { /* lock velho */ } }
  } catch { /* sem lock */ }
  fs.writeFileSync(LOCK_FILE, String(process.pid));
  const cfg = dbConfig();
  if (!cfg) { log('Banco oficial não configurado — nada é enviado.'); await sleep(60 * 60 * 1000); return; }
  log(`Iniciado: lista ${LIST_SOURCE}, 1 convite a cada ${CADENCE_MS / 60000} min, seg–sáb 09h–19h.`);
  for (;;) {
    let r;
    try { r = await step(cfg); } catch (e) { log(`⚠️ erro passageiro: ${e.message}`); r = 'erro'; }
    if (r === 'enviado') await sleep(CADENCE_MS);
    else if (r === 'pulado') await sleep(5000);
    else if (r === 'fim') { log('Lista concluída. Aguardando novos itens.'); await sleep(60 * 60 * 1000); }
    else await sleep(5 * 60 * 1000);
  }
}

// Sob o PM2 o argv[1] é o contêiner do PM2, então só não roda quando importado pelos testes.
if (!process.env.VITEST) main();
