import { useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import type { ClinicImage } from "@/data/partner-clinics";
import { cn } from "@/lib/utils";

export function ClinicGallery({ images }: { images: ClinicImage[] }) {
  const [open, setOpen] = useState<ClinicImage | null>(null);
  return (
    <>
      <ul className="grid grid-cols-2 gap-2 md:auto-rows-[13rem] md:grid-cols-4 md:gap-3">
        {images.map((i, n) => (
          <li key={i.src} className={cn("md:aspect-auto", n === 0 ? "col-span-2 row-span-2 aspect-square" : "aspect-[4/3]")}>
            <button type="button" onClick={() => setOpen(i)} aria-label={`Ampliar foto: ${i.alt}`} className="block h-full w-full overflow-hidden rounded-2xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
              <img src={i.src} srcSet={i.srcset} sizes={n === 0 ? "(min-width: 768px) 50vw, 100vw" : "(min-width: 768px) 25vw, 50vw"} alt={i.alt} loading="lazy" width={480} height={360} className="h-full w-full object-cover" />
            </button>
          </li>
        ))}
      </ul>
      <Dialog open={Boolean(open)} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent className="max-w-4xl" aria-describedby={undefined}>
          <DialogTitle className="pr-8 text-base">{open?.alt}</DialogTitle>
          {open && <img src={open.src} alt={open.alt} className="max-h-[75dvh] w-full rounded-xl object-contain" />}
        </DialogContent>
      </Dialog>
    </>
  );
}
