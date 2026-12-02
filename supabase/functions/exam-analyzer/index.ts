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
  return route(req);
});
