// Instagram e site do médico (03/12/2026): aparecem no "sameAs" do Google. Só https; vazio = null.
// Mesma regra da restrição do banco (doctors_instagram_url_https / doctors_website_url_https).
const HTTPS_URL = /^https:\/\/[^\s"<>]+$/;

/** "@perfil", "instagram.com/perfil" ou o link completo → "https://www.instagram.com/perfil". */
export function normalizeInstagram(value: string | null | undefined): string | null {
  const v = String(value || "").trim();
  if (!v) return null;
  const handle = v.match(/^@?([A-Za-z0-9._]{1,30})$/);
  if (handle) return `https://www.instagram.com/${handle[1]}`;
  const url = v.match(/^(?:https?:\/\/)?(?:www\.)?instagram\.com\/([A-Za-z0-9._]{1,30})\/?(?:\?.*)?$/i);
  if (url) return `https://www.instagram.com/${url[1]}`;
  return null;
}

/** Site completo com https:// (até 300 caracteres). */
export function normalizeWebsite(value: string | null | undefined): string | null {
  const v = String(value || "").trim();
  if (!v) return null;
  const withScheme = /^https?:\/\//i.test(v) ? v.replace(/^http:\/\//i, "https://") : `https://${v}`;
  return HTTPS_URL.test(withScheme) && withScheme.length <= 300 && /\.[a-z]{2,}/i.test(withScheme) ? withScheme : null;
}
