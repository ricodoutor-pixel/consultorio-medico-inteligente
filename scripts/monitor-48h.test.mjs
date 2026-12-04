import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  CSV_HEADER,
  OFFICIAL_SUPABASE_HOST,
  acquireProcessLock,
  createMonitor,
} from './monitor-48h.mjs';

const SUPABASE_URL = `https://${OFFICIAL_SUPABASE_HOST}`;
const BLOG_CANONICAL = '<link rel="canonical" href="https://plantayraiz.com.br/blog">';

async function makeLogsDir() {
  return mkdtemp(path.join(os.tmpdir(), 'monitor-48h-'));
}

function standardFetch(overrides = {}) {
  return async (input, options) => {
    const pathname = new URL(input).pathname;
    if (overrides[pathname]) return overrides[pathname](input, options);
    if (pathname === '/') return new Response('home', { status: 200 });
    if (pathname === '/blog') return new Response(BLOG_CANONICAL, { status: 200 });
    if (pathname === '/profissionais/med-olivia-zimeri') {
      return new Response(null, {
        status: 301,
        headers: { location: '/profissionais?aviso=indisponivel' },
      });
    }
    if (pathname === '/auth/v1/health') {
      return new Response(JSON.stringify({ version: 'test' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }
    throw new Error('Unexpected mocked endpoint');
  };
}

test('GET / 200 is recorded as successful', async () => {
  const logsDir = await makeLogsDir();
  try {
    const monitor = createMonitor({ logsDir, fetchImpl: standardFetch(), supabaseUrl: SUPABASE_URL });
    const result = await monitor.runOnce();
    const home = result.records.find((record) => record.endpoint === '/');

    assert.equal(home.status_http, 200);
    assert.equal(home.observacao, 'ok');
  } finally {
    await rm(logsDir, { recursive: true, force: true });
  }
});

test('retired professional accepts 301 and 404, but never 200', async (t) => {
  for (const status of [301, 404]) {
    await t.test(`status ${status}`, async () => {
      const logsDir = await makeLogsDir();
      try {
        const fetchImpl = standardFetch({
          '/profissionais/med-olivia-zimeri': () =>
            new Response(null, {
              status,
              headers: status === 301 ? { location: '/profissionais' } : {},
            }),
        });
        const monitor = createMonitor({ logsDir, fetchImpl, supabaseUrl: SUPABASE_URL });
        const result = await monitor.runOnce();
        const row = result.records.find(
          (record) => record.endpoint === '/profissionais/med-olivia-zimeri',
        );

        assert.equal(row.status_http, status);
        assert.ok(!row.observacao.startsWith('falha:'));
      } finally {
        await rm(logsDir, { recursive: true, force: true });
      }
    });
  }

  const logsDir = await makeLogsDir();
  try {
    const fetchImpl = standardFetch({
      '/profissionais/med-olivia-zimeri': () => new Response('SPA', { status: 200 }),
    });
    const monitor = createMonitor({ logsDir, fetchImpl, supabaseUrl: SUPABASE_URL });
    const result = await monitor.runOnce();
    const row = result.records.find(
      (record) => record.endpoint === '/profissionais/med-olivia-zimeri',
    );

    assert.equal(row.status_http, 200);
    assert.equal(row.observacao, 'falha:unexpected_http_status');
  } finally {
    await rm(logsDir, { recursive: true, force: true });
  }
});

test('timeout is recorded as a failure without exposing the request URL', async () => {
  const logsDir = await makeLogsDir();
  try {
    const fetchImpl = standardFetch({
      '/': (_input, options) =>
        new Promise((_, reject) => {
          options.signal.addEventListener(
            'abort',
            () => {
              const error = new Error('secret URL must not be written');
              error.name = 'AbortError';
              reject(error);
            },
            { once: true },
          );
        }),
    });
    const monitor = createMonitor({
      logsDir,
      fetchImpl,
      supabaseUrl: SUPABASE_URL,
      timeoutMs: 10,
    });
    const result = await monitor.runOnce();
    const row = result.records.find((record) => record.endpoint === '/');
    const alerts = await readFile(path.join(logsDir, 'alertas-48h.log'), 'utf8');

    assert.equal(row.status_http, 0);
    assert.equal(row.observacao, 'falha:timeout');
    assert.match(alerts, /falha:timeout/);
    assert.doesNotMatch(alerts, /secret URL/);
  } finally {
    await rm(logsDir, { recursive: true, force: true });
  }
});

test('DNS failures are classified and alerted', async () => {
  const logsDir = await makeLogsDir();
  try {
    const fetchImpl = standardFetch({
      '/': () => {
        const error = new Error('host lookup failed');
        error.code = 'ENOTFOUND';
        throw error;
      },
    });
    const monitor = createMonitor({ logsDir, fetchImpl, supabaseUrl: SUPABASE_URL });
    const result = await monitor.runOnce();
    const row = result.records.find((record) => record.endpoint === '/');

    assert.equal(row.observacao, 'falha:dns_error');
    assert.match(await readFile(path.join(logsDir, 'alertas-48h.log'), 'utf8'), /falha:dns_error/);
  } finally {
    await rm(logsDir, { recursive: true, force: true });
  }
});

test('alert log is not created when all checks succeed', async () => {
  const logsDir = await makeLogsDir();
  try {
    const monitor = createMonitor({ logsDir, fetchImpl: standardFetch(), supabaseUrl: SUPABASE_URL });
    await monitor.runOnce();

    await assert.rejects(readFile(path.join(logsDir, 'alertas-48h.log')), { code: 'ENOENT' });
  } finally {
    await rm(logsDir, { recursive: true, force: true });
  }
});

test('invalid Supabase health response is recorded as a failure', async () => {
  const logsDir = await makeLogsDir();
  try {
    const fetchImpl = standardFetch({
      '/auth/v1/health': () =>
        new Response('not-json', {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
    });
    const monitor = createMonitor({ logsDir, fetchImpl, supabaseUrl: SUPABASE_URL });
    const result = await monitor.runOnce();
    const row = result.records.find((record) => record.endpoint === 'supabase_auth_health');

    assert.equal(row.status_http, 200);
    assert.equal(row.observacao, 'falha:invalid_supabase_response');
  } finally {
    await rm(logsDir, { recursive: true, force: true });
  }
});

test('Supabase health uses the existing publishable key without logging it', async () => {
  const logsDir = await makeLogsDir();
  const publishableKey = 'existing-publishable-test-key';
  const fetchImpl = standardFetch({
    '/auth/v1/health': (_input, options) => {
      assert.equal(new Headers(options.headers).get('apikey'), publishableKey);
      return new Response(JSON.stringify({ version: 'test' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    },
  });

  try {
    const monitor = createMonitor({
      logsDir,
      fetchImpl,
      env: {
        SUPABASE_URL,
        SUPABASE_PUBLISHABLE_KEY: publishableKey,
      },
    });
    const result = await monitor.runOnce();
    const auth = result.records.find((record) => record.endpoint === 'supabase_auth_health');
    const csv = await readFile(path.join(logsDir, 'monitoramento-48h.csv'), 'utf8');

    assert.equal(auth.status_http, 200);
    assert.equal(auth.observacao, 'health_ok');
    assert.doesNotMatch(csv, new RegExp(publishableKey));
  } finally {
    await rm(logsDir, { recursive: true, force: true });
  }
});

test('missing blog canonical is recorded as a failure', async () => {
  const logsDir = await makeLogsDir();
  try {
    const fetchImpl = standardFetch({
      '/blog': () => new Response('<h1>Blog</h1>', { status: 200 }),
    });
    const monitor = createMonitor({ logsDir, fetchImpl, supabaseUrl: SUPABASE_URL });
    const result = await monitor.runOnce();
    const row = result.records.find((record) => record.endpoint === '/blog');

    assert.equal(row.status_http, 200);
    assert.equal(row.observacao, 'falha:canonical_missing');
  } finally {
    await rm(logsDir, { recursive: true, force: true });
  }
});

test('CSV header is written once across multiple rounds', async () => {
  const logsDir = await makeLogsDir();
  try {
    const monitor = createMonitor({ logsDir, fetchImpl: standardFetch(), supabaseUrl: SUPABASE_URL });
    await monitor.runOnce();
    await monitor.runOnce();
    const csv = await readFile(path.join(logsDir, 'monitoramento-48h.csv'), 'utf8');

    assert.equal(csv.split(/\r?\n/).filter((line) => line === CSV_HEADER).length, 1);
    assert.equal(csv.trim().split(/\r?\n/).length, 9);
  } finally {
    await rm(logsDir, { recursive: true, force: true });
  }
});

test('a concurrent round is skipped while the active round is running', async () => {
  const logsDir = await makeLogsDir();
  let releaseFirstRequest;
  let firstRequestStarted;
  const firstStarted = new Promise((resolve) => {
    firstRequestStarted = resolve;
  });
  let calls = 0;
  const fetchImpl = standardFetch({
    '/': () =>
      new Promise((resolve) => {
        calls += 1;
        firstRequestStarted();
        releaseFirstRequest = () => resolve(new Response('home', { status: 200 }));
      }),
  });

  try {
    const monitor = createMonitor({ logsDir, fetchImpl, supabaseUrl: SUPABASE_URL });
    const first = monitor.runOnce();
    await firstStarted;
    const second = await monitor.runOnce();

    assert.equal(second.skipped, true);
    releaseFirstRequest();
    const result = await first;
    assert.equal(result.records.length, 4);
    assert.equal(calls, 1);
  } finally {
    await rm(logsDir, { recursive: true, force: true });
  }
});

test('process lock prevents another monitor process and releases cleanly', async () => {
  const logsDir = await makeLogsDir();
  const lockFile = path.join(logsDir, '.monitor.lock');
  try {
    const release = await acquireProcessLock(lockFile);
    assert.equal(typeof release, 'function');
    assert.equal(await acquireProcessLock(lockFile), null);
    await release();
    assert.equal(typeof (await acquireProcessLock(lockFile)), 'function');
  } finally {
    await rm(logsDir, { recursive: true, force: true });
  }
});
