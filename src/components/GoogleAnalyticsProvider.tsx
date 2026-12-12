/**
 * GoogleAnalyticsProvider — envia page_view ao GA4 em cada troca de rota (SPA).
 * A entrada já é contada pelo config de index.html; aqui ficam apenas mudanças.
 * Eventos manuais de navegação exigem medição automática de histórico desligada no GA4.
 */
import { useEffect, useRef } from "react";
import { useLocation } from "react-router-dom";
import { APP_CONFIG } from "@/lib/app-config";
import { analyticsSafeLocation, analyticsSafePath, isAnalyticsRouteChange } from "@/lib/analytics-url";

type GtagFn = (...args: unknown[]) => void;

export function GoogleAnalyticsProvider() {
  const location = useLocation();
  const lastPath = useRef<string | null>(null);

  useEffect(() => {
    // Sem dados pessoais: só caminho e parâmetros de campanha (src/lib/analytics-url.ts).
    const path = analyticsSafePath(location.pathname, location.search);
    if (!isAnalyticsRouteChange(lastPath.current, path)) {
      lastPath.current = path;
      return;
    }

    const send = () => {
      const gtag = (window as unknown as { gtag?: GtagFn }).gtag;
      if (typeof gtag !== "function") return false;
      gtag("event", "page_view", {
        send_to: APP_CONFIG.GOOGLE_ANALYTICS_ID,
        page_path: path,
        page_location: analyticsSafeLocation(window.location.href),
        page_title: document.title,
      });
      lastPath.current = path;
      return true;
    };

    if (send()) return;

    // gtag ainda não carregou (consentimento pendente): tenta novamente por até 15s
    let tries = 0;
    const id = window.setInterval(() => {
      tries += 1;
      if (send() || tries > 30) window.clearInterval(id);
    }, 500);
    return () => window.clearInterval(id);
  }, [location.pathname, location.search]);

  return null;
}
