import { useState } from "react";
import { LogIn, Plus, Stethoscope } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { Footer } from "@/components/Footer";
import { Navbar } from "@/components/Navbar";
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
  const [partnerOpen, setPartnerOpen] = useState(false);

  return (
    <div className="min-h-dvh bg-background">
      <Navbar />
      <div className="pt-16 md:pt-[72px]">
        {/* Mesmo conteúdo do mapa para leitor de tela e buscadores. */}
        <nav aria-label="Clínicas presenciais" className="sr-only">
          {clinics.map((c) => <Link key={c.id} to={`/presencial/${c.slug}`}>{c.name}, {c.city}/{c.state}</Link>)}
        </nav>
        <div className="relative isolate z-0 h-[calc(100dvh-var(--site-header-height,72px))] min-h-[420px] pb-16 xl:pb-0">
          <ClinicMap clinics={clinics} selected={null} route={null} onSelect={(c) => navigate(`/presencial/${c.slug}`)} scrollZoom={false} />
          <div className="absolute right-3 top-3 z-[1000] flex flex-col items-end gap-2">
            <Button onClick={() => setPartnerOpen(true)} className="gap-2 font-black shadow-xl"><Plus size={18} /> Cadastre sua clínica</Button>
            <Button asChild variant="outline" className="gap-2 bg-background font-bold text-foreground shadow-xl"><Link to="/clinica/painel"><LogIn size={18} /> Já tenho cadastro</Link></Button>
            <Button asChild variant="secondary" className="gap-2 font-bold shadow-xl"><Link to="/medico-presencial"><Stethoscope size={18} /> Sou médico</Link></Button>
          </div>
        </div>
        <PresencialGuia />
      </div>
      <Footer />
      <ClinicPartnerDialog open={partnerOpen} onOpenChange={setPartnerOpen} />
    </div>
  );
}
