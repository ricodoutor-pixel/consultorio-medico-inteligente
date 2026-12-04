import { randomUUID } from 'node:crypto';
import { appendFile, mkdir, open, readFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const LOGS_DIR = path.join(PROJECT_ROOT, 'logs');
export const CSV_HEADER = 'data_hora,endpoint,status_http,tempo_ms,observacao';
export const INTERVAL_MS = 30 * 60 * 1000;
export const DURATION_MS = 48 * 60 * 60 * 1000;
export const REQUEST_TIMEOUT_MS = 15 * 1000;
export const SITE_ORIGIN = 'https://plantayraiz.com.br';
export const OFFICIAL_SUPABASE_HOST = 'wodtrijccrliolbsvtyk.supabase.co';

const ENDPOINTS = {
  home: '/',
  blog: '/blog',
  retiredProfessional: '/profissionais/med-olivia-zimeri',
  supabaseAuth: 'supabase_auth_health',
};

const SUCCESS_OBSERVATIONS = new Set([
  'ok',
  'canonical_ok',
  'redirect_301',
  'not_found',
  'health_ok',
]);

class MonitorRequestError extends Error {
  constructor(kind) {
    super(kind);
    this.kind = kind;
  }
}

function isProcessAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code !== 'ESRCH';
  }
}

export async function acquireProcessLock(lockFile, isAlive = isProcessAlive) {
  await mkdir(path.dirname(lockFile), { recursive: true, mode: 0o700 });

  for (let attempt = 0; attempt < 2; attempt += 1) {
    const lockContent = JSON.stringify({
      pid: process.pid,
      startedAt: new Date().toISOString(),
      id: randomUUID(),
    });

    try {
      const handle = await open(lockFile, 'wx', 0o600);
      try {
        await handle.writeFile(lockContent, 'utf8');
      } finally {
        await handle.close();
      }

      return async () => {
        try {
          if ((await readFile(lockFile, 'utf8')) === lockContent) {
            await unlink(lockFile);
          }
        } catch (error) {
          if (error.code !== 'ENOENT') throw error;
        }
      };
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;

      let existing;
      try {
        existing = JSON.parse(await readFile(lockFile, 'utf8'));
      } catch (readError) {
        if (readError.code === 'ENOENT') continue;
        return null;
      }

      if (!Number.isInteger(existing.pid) || existing.pid <= 0 || isAlive(existing.pid)) {
        return null;
      }

      try {
        await unlink(lockFile);
      } catch (unlinkError) {
        if (unlinkError.code !== 'ENOENT') throw unlinkError;
      }
    }
  }

  return null;
}

function classifyRequestError(error, signal) {
  if (signal.aborted || error?.name === 'AbortError' || error?.name === 'TimeoutError') {
    return 'timeout';
  }

  const code = error?.cause?.code || error?.code;
  if (['ENOTFOUND', 'EAI_AGAIN', 'EAI_FAIL'].includes(code)) return 'dns_error';
  return 'network_error';
}

async function withTimeout(fetchImpl, url, options, timeoutMs, consumeResponse) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetchImpl(url, {
      ...options,
      signal: controller.signal,
    });
    return await consumeResponse(response);
  } catch (error) {
    if (error instanceof MonitorRequestError) throw error;
    throw new MonitorRequestError(classifyRequestError(error, controller.signal));
  } finally {
    clearTimeout(timer);
  }
}

function makeResult(status, success, observation) {
  return { status, success, observation };
}

async function checkHome(fetchImpl, timeoutMs) {
  return withTimeout(
    fetchImpl,
    new URL(ENDPOINTS.home, SITE_ORIGIN),
    { method: 'GET' },
    timeoutMs,
    async (response) => {
      await response.body?.cancel();
      return response.status === 200
        ? makeResult(response.status, true, 'ok')
        : makeResult(response.status, false, 'falha:unexpected_http_status');
    },
  );
}

async function checkBlog(fetchImpl, timeoutMs) {
  return withTimeout(
    fetchImpl,
    new URL(ENDPOINTS.blog, SITE_ORIGIN),
    { method: 'GET' },
    timeoutMs,
    async (response) => {
      const html = await response.text();
      if (response.status !== 200) {
        return makeResult(response.status, false, 'falha:unexpected_http_status');
      }

      const hasCanonical = /<link\b(?=[^>]*\brel=["']canonical["'])[^>]*>/i.test(html);
      return hasCanonical
        ? makeResult(response.status, true, 'canonical_ok')
        : makeResult(response.status, false, 'falha:canonical_missing');
    },
  );
}

async function checkRetiredProfessional(fetchImpl, timeoutMs) {
  return withTimeout(
    fetchImpl,
    new URL(ENDPOINTS.retiredProfessional, SITE_ORIGIN),
    { method: 'GET', redirect: 'manual' },
    timeoutMs,
    async (response) => {
      await response.body?.cancel();

      if (response.status === 404) {
        return makeResult(response.status, true, 'not_found');
      }

      if (response.status === 301) {
        const location = response.headers.get('location');
        if (!location) {
          return makeResult(response.status, false, 'falha:redirect_location_missing');
        }

        try {
          const target = new URL(location, SITE_ORIGIN);
          if (target.origin !== SITE_ORIGIN || target.pathname !== '/profissionais') {
            return makeResult(response.status, false, 'falha:redirect_target_unexpected');
          }
        } catch {
          return makeResult(response.status, false, 'falha:redirect_target_invalid');
        }

        return makeResult(response.status, true, 'redirect_301');
      }

      return makeResult(response.status, false, 'falha:unexpected_http_status');
    },
  );
}

function getSupabaseHealthUrl(value) {
  if (!value) return { error: 'supabase_url_missing' };

  try {
    const configuredUrl = new URL(value);
    if (
      configuredUrl.protocol !== 'https:' ||
      configuredUrl.hostname !== OFFICIAL_SUPABASE_HOST ||
      configuredUrl.username ||
      configuredUrl.password
    ) {
      return { error: 'supabase_url_invalid' };
    }

    return { url: new URL('/auth/v1/health', configuredUrl) };
  } catch {
    return { error: 'supabase_url_invalid' };
  }
}

function isValidHealthBody(body, contentType) {
  const trimmed = body.trim();
  if (!trimmed) return false;

  if (contentType.toLowerCase().includes('application/json')) {
    try {
      const parsed = JSON.parse(trimmed);
      return Boolean(
        parsed &&
        typeof parsed === 'object' &&
        !Array.isArray(parsed) &&
        Object.keys(parsed).length > 0 &&
        !parsed.error,
      );
    } catch {
      return false;
    }
  }

  return contentType.toLowerCase().includes('text/plain') && /^ok$/i.test(trimmed);
}

async function checkSupabaseAuth(fetchImpl, timeoutMs, supabaseUrl, supabaseApiKey) {
  const configured = getSupabaseHealthUrl(supabaseUrl);
  if (configured.error) {
    return makeResult(0, false, `falha:${configured.error}`);
  }

  return withTimeout(
    fetchImpl,
    configured.url,
    {
      method: 'GET',
      headers: supabaseApiKey ? { apikey: supabaseApiKey } : undefined,
    },
    timeoutMs,
    async (response) => {
      const body = await response.text();
      if (response.status !== 200) {
        return makeResult(response.status, false, 'falha:unexpected_http_status');
      }

      return isValidHealthBody(body, response.headers.get('content-type') || '')
        ? makeResult(response.status, true, 'health_ok')
        : makeResult(response.status, false, 'falha:invalid_supabase_response');
    },
  );
}

export function isSuccessfulObservation(observation) {
  return SUCCESS_OBSERVATIONS.has(observation);
}

export function serializeCsvRow(record) {
  return [
    record.data_hora,
    record.endpoint,
    record.status_http,
    record.tempo_ms,
    record.observacao,
  ]
    .map((value) => `"${String(value).replaceAll('"', '""')}"`)
    .join(',');
}

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];

    if (quoted) {
      if (char === '"' && text[index + 1] === '"') {
        field += '"';
        index += 1;
      } else if (char === '"') {
        quoted = false;
      } else {
        field += char;
      }
    } else if (char === '"' && field.length === 0) {
      quoted = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field.replace(/\r$/, ''));
      if (row.some((value) => value.length > 0)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += char;
    }
  }

  if (quoted) throw new Error('CSV contém um campo entre aspas sem fechamento.');
  if (field.length > 0 || row.length > 0) {
    row.push(field.replace(/\r$/, ''));
    if (row.some((value) => value.length > 0)) rows.push(row);
  }

  return rows;
}

async function ensureCsvHeader(csvPath) {
  try {
    const handle = await open(csvPath, 'wx', 0o600);
    try {
      await handle.writeFile(`${CSV_HEADER}\n`, 'utf8');
    } finally {
      await handle.close();
    }
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
  }
}

async function appendCycleLogs(logsDir, records) {
  await mkdir(logsDir, { recursive: true, mode: 0o700 });
  const csvPath = path.join(logsDir, 'monitoramento-48h.csv');
  const alertPath = path.join(logsDir, 'alertas-48h.log');

  await ensureCsvHeader(csvPath);
  await appendFile(
    csvPath,
    `${records.map(serializeCsvRow).join('\n')}\n`,
    { encoding: 'utf8', mode: 0o600 },
  );

  const failures = records.filter((record) => !isSuccessfulObservation(record.observacao));
  if (failures.length > 0) {
    const alertLines = failures.map(
      (record) =>
        `${record.data_hora} endpoint=${record.endpoint} status_http=${record.status_http} observacao=${record.observacao}`,
    );
    await appendFile(alertPath, `${alertLines.join('\n')}\n`, {
      encoding: 'utf8',
      mode: 0o600,
    });
  }

  return failures;
}

export function createMonitor({
  logsDir = LOGS_DIR,
  fetchImpl = globalThis.fetch,
  env = process.env,
  supabaseUrl = env.SUPABASE_URL,
  supabaseApiKey =
    env.SUPABASE_PUBLISHABLE_KEY ||
    env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    env.SUPABASE_ANON_KEY ||
    env.VITE_SUPABASE_ANON_KEY,
  timeoutMs = REQUEST_TIMEOUT_MS,
} = {}) {
  if (typeof fetchImpl !== 'function') {
    throw new TypeError('fetch não está disponível neste runtime.');
  }

  let inFlight = null;

  async function runCycle() {
    const checks = [
      [ENDPOINTS.home, () => checkHome(fetchImpl, timeoutMs)],
      [ENDPOINTS.blog, () => checkBlog(fetchImpl, timeoutMs)],
      [ENDPOINTS.retiredProfessional, () => checkRetiredProfessional(fetchImpl, timeoutMs)],
      [
        ENDPOINTS.supabaseAuth,
        () => checkSupabaseAuth(fetchImpl, timeoutMs, supabaseUrl, supabaseApiKey),
      ],
    ];
    const records = [];

    for (const [endpoint, check] of checks) {
      const started = Date.now();
      let result;
      try {
        result = await check();
      } catch (error) {
        const failure = error instanceof MonitorRequestError ? error.kind : 'monitor_error';
        if (!(error instanceof MonitorRequestError)) {
          console.error(`[monitor:48h] Falha interna verificando ${endpoint}.`);
        }
        result = makeResult(0, false, `falha:${failure}`);
      }

      records.push({
        data_hora: new Date(started).toISOString(),
        endpoint,
        status_http: result.status,
        tempo_ms: Math.max(0, Date.now() - started),
        observacao: result.observation,
      });
    }

    const failures = await appendCycleLogs(logsDir, records);
    return { records, failures, skipped: false };
  }

  return {
    runOnce() {
      if (inFlight) return Promise.resolve({ records: [], failures: [], skipped: true });

      inFlight = runCycle();
      return inFlight.finally(() => {
        inFlight = null;
      });
    },
  };
}

function sleep(ms, signal) {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }

    const finish = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', finish);
      resolve();
    };
    const timer = setTimeout(finish, ms);
    signal.addEventListener('abort', finish, { once: true });
  });
}

async function main() {
  const once = process.argv.includes('--once');
  const help = process.argv.includes('--help');
  if (help) {
    console.log('Uso: npm run monitor:48h [-- --once]');
    return;
  }

  const releaseLock = await acquireProcessLock(path.join(LOGS_DIR, '.monitoramento-48h.lock'));
  if (!releaseLock) {
    console.log('[monitor:48h] Já existe uma execução ativa; esta instância não iniciará.');
    return;
  }

  const monitor = createMonitor();
  const startedAt = Date.now();
  const deadline = startedAt + DURATION_MS;
  const stopController = new AbortController();
  const onStop = (signal) => {
    console.log(`[monitor:48h] Sinal ${signal} recebido; encerrando após a rodada atual.`);
    stopController.abort();
  };
  const onSigint = () => onStop('SIGINT');
  const onSigterm = () => onStop('SIGTERM');
  process.once('SIGINT', onSigint);
  process.once('SIGTERM', onSigterm);

  try {
    console.log(
      `[monitor:48h] Iniciado; intervalo ${INTERVAL_MS / 60000} min, duração 48 h, timeout ${REQUEST_TIMEOUT_MS / 1000} s.`,
    );
    let cycle = await monitor.runOnce();
    console.log(
      `[monitor:48h] Rodada concluída: ${cycle.records.length} verificações, ${cycle.failures.length} falhas.`,
    );

    if (once) return;

    let nextRunAt = startedAt + INTERVAL_MS;
    while (!stopController.signal.aborted && nextRunAt < deadline) {
      await sleep(Math.max(0, nextRunAt - Date.now()), stopController.signal);
      if (stopController.signal.aborted || Date.now() >= deadline) break;

      cycle = await monitor.runOnce();
      console.log(
        `[monitor:48h] Rodada concluída: ${cycle.records.length} verificações, ${cycle.failures.length} falhas.`,
      );

      nextRunAt += INTERVAL_MS;
      if (nextRunAt <= Date.now()) {
        const missedIntervals = Math.floor((Date.now() - nextRunAt) / INTERVAL_MS) + 1;
        nextRunAt += missedIntervals * INTERVAL_MS;
      }
    }

    console.log(
      stopController.signal.aborted
        ? '[monitor:48h] Monitoramento encerrado pelo operador.'
        : '[monitor:48h] Período de 48 h concluído.',
    );
  } finally {
    process.removeListener('SIGINT', onSigint);
    process.removeListener('SIGTERM', onSigterm);
    await releaseLock();
  }
}

const isMain =
  process.argv[1] &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isMain) {
  main().catch((error) => {
    const code = error?.code || 'unknown';
    console.error(`[monitor:48h] Execução interrompida (${code}).`);
    process.exitCode = 1;
  });
}
