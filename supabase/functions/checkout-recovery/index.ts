// Não publicada (limite de 100 funções): em produção a recuperação roda em
// consultation-reminders?scope=checkout. Mantida como ponto de entrada equivalente.
import { createClient } from "npm:@supabase/supabase-js@2";
import { getCorsHeaders } from "../_shared/cors.ts";
import { requireServiceAuth } from "../_shared/service-auth.ts";
import { notifyRecipientOnce } from "../_shared/payment-notify.ts";
import { listWhatsAppOptOutJids } from "../_shared/whatsapp-suppression.ts";
import { runCheckoutRecovery, verifyMercadoPagoPending } from "../_shared/checkout-recovery.ts";

const json = (body: unknown, status: number, headers: Record<string, string>) =>
  new Response(JSON.stringify(body), { status, headers: { ...headers, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405, corsHeaders);
  const authError = requireServiceAuth(req, corsHeaders);
  if (authError) return authError;

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const token = Deno.env.get("MERCADO_PAGO_ACCESS_TOKEN");
  if (!supabaseUrl || !serviceRoleKey || !token) return json({ error: "Recovery service is not configured" }, 503, corsHeaders);

  const sb = createClient(supabaseUrl, serviceRoleKey);
  let optOutJids: string[];
  try {
    optOutJids = await listWhatsAppOptOutJids(sb);
  } catch {
    return json({ error: "Unable to verify WhatsApp suppression" }, 503, corsHeaders);
  }
  const result = await runCheckoutRecovery({
    sb,
    now: new Date(),
    optOutJids,
    verifyPayment: (id, ref, amount) => verifyMercadoPagoPending(id, ref, amount, token),
    notifyOnce: (input) => notifyRecipientOnce(sb, input),
  });
  return json({ ok: result.errors.length === 0, ...result }, 200, corsHeaders);
});
