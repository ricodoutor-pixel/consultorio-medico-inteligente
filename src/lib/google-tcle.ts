// TCLE no login com Google (Dr. Edilson, 03/12/2026): o botão só funciona depois de marcar a caixa do TCLE,
// e o aceite é gravado com a data e a hora em que a caixa foi marcada (no primeiro login da conta nova).
import type { PendingSignup } from "@/lib/pending-signup";

const KEY = "pr_pending_tcle";
export const TCLE_VERSION = "2026.1";

export function rememberGoogleTcle(country?: string | null): void {
  try {
    const tcle: NonNullable<PendingSignup["tcle"]> = {
      version: TCLE_VERSION,
      accepted_at: new Date().toISOString(),
      checks: { read: true, limitations: true, privacy: true, ai: true, country: country || null, via: "google" },
      user_agent: typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 400) : null,
    };
    localStorage.setItem(KEY, JSON.stringify(tcle));
  } catch {
    // armazenamento indisponível: o botão do Google continua travado até a caixa ser marcada
  }
}

export function forgetGoogleTcle(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

export function readGoogleTcle(): PendingSignup["tcle"] | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const t = JSON.parse(raw);
    if (t?.version !== TCLE_VERSION || typeof t.accepted_at !== "string" || Number.isNaN(Date.parse(t.accepted_at))) return null;
    return t;
  } catch {
    return null;
  }
}
