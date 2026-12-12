// Endereço enviado ao Google Analytics sem dados pessoais (03/12/2026).
// Só o caminho e parâmetros de campanha; nada depois do "#" (tokens de login vão ali) e nenhum
// outro parâmetro (e-mail, CPF, token, telefone etc.). Mesma regra do script inicial em index.html.
const ALLOWED = /^(utm_[a-z_]+|gclid|gbraid|wbraid|fbclid|ttclid|ref|aviso)$/i;

// A entrada já é contada pelo config do GA4 em index.html.
export function isAnalyticsRouteChange(previousPath: string | null, path: string): boolean {
  return previousPath !== null && previousPath !== path;
}

export function analyticsSafePath(pathname: string, search: string): string {
  const params = new URLSearchParams(search);
  const kept = new URLSearchParams();
  params.forEach((value, key) => {
    if (ALLOWED.test(key)) kept.append(key, value);
  });
  const q = kept.toString();
  return q ? `${pathname}?${q}` : pathname;
}

export function analyticsSafeLocation(href: string): string {
  try {
    const u = new URL(href);
    return `${u.origin}${analyticsSafePath(u.pathname, u.search)}`;
  } catch {
    return "";
  }
}
