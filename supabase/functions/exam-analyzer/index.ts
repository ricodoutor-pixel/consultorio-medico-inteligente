// Função agrupada dos exames digitais (independência, 01/12/2026).
// O projeto oficial tem limite de 100 funções; os 5 exames compartilham uma vaga.
// O site escolhe o exame por ?fn=<nome> (src/lib/functions-router.ts);
// cada exame mantém sua própria autenticação, limite de uso e prompt.
import { corsHeaders } from "../_shared/cors.ts";
import { handler as activityCardio } from "../analyze-activity-cardio/handler.ts";
import { handler as heartSound } from "../analyze-heart-sound/handler.ts";
import { handler as lungSound } from "../analyze-lung-sound/handler.ts";
import { handler as tremor } from "../analyze-tremor/handler.ts";
import { handler as urineDipstick } from "../analyze-urine-dipstick/handler.ts";

const ROUTES: Record<string, (req: Request) => Promise<Response>> = {
  "analyze-activity-cardio": activityCardio,
  "analyze-heart-sound": heartSound,
  "analyze-lung-sound": lungSound,
  "analyze-tremor": tremor,
  "analyze-urine-dipstick": urineDipstick,
};

Deno.serve((req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const fn = new URL(req.url).searchParams.get("fn") ?? "";
  const route = ROUTES[fn];
  if (!route) {
    return new Response(JSON.stringify({ error: "Exame desconhecido" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
  return route(req).then((res) => {
    if (res.ok) countExam(fn, res.clone());
    return res;
  });
});

/** Conta análises e recusas por dia (exam_triage_daily), sem dado pessoal; nunca atrasa a resposta. */
function countExam(fn: string, res: Response) {
  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!url || !key) return;
  const task = res
    .json()
    .then((body) =>
      fetch(`${url}/rest/v1/rpc/record_exam_triage`, {
        method: "POST",
        headers: { apikey: key, Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ p_exam: fn, p_insufficient: body?.insufficientSample === true }),
        signal: AbortSignal.timeout(5000),
      }),
    )
    .then((r) => r.body?.cancel())
    .catch((e) => console.warn("[exam-analyzer] contagem diária falhou", e?.message ?? e));
  // deno-lint-ignore no-explicit-any
  (globalThis as any).EdgeRuntime?.waitUntil?.(task);
}
