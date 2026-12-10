// Mesmo código que já roda em brisa-whatsapp-qr. NÃO publicar enquanto o projeto estiver no teto de 100 funções.
import { handleClinicAgent } from "../_shared/clinic-agent.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  return (await handleClinicAgent(req, cors)) ?? new Response(JSON.stringify({ error: "Ação desconhecida" }), {
    status: 400, headers: { ...cors, "Content-Type": "application/json" },
  });
});
