import { useId } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { contractPreview, downloadContractPdf, type B2bContract } from "@/lib/b2b-contract";

/** Contrato pré-assinado pela Planta y Raíz, para ler e aceitar. */
export function ContractAccept({ contract, accepted, onChange, declaration }: {
  contract: B2bContract; accepted: boolean; onChange: (v: boolean) => void; declaration: string;
}) {
  const id = useId();
  return (
    <section className="space-y-3" aria-labelledby={`${id}-t`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 id={`${id}-t`} className="font-bold text-foreground">Contrato para assinar</h3>
        <Button type="button" variant="link" className="h-auto p-0" onClick={() => void downloadContractPdf(`${contract.title}\n\n${contractPreview(contract)}`, "contrato-planta-y-raiz.pdf")}>Baixar em PDF</Button>
      </div>
      <div tabIndex={0} role="region" aria-labelledby={`${id}-t`} className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-lg border border-border bg-muted/30 p-4 text-sm text-foreground">
        <strong>{contract.title}</strong>{"\n\n"}{contractPreview(contract)}
      </div>
      <div className="flex items-start gap-3">
        <Checkbox id={id} checked={accepted} onCheckedChange={(v) => onChange(v === true)} className="mt-0.5" />
        <Label htmlFor={id} className="leading-snug">{declaration}</Label>
      </div>
      <p className="text-xs text-muted-foreground">Versão {contract.version}. Ao enviar, gravamos seu nome, a data, a hora e uma cópia do texto aceito.</p>
    </section>
  );
}
