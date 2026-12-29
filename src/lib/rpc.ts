import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

const LIMIT_MS = 8_000;

/** Chama uma função do banco que ainda não está em types.ts, que é gerado e não deve ser editado à mão. */
export async function rpc<T>(name: string, args?: Record<string, unknown>): Promise<T> {
  // Um pedido feito numa rede que caiu ficaria preso, sem deixar o seguinte sair quando ela volta.
  const { data, error } = await (supabase as unknown as SupabaseClient).rpc(name, args).abortSignal(AbortSignal.timeout(LIMIT_MS));
  if (error) throw error;
  return data;
}

/** Por que [rpc] falhou. PGRST202: a migração desta função ainda não foi aplicada no servidor. */
export const rpcFailure = (error: unknown) => ((error as { code?: string })?.code === "PGRST202" ? "unavailable" : "offline");
