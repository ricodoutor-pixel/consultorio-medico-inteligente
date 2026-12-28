import { hasEmergency, invalidTriageFields, TRIAGE_KEYS } from "../../supabase/functions/_shared/orientation-triage";

export const TRIAGE_STORAGE_KEY = "pyr_ot_triage";

export function readLocalTriage(): Record<string, string> {
  try {
    const value = JSON.parse(sessionStorage.getItem(TRIAGE_STORAGE_KEY) || "{}");
    if (!value || typeof value !== "object" || Array.isArray(value)) return {};
    return Object.fromEntries(TRIAGE_KEYS.filter(key => typeof value[key] === "string").map(key => [key, value[key]]));
  } catch { return {}; }
}

export function saveLocalTriage(answers: Record<string, string>): void {
  sessionStorage.setItem(TRIAGE_STORAGE_KEY, JSON.stringify(answers));
}

export function localTriagePhase(answers: Record<string, string>): "intro" | "triage" | "checkout" | "emergency" {
  if (hasEmergency(answers)) return "emergency";
  if (invalidTriageFields(answers).length === 0) return "checkout";
  return Object.keys(answers).length ? "triage" : "intro";
}