import { useState } from "react";
import { Building2, LogIn, Plus, Stethoscope } from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Footer } from "@/components/Footer";
import { Navbar } from "@/components/Navbar";
import { CLINIC_PATH } from "@/data/presencial-guia";
import ClinicMap from "@/components/presencial/ClinicMap";
import { ClinicPartnerDialog } from "@/components/presencial/ClinicPartnerDialog";
import { PresencialGuia } from "@/components/presencial/PresencialGuia";
import { Button } from "@/components/ui/button";
import { useLightPage } from "@/hooks/useLightPage";
import { usePartnerClinics } from "@/hooks/usePartnerClinics";

/** O mapa ocupa a primeira tela: cada ponto verde abre a página da clínica. */
export default function Presencial() {
  useLightPage();
  const { clinics } = usePartnerClinics();
  const navigate = useNavigate();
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
        <div className="relative isolate z-0 h-[calc(100dvh-var(--site-header-height,72px))] min-h-[420px] pb-16 xl:pb-0">
          <ClinicMap clinics={clinics} selected={null} route={null} onSelect={(c) => navigate(`/presencial/${c.slug}`)} scrollZoom={false} home={featured} />
          {featured && (
            <div className="absolute inset-x-3 bottom-[8.25rem] z-[1000] space-y-2 rounded-2xl bg-background p-3 sm:bottom-32 sm:space-y-3 sm:p-4 shadow-xl sm:right-auto sm:w-96 xl:bottom-8">
              <div>
                <p className="font-bold text-foreground">{featured.name}</p>
                <p className="text-sm text-muted-foreground">{featured.address}, {featured.city}/{featured.state}</p>
              </div>
              <div className="flex gap-2">
                <Button asChild className="flex-1 font-bold"><Link to={`/presencial/${featured.slug}#agendar`}>Agendar</Link></Button>
                <Button asChild variant="outline" className="flex-1"><Link to={`/presencial/${featured.slug}`}>Ver clínica</Link></Button>
              </div>
            </div>
          )}
          <div className="absolute right-3 top-3 z-[1000] grid grid-cols-2 gap-1.5 max-sm:left-[3.75rem] sm:flex sm:flex-col sm:items-end sm:gap-2">
            <Button onClick={() => setPartnerOpen(true)} className="gap-2 font-black shadow-xl max-sm:h-11 max-sm:min-w-0 max-sm:justify-start max-sm:gap-1.5 max-sm:px-2 max-sm:text-xs"><Plus size={18} /> <span><span className="max-sm:hidden">Cadastre sua</span><span className="sm:hidden">Cadastrar</span> clínica</span></Button>
            <Button asChild variant="outline" className="gap-2 bg-background font-bold text-foreground shadow-xl max-sm:h-11 max-sm:min-w-0 max-sm:justify-start max-sm:gap-1.5 max-sm:px-2 max-sm:text-xs"><Link to="/clinica/painel"><LogIn size={18} /> Já tenho cadastro</Link></Button>
            <Button asChild variant="secondary" className="gap-2 font-bold shadow-xl max-sm:h-11 max-sm:min-w-0 max-sm:justify-start max-sm:gap-1.5 max-sm:px-2 max-sm:text-xs"><Link to="/medico-presencial"><Stethoscope size={18} /> Sou médico</Link></Button>
            <Button asChild variant="outline" className="gap-2 bg-background font-bold text-foreground shadow-xl max-sm:h-11 max-sm:min-w-0 max-sm:justify-start max-sm:gap-1.5 max-sm:px-2 max-sm:text-xs"><Link to="/farmacias-parceiras"><Building2 size={18} /> Sou farmácia</Link></Button>
          </div>
        </div>
        <PresencialGuia />
      </div>
      <Footer />
      <ClinicPartnerDialog open={partnerOpen} onOpenChange={setPartnerOpen} />
    </div>
  );
}
