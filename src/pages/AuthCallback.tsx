import { useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { runPendingSignup } from "@/lib/pending-signup";
import { forgetGoogleTcle, readGoogleTcle } from "@/lib/google-tcle";
import { isFreshAccount } from "@/lib/google-signin";

const ROUTE_BY_ROLE: Record<string, string> = {
  paciente: "/dashboard",
  medico: "/consultorio",
  profissional: "/consultorio",
  cuidador: "/consultorio",
  farmacia: "/lojistas",
  lojista: "/lojistas",
  vendor: "/lojistas",
  produtor: "/dashboard/professional",
};

export default function AuthCallback() {
  const navigate = useNavigate();

  useEffect(() => {
    (async () => {
      const role = localStorage.getItem("pr_pending_signup_role") || "paciente";
      const redirect = localStorage.getItem("pr_pending_redirect");

      // Aguarda sessão
      let session = null;
      for (let i = 0; i < 20; i++) {
        const r = await supabase.auth.getSession();
        if (r.data.session) { session = r.data.session; break; }
        await new Promise((res) => setTimeout(res, 200));
      }

      // Conta nova (primeiro login pelo Google): grava papel e indicação.
      // Conta antiga: não mexe no papel (um médico que entrar por aqui não vira paciente).
      if (session?.user && isFreshAccount(session.user.created_at)) {
        // Grava role e tipo no profile
        await supabase.from("profiles").update({
          signup_role: role,
          user_type: role === "medico" || role === "profissional" || role === "cuidador" ? "doctor"
                   : role === "farmacia" || role === "lojista" ? "pharmacy"
                   : role === "produtor" ? "producer"
                   : "patient",
        }).eq("id", session.user.id);

        // TCLE aceito antes do Google (data e hora do aceite) e indicação, como no cadastro por e-mail.
        try {
          const tcle = readGoogleTcle();
          await runPendingSignup(session.user.id, { v: 1, ...(tcle ? { tcle } : {}) });
        } catch (e) {
          console.warn("[auth-callback] TCLE/indicação", e);
        }

        // Geolocalização NÃO é solicitada no login. Apenas quando o médico fica ONLINE
        // ou quando um paciente logado busca médicos.

      }

      localStorage.removeItem("pr_pending_signup_role");
      forgetGoogleTcle();
      localStorage.removeItem("pr_pending_redirect");

      const safeRedirect = redirect && redirect.startsWith("/") && !redirect.startsWith("//") ? redirect : null;
      const target = safeRedirect || ROUTE_BY_ROLE[role] || "/dashboard";
      navigate(target, { replace: true });
    })();
  }, [navigate]);

  return (
    <div className="min-h-dvh flex items-center justify-center bg-background">
      <div className="text-center">
        <div className="w-12 h-12 rounded-full border-4 border-emerald-500 border-t-transparent animate-spin mx-auto mb-4" />
        <p className="text-emerald-400 font-bold">Finalizando login…</p>
      </div>
    </div>
  );
}
