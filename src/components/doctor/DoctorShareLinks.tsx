import { useEffect, useState } from "react";
import { Copy, Download, Link2, Loader2, MessageSquare, Stethoscope, Users, Video, Share2, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { toast } from "sonner";
import { loadPermanentReferralCode } from "@/lib/referral-code";
import { doctorShareLinks } from "@/lib/doctor-share-links";
import { professionals } from "@/data/professionals";

interface Props {
  doctorId: string;
  userId: string;
}

/**
 * Links pessoais do médico: pacientes entram direto na consulta com ele (chat ou vídeo) e colegas se cadastram
 * como profissionais. Todos levam o código permanente de indicação (ensure_referral_code), nunca um código local.
 */
export function DoctorShareLinks({ doctorId, userId }: Props) {
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    loadPermanentReferralCode(userId)
      .then(setCode)
      .catch(() => setError(true));
  }, [userId]);

  const links = code ? doctorShareLinks(window.location.origin, doctorId, code) : null;
  const professional = professionals.find((item) => item.dbId === doctorId);
  const publicUrl = professional
    ? `https://www.plantayraiz.com.br/profissionais/${professional.id}`
    : null;
  const copy = (value: string) => {
    void navigator.clipboard.writeText(value).then(
      () => toast.success("Link copiado!"),
      () => toast.error("Não foi possível copiar. Selecione e copie o link."),
    );
  };

  const shareWhatsApp = (text: string, url: string) => {
    const full = `${text}\n${url}`;
    window.open(`https://api.whatsapp.com/send?text=${encodeURIComponent(full)}`, "_blank");
  };

  const downloadKit = () => {
    if (!professional) {
      toast.error("Não foi possível localizar seu perfil público nesta sessão.");
      return;
    }
    const name = professional.name;
    const kit = [
      `KIT DE DIVULGAÇÃO — ${name}`,
      "",
      `Link público: ${publicUrl}`,
      "",
      "BIO PARA INSTAGRAM/LINKEDIN",
      `${name} atende por telemedicina na Plataforma Planta y Raiz. Conheça o consultório digital e consulte os valores antes do agendamento: ${publicUrl}`,
      "",
      "MENSAGEM PARA PACIENTES DE RETORNO",
      `Olá! Gostaria de lembrar que você pode agendar uma consulta online comigo pela Plataforma Planta y Raiz, com confirmação imediata: ${publicUrl}`,
      "",
      "ORIENTAÇÃO ÉTICA",
      "Use somente seu nome, registro profissional, especialidades confirmadas e informações sobre consulta. Não prometer cura, aprovação automática da ANVISA ou prescrição.",
    ].join("\n");
    const blob = new Blob([kit], { type: "text/plain;charset=utf-8" });
    const href = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = href;
    anchor.download = `kit-divulgacao-${professional.id}.txt`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(href);
    toast.success("Kit de divulgação baixado.");
  };

  const rows = links
    ? [
        { 
          icon: Video, 
          label: "Pacientes — consulta por vídeo comigo (cai direto)", 
          url: links.video,
          shareText: "Olá! Você pode agendar uma teleconsulta diretamente comigo pelo consultório virtual da Planta y Raíz:"
        },
        { 
          icon: MessageSquare, 
          label: "Pacientes — consulta por chat comigo (cai direto)", 
          url: links.chat,
          shareText: "Olá! Se preferir atendimento ágil por chat, inicie sua consulta comigo através deste link:"
        },
        { 
          icon: Users, 
          label: "Colegas médicos — convite (Médico Sócio)", 
          url: links.colleague,
          shareText: "Olá, colega! Conheça a Planta y Raiz: consultório virtual com vídeo, prontuário e receita digital, repasse de 93% de cada consulta (taxa de 7% da plataforma). Cadastro pelo meu link:"
        },
        { 
          icon: UserPlus, 
          label: "Pacientes — cadastro geral na plataforma", 
          url: links.patient,
          shareText: "Cadastre-se na plataforma Planta y Raíz para acompanhar orientações e consultas de saúde:"
        },
      ]
    : [];

  return (
    <Card className="mb-6 border-emerald-500/30">
      <CardContent className="p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Link2 size={18} className="text-emerald-600" />
          <h3 className="font-bold text-foreground">Meus links personalizados</h3>
        </div>
        {publicUrl && (
          <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/5 p-3 space-y-2">
            <p className="text-xs font-bold text-foreground">Meu link público de atendimento</p>
            <input
              readOnly
              value={publicUrl}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-xs font-mono"
              onFocus={(event) => event.currentTarget.select()}
            />
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => copy(publicUrl)}>
                <Copy size={14} className="mr-1" /> Copiar meu Link de Atendimento
              </Button>
              <Button size="sm" variant="outline" onClick={downloadKit}>
                <Download size={14} className="mr-1" /> Baixar Kit de Divulgação
              </Button>
            </div>
          </div>
        )}
        <p className="text-xs text-muted-foreground">
          Compartilhe seu link exclusivo com seus pacientes nas redes sociais e WhatsApp: o checkout seguro já abre com
          você selecionado (repasse de <strong>93%</strong> por consulta concluída; taxa operacional de <strong>7%</strong>).
          Se você não puder atender na hora, o paciente segue na fila oficial (assinantes → profissionais online no plano
          gratuito → sala de espera).
        </p>

        {error && <p className="text-sm text-red-600">Não foi possível carregar seus links agora. Recarregue a página.</p>}
        {!links && !error && (
          <p className="text-sm text-muted-foreground inline-flex items-center gap-2">
            <Loader2 size={14} className="animate-spin" /> Carregando seus links...
          </p>
        )}
        {rows.map(({ icon: Icon, label, url, shareText }) => (
          <div key={url} className="space-y-1">
            <p className="text-xs font-bold text-foreground inline-flex items-center gap-1.5">
              <Icon size={13} className="text-emerald-600" /> {label}
            </p>
            <div className="flex gap-2">
              <input
                readOnly
                value={url}
                className="flex-1 min-w-0 rounded-lg border border-border bg-muted px-3 py-2 text-xs font-mono"
                onFocus={(e) => e.currentTarget.select()}
              />
              <Button size="sm" variant="outline" onClick={() => copy(url)} title="Copiar link">
                <Copy size={14} />
              </Button>
              <Button 
                size="sm" 
                variant="outline" 
                className="border-emerald-600/40 text-emerald-600 hover:bg-emerald-600/10" 
                onClick={() => shareWhatsApp(shareText, url)} 
                title="Compartilhar no WhatsApp"
              >
                <Share2 size={14} className="mr-1" />
                <span className="hidden sm:inline text-xs">WhatsApp</span>
              </Button>
            </div>
          </div>
        ))}
        {links && (
          <p className="text-[11px] text-muted-foreground inline-flex items-center gap-1">
            <Stethoscope size={12} /> Seu código de indicação: <span className="font-mono font-bold">{code}</span>
          </p>
        )}
      </CardContent>
    </Card>
  );
}
