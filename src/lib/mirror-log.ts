import type { Question } from "@/lib/mirror-control";

/**
 * O que cada pergunta de confirmação do espelhamento virou, guardado só neste navegador e separado por conta. Fica a hora,
 * o aplicativo e o que a pessoa decidiu; a mensagem e o contato, nunca.
 */
export interface LogEntry {
  at: number;
  app: string;
  kind: Question["kind"];
  /** `failed`: a pessoa confirmou, mas o celular não disse que fez. */
  result: "done" | "cancelled" | "failed";
}

export const MAX_ENTRIES = 200;
const keyFor = (userId: string) => `espelho:registro:${userId}`;

/** Do mais novo ao mais antigo. */
export function readLog(userId: string): LogEntry[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(keyFor(userId)) ?? "[]");
    return Array.isArray(stored) ? stored : [];
  } catch {
    return []; // navegador que bloqueia o armazenamento
  }
}

export function addToLog(userId: string, { app, kind, result }: Omit<LogEntry, "at">): LogEntry[] {
  const entries = [{ at: Date.now(), app, kind, result }, ...readLog(userId)].slice(0, MAX_ENTRIES);
  try {
    localStorage.setItem(keyFor(userId), JSON.stringify(entries));
  } catch {
    // Sem armazenamento, o registro vale só enquanto a página estiver aberta.
  }
  return entries;
}

export function clearLog(userId: string): LogEntry[] {
  try {
    localStorage.removeItem(keyFor(userId));
  } catch {
    // Nada foi guardado.
  }
  return [];
}
