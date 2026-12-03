// Login com Google feito no próprio site (Google Identity Services + supabase.auth.signInWithIdToken).
// Na tela do Google aparece "plantayraiz.com.br" (e não o endereço técnico do Supabase).
// O client ID é público (aparece em qualquer tela de login do Google); o segredo fica só no Supabase.
// Requer em Google Cloud > Credenciais > cliente "Planta y Raiz Ltda" > Origens JavaScript autorizadas:
//   https://plantayraiz.com.br  e  https://www.plantayraiz.com.br
export const GOOGLE_CLIENT_ID = "577454444079-1d1v0lldtumh87f5u5glrf2p6kgqvlv1.apps.googleusercontent.com";

/** Enquanto o novo botão não passar no teste real, ele só aparece com ?google=site na URL. */
export const SITE_GOOGLE_DEFAULT_ON = false;

export function useSiteGoogleFromQuery(search: URLSearchParams): boolean {
  const q = search.get("google");
  if (q === "site") return true;
  if (q === "classico") return false;
  return SITE_GOOGLE_DEFAULT_ON;
}

const GIS_SRC = "https://accounts.google.com/gsi/client";
let gisPromise: Promise<void> | null = null;

export function loadGoogleIdentity(): Promise<void> {
  if (typeof window === "undefined") return Promise.reject(new Error("sem navegador"));
  if ((window as any).google?.accounts?.id) return Promise.resolve();
  if (!gisPromise) {
    gisPromise = new Promise<void>((resolve, reject) => {
      const s = document.createElement("script");
      s.src = GIS_SRC;
      s.async = true;
      s.defer = true;
      s.onload = () => resolve();
      s.onerror = () => {
        gisPromise = null;
        reject(new Error("Não foi possível carregar o login do Google."));
      };
      document.head.appendChild(s);
    });
  }
  return gisPromise;
}

/** Nonce: o Google recebe o SHA-256 (hex); o Supabase recebe o valor original e confere. */
export async function makeNonce(): Promise<{ raw: string; hashed: string }> {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  const raw = btoa(String.fromCharCode(...bytes)).replace(/[^a-zA-Z0-9]/g, "");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(raw));
  const hashed = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
  return { raw, hashed };
}

/** Conta criada agora (primeiro login): só nesse caso o papel e a indicação são gravados. */
export function isFreshAccount(createdAt: string | undefined, nowMs = Date.now()): boolean {
  const t = createdAt ? Date.parse(createdAt) : NaN;
  return Number.isFinite(t) && nowMs - t >= -60_000 && nowMs - t <= 30 * 60 * 1000;
}
