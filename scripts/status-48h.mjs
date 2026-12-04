import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { CSV_HEADER, LOGS_DIR, isSuccessfulObservation, parseCsv } from './monitor-48h.mjs';

const DEFAULT_CSV = path.join(LOGS_DIR, 'monitoramento-48h.csv');

export async function readMonitorStats(csvPath = DEFAULT_CSV) {
  let content;
  try {
    content = await readFile(csvPath, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') {
      return {
        records: [],
        start: null,
        end: null,
        last: null,
        successes: 0,
        failures: 0,
        failuresByEndpoint: new Map(),
      };
    }
    throw error;
  }

  const rows = parseCsv(content);
  if (rows.length === 0 || rows[0].join(',') !== CSV_HEADER) {
    throw new Error('Cabeçalho CSV do monitoramento está ausente ou inválido.');
  }

  const records = rows.slice(1).map((row, index) => {
    if (row.length !== 5) {
      throw new Error(`Linha CSV ${index + 2} tem ${row.length} colunas; esperado: 5.`);
    }
    if (!Number.isFinite(Date.parse(row[0]))) {
      throw new Error(`Data inválida na linha CSV ${index + 2}.`);
    }

    return {
      data_hora: row[0],
      endpoint: row[1],
      status_http: row[2],
      tempo_ms: row[3],
      observacao: row[4],
    };
  });

  const ordered = [...records].sort((a, b) => a.data_hora.localeCompare(b.data_hora));
  const failuresByEndpoint = new Map();
  let successes = 0;
  let failures = 0;

  for (const record of records) {
    if (isSuccessfulObservation(record.observacao)) {
      successes += 1;
    } else {
      failures += 1;
      failuresByEndpoint.set(
        record.endpoint,
        (failuresByEndpoint.get(record.endpoint) || 0) + 1,
      );
    }
  }

  return {
    records,
    start: ordered[0]?.data_hora || null,
    end: ordered.at(-1)?.data_hora || null,
    last: ordered.at(-1) || null,
    successes,
    failures,
    failuresByEndpoint,
  };
}

export function formatMonitorStats(stats) {
  const total = stats.records.length;
  const successRate = total === 0 ? 0 : (stats.successes / total) * 100;
  const failureRate = total === 0 ? 0 : (stats.failures / total) * 100;
  const period = stats.start
    ? `${stats.start} — ${stats.end}`
    : 'ainda não iniciado';
  const failuresByEndpoint =
    stats.failuresByEndpoint.size === 0
      ? 'nenhuma'
      : [...stats.failuresByEndpoint.entries()]
          .sort(([endpointA], [endpointB]) => endpointA.localeCompare(endpointB))
          .map(([endpoint, count]) => `${endpoint}: ${count}`)
          .join('; ');
  const last = stats.last
    ? `${stats.last.data_hora} (${stats.last.endpoint})`
    : 'nenhuma';

  return [
    `Período monitorado: ${period}`,
    `Total de requisições: ${total}`,
    `Total de sucessos: ${stats.successes}`,
    `Total de falhas: ${stats.failures}`,
    `Taxa de sucesso: ${successRate.toFixed(2)}%`,
    `Taxa de falha: ${failureRate.toFixed(2)}%`,
    `Falhas por endpoint: ${failuresByEndpoint}`,
    `Última verificação: ${last}`,
  ].join('\n');
}

async function main() {
  const stats = await readMonitorStats();
  console.log(formatMonitorStats(stats));
}

const isMain =
  process.argv[1] &&
  pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isMain) {
  main().catch((error) => {
    console.error(`[status:48h] Não foi possível ler o relatório: ${error.message}`);
    process.exitCode = 1;
  });
}
