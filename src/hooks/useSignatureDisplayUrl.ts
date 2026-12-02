import { useEffect, useState } from "react";
import { resolveSignatureDisplayUrl } from "@/lib/kyc-docs";

/** Assinatura pronta para exibir: arquivos da pasta privada abrem por link temporário (10 min). */
export function useSignatureDisplayUrl(value: string | null | undefined): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    setUrl(null);
    resolveSignatureDisplayUrl(value).then((u) => {
      if (alive) setUrl(u);
    });
    return () => {
      alive = false;
    };
  }, [value]);
  return url;
}
