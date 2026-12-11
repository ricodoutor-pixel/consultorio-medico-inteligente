import { useState } from "react";
import { Building2, LogIn, Plus, Stethoscope } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";
import { Footer } from "@/components/Footer";
import { Navbar } from "@/components/Navbar";
import { CLINIC_PATH } from "@/data/presencial-guia";
import ClinicMap from "@/components/presencial/ClinicMap";
import { ClinicPartnerDialog } from "@/components/presencial/ClinicPartnerDialog";
import { PresencialGuia } from "@/components/presencial/PresencialGuia";
import { Button } from "@/components/ui/button";
import { useLightPage } from "@/hooks/useLightPage";
import { usePartnerClinics } from "@/hooks/usePartnerClinics";

/** O mapa ocupa a primeira tela: cada ponto verde abre um balão com a clínica. */
export default function Presencial() {
  useLightPage();
  const { clinics } = usePartnerClinics();
  const [params] = useSearchParams();
  const [partnerOpen, setPartnerOpen] = useState(params.get("cadastro") === "clinica");
  const featured = clinics.find((c) => `/presencial/${c.slug}` === CLINIC_PATH) ?? clinics[0];

  return (
    <div className="min-h-dvh bg-background">
      <Navbar />
      <div className="pt-16 md:pt-[72px]">
        {/* Mesmo conteúdo do mapa para leitor de tela e buscadores. */}
        <nav aria-label="Clínicas presenciais" className="sr-only">
          {clinics.map((c) => <Link key={c.id} to={`/presencial/${c.slug}`}>{c.name}, {c.city}/{c.state}</Link>)}
        </nav>
        <div className="relative isolate z-0 h-[calc(100dvh-var(--site-header-height,72px)-13rem)] min-h-[380px] sm:h-[calc(100dvh-var(--site-header-height,72px)-9.5rem)] xl:h-[calc(100dvh-var(--site-header-height,72px)-5.5rem)]">
          <ClinicMap clinics={clinics} selected={null} route={null} scrollZoom={false} home={featured} />
          <div className="absolute right-3 top-3 z-[1000] grid grid-cols-2 gap-1.5 max-sm:left-[3.75rem] sm:flex sm:flex-col sm:items-end sm:gap-2">
            <Button onClick={() => setPartnerOpen(true)} className="gap-2 font-black shadow-xl max-sm:h-11 max-sm:min-w-0 max-sm:justify-start max-sm:gap-1.5 max-sm:px-2 max-sm:text-xs"><Plus size={18} /> <span><span className="max-sm:hidden">Cadastre sua</span><span className="sm:hidden">Cadastrar</span> clínica</span></Button>
            <Button asChild variant="outline" className="gap-2 bg-background font-bold text-foreground shadow-xl max-sm:h-11 max-sm:min-w-0 max-sm:justify-start max-sm:gap-1.5 max-sm:px-2 max-sm:text-xs"><Link to="/clinica/painel"><LogIn size={18} /> Já tenho cadastro</Link></Button>
            <Button asChild variant="secondary" className="gap-2 font-bold shadow-xl max-sm:h-11 max-sm:min-w-0 max-sm:justify-start max-sm:gap-1.5 max-sm:px-2 max-sm:text-xs"><Link to="/medico-presencial"><Stethoscope size={18} /> Sou médico</Link></Button>
            <Button asChild variant="outline" className="gap-2 bg-background font-bold text-foreground shadow-xl max-sm:h-11 max-sm:min-w-0 max-sm:justify-start max-sm:gap-1.5 max-sm:px-2 max-sm:text-xs"><Link to="/farmacias-parceiras"><Building2 size={18} /> Sou farmácia</Link></Button>
          </div>
        </div>
        {featured && (
          <div className="border-b border-border bg-muted">
            <div className="container mx-auto flex max-w-6xl flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
              <div className="min-w-0">
                <p className="font-bold leading-tight text-foreground">{featured.name}</p>
                <p className="text-sm text-muted-foreground">{featured.address}, {featured.city}/{featured.state}</p>
              </div>
              <div className="flex shrink-0 gap-2 max-sm:pr-16">
                <Button asChild className="h-11 flex-1 px-8 font-bold"><Link to={`/presencial/${featured.slug}#agendar`}>Agendar</Link></Button>
                <Button asChild variant="outline" className="h-11 flex-1 bg-background"><Link to={`/presencial/${featured.slug}`}>Ver clínica</Link></Button>
              </div>
            </div>
          </div>
        )}
        <PresencialGuia />
      </div>
      <Footer />
      <ClinicPartnerDialog open={partnerOpen} onOpenChange={setPartnerOpen} />
    </div>
  );
}
