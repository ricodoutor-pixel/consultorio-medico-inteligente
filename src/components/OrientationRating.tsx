import { Frown, Meh, Smile, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

export type OrientationRatingValue = 1 | 2 | 3;

interface Props {
  value: OrientationRatingValue | null;
  comment: string;
  busy: boolean;
  error: string | null;
  onChange: (value: OrientationRatingValue) => void;
  onComment: (value: string) => void;
  onSubmit: (value: OrientationRatingValue | null) => void;
}

export function OrientationRating({ value, comment, busy, error, onChange, onComment, onSubmit }: Props) {
  return (
    <div className="space-y-3 py-3 text-center" role="group" aria-label="Avaliação da orientação">
      <p className="font-bold text-base">Como foi sua orientação?</p>
      <div className="grid grid-cols-3 gap-2 max-w-sm mx-auto">
        {([
          { rating: 1, label: "Insatisfeito", Icon: Frown },
          { rating: 2, label: "Neutro", Icon: Meh },
          { rating: 3, label: "Satisfeito", Icon: Smile },
        ] as const).map(({ rating, label, Icon }) => (
          <Button key={rating} type="button" variant="outline" disabled={busy} aria-pressed={value === rating}
            onClick={() => onChange(rating)}
            className={`h-auto min-h-20 flex-col gap-1 px-1 py-3 text-xs ${value === rating ? "border-primary bg-primary/10 text-primary" : "bg-card text-card-foreground"}`}>
            <Icon size={30} strokeWidth={1.6} /><span>{label}</span>
          </Button>
        ))}
      </div>
      <Textarea value={comment} onChange={e => onComment(e.target.value)} rows={2} maxLength={1000} disabled={busy}
        placeholder="Comentário (opcional)" aria-label="Comentário opcional sobre a orientação"
        className="max-w-sm mx-auto resize-none text-base bg-card text-card-foreground" />
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      <div className="flex flex-wrap justify-center gap-2">
        <Button disabled={!value || busy} onClick={() => onSubmit(value)}>
          {busy && <Loader2 size={14} className="mr-1 animate-spin" />}Enviar avaliação
        </Button>
        <Button variant="ghost" disabled={busy} onClick={() => onSubmit(null)}>Pular</Button>
      </div>
    </div>
  );
}