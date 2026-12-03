import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { GOOGLE_CLIENT_ID, loadGoogleIdentity, makeNonce } from "@/lib/google-signin";

type Props = {
  /** Papel gravado no primeiro login (mesmo fluxo do /auth/callback). */
  role: string;
  /** Destino depois do login (caminho interno), opcional. */
  redirect?: string | null;
  onError?: (message: string) => void;
};

/**
 * Botão oficial do Google renderizado no próprio site. Ao escolher a conta, o Google devolve um
 * token de identidade que o Supabase confere (signInWithIdToken); depois segue pelo /auth/callback,
 * que grava o papel e a indicação só em conta nova.
 */
export function GoogleSiteButton({ role, redirect, onError }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const [failed, setFailed] = useState(false);
  // Em ref: um onError novo a cada render não pode recriar o botão do Google.
  const errRef = useRef(onError);
  errRef.current = onError;

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        await loadGoogleIdentity();
        const nonce = await makeNonce();
        if (!alive || !box.current) return;
        const g = (window as any).google.accounts.id;
        g.initialize({
          client_id: GOOGLE_CLIENT_ID,
          nonce: nonce.hashed,
          ux_mode: "popup",
          auto_select: false,
          itp_support: true,
          callback: async (resp: { credential?: string }) => {
            if (!resp?.credential) {
              errRef.current?.("O Google não devolveu a confirmação. Tente de novo.");
              return;
            }
            const { error } = await supabase.auth.signInWithIdToken({ provider: "google", token: resp.credential, nonce: nonce.raw });
            if (error) {
              console.warn("[google-site] signInWithIdToken", error);
              errRef.current?.("Não foi possível entrar com Google. Tente de novo.");
              return;
            }
            localStorage.setItem("pr_pending_signup_role", role);
            if (redirect) localStorage.setItem("pr_pending_redirect", redirect);
            navigate("/auth/callback", { replace: true });
          },
        });
        const width = Math.min(400, Math.max(220, box.current.clientWidth || 320));
        g.renderButton(box.current, { type: "standard", theme: "outline", size: "large", text: "continue_with", shape: "pill", locale: "pt-BR", width });
      } catch (e) {
        console.warn("[google-site]", e);
        if (alive) setFailed(true);
      }
    })();
    return () => {
      alive = false;
    };
  }, [role, redirect, navigate]);

  if (failed) return <p className="text-xs text-center text-muted-foreground">Login com Google indisponível no momento.</p>;
  return <div ref={box} className="w-full flex justify-center min-h-[44px]" data-testid="google-site-button" />;
}
