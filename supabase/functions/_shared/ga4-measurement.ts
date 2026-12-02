// GA4 Measurement Protocol (servidor -> Google Analytics), 02/12/2026.
// Usado pelo mercadopago-webhook para o evento "pagamento_aprovado".
// Sem dados pessoais: só tipo do serviço, valor e moeda. Nunca bloqueia nem derruba o pagamento.
//
// Segredos (Supabase > Edge Functions > Secrets; o Dr. Edilson cola):
//   GA4_API_SECRET       GA4 > Administrador > Fluxos de dados > Web > Chaves secretas da API do Measurement Protocol
//   GA4_MEASUREMENT_ID   opcional (padrão G-QY3HFCG64L)
// Sem GA4_API_SECRET o envio é simplesmente ignorado.

// deno-lint-ignore no-explicit-any
type Sb = any;

/** Tipo do serviço a partir do external_reference, sem identificadores (ex.: "orientacao", "plano"). */
export function paymentKind(externalReference: unknown, metadata?: Record<string, unknown>): string {
  const fromMeta = typeof metadata?.module === "string" ? metadata.module : typeof metadata?.type === "string" ? metadata.type : "";
  const raw = String(fromMeta || externalReference || "").toLowerCase();
  const first = raw.split(/[:|/]/)[0] ?? "";
  // tira números/UUIDs e mantém só letras e "_"
  const kind = first.replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/g, "").replace(/[^a-z_]/g, "").replace(/_+$/g, "").slice(0, 32);
  return kind || "outro";
}

export function buildPagamentoAprovadoPayload(paymentId: string, amount: number, kind: string, nowMs = Date.now()) {
  return {
    // client_id pseudônimo derivado só do id do pagamento (não identifica a pessoa)
    client_id: `${String(paymentId).replace(/\D/g, "").slice(-12) || "0"}.${Math.floor(nowMs / 1000)}`,
    non_personalized_ads: true,
    events: [
      {
        name: "pagamento_aprovado",
        params: {
          value: Math.round(Number(amount || 0) * 100) / 100,
          currency: "BRL",
          tipo_servico: kind,
          transaction_id: `mp_${paymentId}`,
          engagement_time_msec: 1,
        },
      },
    ],
  };
}

/**
 * Envia "pagamento_aprovado" uma única vez por pagamento.
 * A trava de duplicidade usa webhook_events (event_id único): ga4:pagamento_aprovado:<id>.
 */
export async function sendPagamentoAprovadoOnce(
  sb: Sb,
  p: { paymentId: string; amount: number; externalReference?: unknown; metadata?: Record<string, unknown> },
): Promise<"sent" | "duplicate" | "skipped" | "error"> {
  try {
    const env = (globalThis as { Deno?: { env: { get(k: string): string | undefined } } }).Deno?.env;
    const secret = env?.get("GA4_API_SECRET");
    if (!secret) return "skipped";
    const measurementId = env?.get("GA4_MEASUREMENT_ID") || "G-QY3HFCG64L";

    const { error: claimErr } = await sb.from("webhook_events").insert({
      gateway: "ga4",
      event_id: `ga4:pagamento_aprovado:${p.paymentId}`,
      event_type: "pagamento_aprovado",
      // referência própria: o reprocessamento manual do webhook apaga as linhas do pagamento,
      // mas não esta, então o evento não é contado duas vezes.
      external_reference: `ga4:${p.paymentId}`,
      payload: {},
    });
    if (claimErr) return claimErr.code === "23505" ? "duplicate" : "error";

    const body = buildPagamentoAprovadoPayload(p.paymentId, p.amount, paymentKind(p.externalReference, p.metadata));
    const res = await fetch(
      `https://www.google-analytics.com/mp/collect?measurement_id=${encodeURIComponent(measurementId)}&api_secret=${encodeURIComponent(secret)}`,
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(4000) },
    );
    await res.body?.cancel();
    return res.ok ? "sent" : "error";
  } catch (e) {
    console.warn("[ga4] pagamento_aprovado não enviado:", (e as Error)?.message ?? e);
    return "error";
  }
}
