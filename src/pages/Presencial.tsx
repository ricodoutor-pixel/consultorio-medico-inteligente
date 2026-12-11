import { useState } from "react";
import { Building2, LogIn, Plus, Stethoscope } from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Footer } from "@/components/Footer";
import { Navbar } from "@/components/Navbar";
import { GUIA_H1 } from "@/data/presencial-guia";
import { ClinicCard } from "@/components/presencial/ClinicCard";
import ClinicMap from "@/components/presencial/ClinicMap";
import { ClinicOffer } from "@/components/presencial/ClinicOffer";
import { ClinicPartnerDialog } from "@/components/presencial/ClinicPartnerDialog";
import { Button } from "@/components/ui/button";
import { useLightPage } from "@/hooks/useLightPage";
import { usePartnerClinics } from "@/hooks/usePartnerClinics";

/** Mapa e, abaixo, um cartão por clínica: o ponto verde e o cartão abrem a página da clínica. */
export default function Presencial() {
  useLightPage();
  const { clinics } = usePartnerClinics();
  const [params] = useSearchParams();
  const [partnerOpen, setPartnerOpen] = useState(params.get("cadastro") === "clinica");
  const navigate = useNavigate();

  return (
    <div className="min-h-dvh bg-background">
      <Navbar />
      <div className="pt-16 md:pt-[72px]">
        <h1 className="sr-only">{GUIA_H1}</h1>
        <div className="relative isolate z-0 h-[55dvh] min-h-[380px]">
          <ClinicMap clinics={clinics} selected={null} route={null} scrollZoom={false} home={clinics.length === 1 ? clinics[0] : undefined} onSelect={(c) => navigate(`/presencial/${c.slug}`)} />
          <div className="absolute right-3 top-3 z-[1000] grid grid-cols-2 gap-1.5 max-sm:left-[3.75rem] sm:flex sm:flex-col sm:items-end sm:gap-2">
            <Button onClick={() => setPartnerOpen(true)} className="gap-2 font-black shadow-xl max-sm:h-11 max-sm:min-w-0 max-sm:justify-start max-sm:gap-1.5 max-sm:px-2 max-sm:text-xs"><Plus size={18} /> <span><span className="max-sm:hidden">Cadastre sua</span><span className="sm:hidden">Cadastrar</span> clínica</span></Button>
            <Button asChild variant="outline" className="gap-2 bg-background font-bold text-foreground shadow-xl max-sm:h-11 max-sm:min-w-0 max-sm:justify-start max-sm:gap-1.5 max-sm:px-2 max-sm:text-xs"><Link to="/clinica/painel"><LogIn size={18} /> Já tenho cadastro</Link></Button>
            <Button asChild variant="secondary" className="gap-2 font-bold shadow-xl max-sm:h-11 max-sm:min-w-0 max-sm:justify-start max-sm:gap-1.5 max-sm:px-2 max-sm:text-xs"><Link to="/medico-presencial"><Stethoscope size={18} /> Sou médico</Link></Button>
            <Button asChild variant="outline" className="gap-2 bg-background font-bold text-foreground shadow-xl max-sm:h-11 max-sm:min-w-0 max-sm:justify-start max-sm:gap-1.5 max-sm:px-2 max-sm:text-xs"><Link to="/farmacias-parceiras"><Building2 size={18} /> Sou farmácia</Link></Button>
          </div>
        </div>
        <ul className="container mx-auto grid max-w-6xl gap-6 px-4 py-8 sm:grid-cols-2 lg:grid-cols-3">
          {clinics.map((c) => <li key={c.id} className="flex justify-center sm:justify-start"><ClinicCard clinic={c} /></li>)}
        </ul>
        <ClinicOffer onJoin={() => setPartnerOpen(true)} />
      </div>
      <Footer />
      <ClinicPartnerDialog open={partnerOpen} onOpenChange={setPartnerOpen} />
    </div>
  );
}
