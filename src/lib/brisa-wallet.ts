import { supabase } from "@/integrations/supabase/client";

/** Quem pensa pela Brisa: `carbon` é o Gemini mais capaz; `helium`, o mais barato que também age na tela. */
export type Model = "carbon" | "helium";

/** Em reais por milhão de tokens, já com o ganho da plataforma. */
export interface Price { input: number; cached: number; output: number }

export interface Wallet {
  open: boolean;
  /** Ela avalia se uma mensagem é grave e toca o alarme. Quem liga é o proprietário, no banco. */
  health_alarm: boolean;
  /** Em milionésimos de real. */
  balance: number;
  /** Pix gerado e ainda não pago. */
  pending: { topup: string; cents: number } | null;
  statement: { day: string; kind: "recarga" | "uso" | "estorno" | "ajuste"; amount: number; count: number }[];
  margin: number;
  dollar: number;
  dollar_on: string;
  prices: Record<Model, Price>;
}

export interface Pix { topup: string; cents: number; qr_code: string; qr_code_base64: string }

export const TOPUPS = [2_000, 5_000, 10_000];

export const reais = (micros: number) => (micros / 1_000_000).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** O servidor da Brisa (supabase/functions/_shared/brisa-celular.ts). Uma recusa vem em `error`; sem rede, "offline". */
export async function callBrisa<T extends object>(route: "passo" | "saldo" | "recarga", body: object = {}): Promise<T & { error?: string }> {
  const { data, error } = await supabase.functions.invoke(`ai-gateway/brisa-celular/${route}`, { body });
  if (!error) return data;
  const reply = await (error as { context?: Response }).context?.json?.().catch(() => null);
  return typeof reply?.error === "string" ? reply : { error: "offline" } as T & { error: string };
}
