import type { ReactNode } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ANDROID_APP } from "@/lib/android-app";

/** Botão do aplicativo Android e o passo a passo da instalação. `children` diz o que fazer depois de abrir o aplicativo. */
export function AndroidAppDownload({ variant = "default", children }: { variant?: "default" | "outline"; children: ReactNode }) {
  return <div className="space-y-3">
    <Button asChild size="lg" variant={variant} className="w-full">
      <a href={ANDROID_APP.url} download={ANDROID_APP.file}><Download className="mr-2 h-4 w-4" />Baixar para Android</a>
    </Button>
    <ol className="list-decimal space-y-2 pl-5 text-left text-sm text-muted-foreground">
      <li>Toque no arquivo baixado e confirme a instalação. Como ele vem do nosso site, e não de uma loja, o Android pede para liberar instalações vindas do navegador.</li>
      <li>{children}</li>
    </ol>
    <p className="text-xs text-muted-foreground">Versão de teste, para Android 8 ou mais novo.</p>
  </div>;
}
