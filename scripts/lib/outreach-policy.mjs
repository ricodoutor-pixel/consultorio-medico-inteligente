/**
 * scripts/lib/outreach-policy.mjs
 *
 * Regras de qualquer disparo ativo (WhatsApp ou e-mail), decididas pelo dono em 13/12/2026:
 *  1. só para quem se cadastrou como profissional E tem registro no conselho (CRM/CRO/CRMV...) preenchido;
 *  2. nunca para conta removida, recusada, suspensa ou na lista de bloqueio;
 *  3. no máximo 20 por dia, com intervalo aleatório entre envios;
 *  4. sempre com "Se não quiser receber, responda SAIR".
 *
 * A lista de elegíveis vem do banco oficial (Supabase independente). Sem acesso ao banco, nada sai.
 */

export const DAILY_OUTREACH_LIMIT = 20;
export const MIN_OUTREACH_GAP_MS = 20 * 60 * 1000;
export const MAX_OUTREACH_GAP_MS = 45 * 60 * 1000;
export const OPT_OUT_FOOTER = 'Se não quiser receber, responda SAIR.';

/** Intervalo aleatório entre dois envios (20 a 45 min). */
export function randomOutreachGapMs(random = Math.random) {
  const r = Math.min(Math.max(Number(random()) || 0, 0), 1);
  return Math.round(MIN_OUTREACH_GAP_MS + r * (MAX_OUTREACH_GAP_MS - MIN_OUTREACH_GAP_MS));
}

/** Garante a frase de saída no fim do texto. */
export function withOptOutFooter(text = '') {
  const body = String(text || '').trim();
  if (!body) return '';
  return /responda\s+\*?SAIR/i.test(body) ? body : `${body}\n${OPT_OUT_FOOTER}`;
}

/** Dia corrente em Brasília (AAAA-MM-DD), para a cota diária. */
export function brasiliaDay(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** Cota diária: guarda a contagem no estado do robô e zera na virada do dia em Brasília. */
export function dailyQuota(state, now = new Date(), limit = DAILY_OUTREACH_LIMIT) {
  const day = brasiliaDay(now);
  if (!state.outreachQuota || state.outreachQuota.day !== day) state.outreachQuota = { day, sent: 0 };
  return { day, sent: state.outreachQuota.sent, remaining: Math.max(0, limit - state.outreachQuota.sent), limit };
}

export function registerQuotaSend(state, now = new Date()) {
  dailyQuota(state, now);
  state.outreachQuota.sent += 1;
}

export const phoneKey = (raw = '') => {
  const digits = String(raw || '').replace(/\D/g, '');
  return digits.length >= 10 ? digits.slice(-8) : '';
};

const hasRegistry = (doc) => Boolean(String(doc?.crm || '').trim() || String(doc?.council_number || '').trim());

/**
 * Decide se um profissional cadastrado pode receber disparo. Recebe as linhas do banco já juntadas.
 * Devolve { eligible, reason }.
 */
export function professionalOutreachEligibility(row = {}, blocked = { phones: new Set(), emails: new Set() }) {
  if (!hasRegistry(row)) return { eligible: false, reason: 'sem_registro_no_conselho' };
  if (String(row.approval_status || '').toLowerCase() === 'rejected') return { eligible: false, reason: 'cadastro_recusado' };
  if (String(row.kyc_status || '').toLowerCase() === 'rejected') return { eligible: false, reason: 'documentos_recusados' };
  if (row.suspended_at) return { eligible: false, reason: 'suspenso' };
  const email = String(row.email || '').toLowerCase().trim();
  if (row.account_removed || row.banned || row.deleted || email.endsWith('erased.invalid')) {
    return { eligible: false, reason: 'conta_removida' };
  }
  if (/\b(cadastro|conta) (removid|excluid)/i.test(String(row.full_name || ''))) return { eligible: false, reason: 'conta_removida' };
  const pk = phoneKey(row.phone);
  if (pk && blocked.phones?.has(pk)) return { eligible: false, reason: 'lista_de_bloqueio' };
  if (email && blocked.emails?.has(email)) return { eligible: false, reason: 'lista_de_bloqueio' };
  return { eligible: true, reason: 'ok' };
}

function getOfficialDbConfig(env = process.env) {
  const url = String(env.OUTREACH_SUPABASE_URL || env.TARGET_SUPABASE_URL || '').replace(/\/+$/, '');
  const key = String(env.OUTREACH_SUPABASE_SERVICE_KEY || env.TARGET_SUPABASE_SERVICE_KEY || '');
  // Só o banco oficial independente: nunca o legado nem o Lovable Cloud.
  if (!url || !key || !/wodtrijccrliolbsvtyk/.test(url)) return null;
  return { url, key };
}

async function getJson(fetchImpl, url, key) {
  const res = await fetchImpl(url, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/**
 * Lista de profissionais elegíveis, do banco oficial. Devolve null se o banco não estiver acessível
 * (quem chama não envia nada nesse caso).
 */
export async function loadEligibleProfessionals({ env = process.env, fetchImpl = fetch, extraBlockedPhones = [], extraBlockedEmails = [] } = {}) {
  const cfg = getOfficialDbConfig(env);
  if (!cfg) return null;
  try {
    const rest = `${cfg.url}/rest/v1`;
    const doctors = await getJson(fetchImpl, `${rest}/doctors?select=id,user_id,crm,crm_state,council_type,council_number,approval_status,kyc_status,suspended_at&limit=5000`, cfg.key);
    const ids = [...new Set(doctors.map((d) => d.user_id).filter(Boolean))];
    const profiles = ids.length
      ? await getJson(fetchImpl, `${rest}/profiles?select=id,full_name,phone&id=in.(${ids.join(',')})`, cfg.key)
      : [];
    const users = new Map();
    for (let page = 1; page <= 20; page++) {
      const data = await getJson(fetchImpl, `${cfg.url}/auth/v1/admin/users?page=${page}&per_page=1000`, cfg.key);
      const list = Array.isArray(data?.users) ? data.users : [];
      for (const u of list) users.set(u.id, u);
      if (list.length < 1000) break;
    }
    const suppressed = await getJson(fetchImpl, `${rest}/suppressed_emails?select=email&limit=100000`, cfg.key).catch(() => []);
    let optouts = [];
    try {
      optouts = await getJson(fetchImpl, `${rest}/whatsapp_optouts?select=jid_normalizado&limit=100000`, cfg.key);
    } catch {
      optouts = [];
    }
    const blocked = {
      phones: new Set([...optouts.map((o) => phoneKey(o.jid_normalizado)), ...extraBlockedPhones.map(phoneKey)].filter(Boolean)),
      emails: new Set([...suppressed.map((s) => String(s.email || '').toLowerCase().trim()), ...extraBlockedEmails.map((e) => String(e || '').toLowerCase().trim())].filter(Boolean)),
    };
    const profileById = new Map(profiles.map((p) => [p.id, p]));
    const eligible = [];
    for (const d of doctors) {
      const p = profileById.get(d.user_id) || {};
      const u = users.get(d.user_id) || null;
      const row = {
        ...d,
        full_name: p.full_name || '',
        phone: p.phone || u?.phone || '',
        email: u?.email || '',
        account_removed: !u || Boolean(u.user_metadata?.erased_lgpd),
        banned: Boolean(u?.banned_until && Date.parse(u.banned_until) > Date.now()),
        deleted: Boolean(u?.deleted_at),
      };
      const check = professionalOutreachEligibility(row, blocked);
      if (check.eligible) {
        eligible.push({
          name: row.full_name,
          phone: row.phone,
          email: row.email,
          crm: d.crm || d.council_number || '',
          crmState: d.crm_state || '',
          councilType: d.council_type || 'CRM',
          crmConfirmed: true,
          registeredProfessional: true,
          source: 'cadastro_profissional_oficial',
        });
      }
    }
    return eligible;
  } catch {
    return null;
  }
}
