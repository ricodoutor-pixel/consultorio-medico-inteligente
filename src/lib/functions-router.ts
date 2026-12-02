// Roteador de funções do servidor (independência do Lovable Cloud, 01/12/2026).
//
// O projeto oficial (wodtrijccrliolbsvtyk) tem limite de 100 funções. Para não
// chamar endereços inexistentes (404):
// - GROUPED: funções reunidas numa só vaga; o site chama a função agrupada com ?fn=<nome>.
// - DISABLED: recursos desligados (chave paga ausente, robôs de prospecção desligados
//   por decisão do dono, ou funções que só aceitam chamadas do servidor). O site
//   recebe um erro amigável sem fazer a chamada.
import type { SupabaseClient } from "@supabase/supabase-js";

export const GROUPED_FUNCTIONS: Record<string, string> = {
  "analyze-activity-cardio": "exam-analyzer",
  "analyze-heart-sound": "exam-analyzer",
  "analyze-lung-sound": "exam-analyzer",
  "analyze-tremor": "exam-analyzer",
  "analyze-urine-dipstick": "exam-analyzer",
};

export const DISABLED_FUNCTIONS: Record<string, string> = {
  // Precisam de chave do Google Maps / Lovable que o projeto oficial não tem.
  "air-quality-lookup": "missing_key",
  "maps-route-eta": "missing_key",
  "maps-timezone": "missing_key",
  "paciente-teste-ai": "missing_key",
  // Redes sociais sem token do Facebook/Instagram no projeto oficial.
  "admin-meta-post": "missing_key",
  "publish-to-instagram": "missing_key",
  "social-analytics": "missing_key",
  "brisa-social-manager": "missing_key",
  "submit-sitemap-gsc": "missing_key",
  // Robôs de prospecção desligados por decisão do dono (25/11/2026).
  "brisa-lead-hunter": "owner_disabled",
  "manus-growth-agent": "owner_disabled",
  // Só aceitam chamadas do servidor (cron/service); o navegador sempre recebia 401.
  "auto-badge-check": "server_only",
  "gamification-check-meta": "server_only",
  "cleanup-test-seeds": "server_only",
  "cron-master-healthcheck": "server_only",
  "manus-sentinel": "server_only",
  // Código não existe mais no repositório.
  "admin-lead-resend-whatsapp": "removed",
  "whatsapp-brisa-bot": "removed",
  "whatsapp-cart-notify": "removed",
};

export const DISABLED_MESSAGE = "Este recurso está temporariamente indisponível.";

export class FunctionDisabledError extends Error {
  constructor(public readonly functionName: string, public readonly reason: string) {
    super(DISABLED_MESSAGE);
    this.name = "FunctionDisabledError";
  }
}

export function isFunctionDisabled(name: string): boolean {
  return Object.prototype.hasOwnProperty.call(DISABLED_FUNCTIONS, name);
}

/** Nome real a chamar no servidor (com ?fn= quando a função foi agrupada). */
export function resolveFunctionName(name: string): string {
  const [base, query] = name.split("?", 2);
  const group = GROUPED_FUNCTIONS[base];
  if (!group) return name;
  return `${group}?fn=${encodeURIComponent(base)}${query ? `&${query}` : ""}`;
}

const INSTALLED = Symbol.for("pyr.functionsRouter");

type InvokeFn = (this: unknown, name: string, options?: unknown) => Promise<unknown>;

/**
 * Faz supabase.functions.invoke respeitar GROUPED/DISABLED em todo o site.
 * `client.functions` cria um FunctionsClient novo a cada acesso, por isso o
 * ajuste é feito uma vez no protótipo compartilhado.
 */
export function installFunctionsRouter(client: SupabaseClient): void {
  const proto = Object.getPrototypeOf(client.functions) as Record<string | symbol, unknown> & {
    invoke: InvokeFn;
  };
  if (proto[INSTALLED]) return;
  const original = proto.invoke;
  proto.invoke = function (this: unknown, name: string, options?: unknown) {
    const base = name.split("?", 1)[0];
    if (isFunctionDisabled(base)) {
      return Promise.resolve({
        data: null,
        error: new FunctionDisabledError(base, DISABLED_FUNCTIONS[base]),
        response: undefined,
      });
    }
    return original.call(this, resolveFunctionName(name), options);
  };
  proto[INSTALLED] = true;
}
