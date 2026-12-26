// Orientação do Claude durante o espelhamento do celular. Desligada até existir ANTHROPIC_API_KEY neste ambiente e o
// endereço desta função no cofre do banco (MIRROR_ASSIST_URL). Ver docs/ESPELHAMENTO_ANDROID.md.
import Anthropic from "npm:@anthropic-ai/sdk@1.25.0";
import { getCorsHeaders } from "../_shared/cors.ts";
import { type AssistRequest, authorizeInDatabase, handleAssist, messagesFor, SYSTEM } from "../_shared/mirror-assist.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const PUBLIC_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
const claude = new Anthropic({ timeout: 90_000, maxRetries: 1 });

async function ask(request: AssistRequest): Promise<string | null> {
  const message = await claude.beta.messages.create({
    model: "claude-opus-5-6",
    max_tokens: 8_000,
    output_config: { effort: "medium" },
    // Se um filtro de segurança recusar por engano, a própria API tenta o modelo substituto recomendado.
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    system: SYSTEM,
    messages: messagesFor(request),
  });
  // Só números, para acompanhar o custo: nada do conteúdo.
  console.log(`[mirror-assist] ${message.model} entrada=${message.usage.input_tokens} saida=${message.usage.output_tokens} fim=${message.stop_reason}`);
  if (message.stop_reason === "refusal") return null;
  return message.content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("\n").trim() || null;
}

Deno.serve((req) =>
  handleAssist(req, getCorsHeaders(req), {
    authorize: (session, authorization) => authorizeInDatabase(SUPABASE_URL, PUBLIC_KEY, session, authorization),
    ask,
  })
);
