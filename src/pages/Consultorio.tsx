import { useState, useEffect } from "react";
import { Navbar } from "@/components/Navbar";
import { FrogMoodBanner } from "@/components/FrogMoodBanner";
import { ProfileAvatarCard } from "@/components/patient/ProfileAvatarCard";
import { RealWaitingRoom } from "@/components/doctor/RealWaitingRoom";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DoctorProfileSettings } from "@/components/doctor/DoctorProfileSettings";
import { DoctorTeamDashboard } from "@/components/doctor/DoctorTeamDashboard";
import { DoctorEducationDashboard } from "@/components/doctor/DoctorEducationDashboard";
import { FilaAssincrona } from "@/components/doctor/FilaAssincrona";
import { DoctorRankingPlantaCoin } from "@/components/doctor/DoctorRankingPlantaCoin";
import { CopilotoEvidencias } from "@/components/doctor/CopilotoEvidencias";
import { AssistenteJuridico } from "@/components/doctor/AssistenteJuridico";
import { MeuKitAssinante } from "@/components/doctor/MeuKitAssinante";
import { DoctorFinancePanel } from "@/components/doctor/DoctorFinancePanel";
import { PendingDocsNotice } from "@/components/doctor/PendingDocsNotice";
import { DoctorProntuarioImportExportModal } from "@/components/doctor/DoctorProntuarioImportExportModal";
import { DoctorScheduleAndVideoModal } from "@/components/doctor/DoctorScheduleAndVideoModal";
import { ConsultationOfferBanner } from "@/components/doctor/ConsultationOfferBanner";
import { DoctorCashOutModal } from "@/components/doctor/DoctorCashOutModal";
import {
  sendDoctorPresenceHeartbeat,
  DOCTOR_PRESENCE_HEARTBEAT_INTERVAL_MS,
} from "@/lib/doctor-presence";

import { AlertTriangle, ArrowLeft, Loader2, MessageCircle, Gift, Video, Sparkles, Trophy, UserCheck, Bot, Bell, CheckCircle2, FolderUp, CalendarRange, Wallet } from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { InteractiveTour3DModal, openGlobalTour } from "@/components/InteractiveTour3DModal";
import { DoctorShareLinks } from "@/components/doctor/DoctorShareLinks";
import { ScreenMirrorPanel } from "@/components/doctor/ScreenMirrorPanel";
import { useAccount } from "@/contexts/AccountContext";

const Consultorio = () => {
  const account = useAccount();
  const [doctor, setDoctor] = useState<any>(null);
  const [profile, setProfile] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [isOnline, setIsOnline] = useState(false);
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [nextAppointment, setNextAppointment] = useState<any>(null);
  const [activeTab, setActiveTab] = useState("atendimentos");
  const [notifications, setNotifications] = useState<any[]>([]);
  const [showNotificationsModal, setShowNotificationsModal] = useState(false);
  const [showProntuarioModal, setShowProntuarioModal] = useState(false);
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [showCashOutModal, setShowCashOutModal] = useState(false);
  const [walletBalance, setWalletBalance] = useState<number>(0);
  const [walletPixKey, setWalletPixKey] = useState<string>("");

  const fetchData = async () => {
    try {
      setLoading(true);
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      const { data: profileData } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', user.id)
        .maybeSingle();
      
      let doctorData = (await supabase
        .from('doctors')
        .select('*')
        .eq('user_id', user.id)
        .maybeSingle()).data;

      setProfile(profileData || null);

      setDoctor(doctorData);
      if (doctorData) {
        setIsOnline(Boolean(doctorData.is_online && (doctorData.is_available ?? true)));
        
        const { data: nextAppt } = await supabase
          .from('appointments')
          .select('*')
          .eq('doctor_id', doctorData.id)
          .gte('scheduled_at', new Date().toISOString())
          .order('scheduled_at', { ascending: true })
          .limit(1)
          .maybeSingle();
        
        setNextAppointment(nextAppt);

        const { data: walletData } = await supabase
          .from('doctor_wallets')
          .select('balance, pix_key')
          .eq('doctor_id', doctorData.id)
          .maybeSingle();
        if (walletData) {
          setWalletBalance(Number(walletData.balance || 0));
          setWalletPixKey(walletData.pix_key || (doctorData as any).pix_key || "");
        } else {
          setWalletBalance(0);
          setWalletPixKey((doctorData as any).pix_key || "");
        }
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  // Load Admin notifications for this doctor
  const loadNotifications = () => {
    try {
      const stored = JSON.parse(localStorage.getItem('admin_doctor_notifications') || '[]');
      setNotifications(stored);
    } catch (e) {}
  };

  useEffect(() => {
    fetchData();
    loadNotifications();
    const interval = setInterval(loadNotifications, 5000);
    return () => clearInterval(interval);
  }, []);

  const unreadCount = notifications.filter(n => !n.read).length;

  const markAllAsRead = () => {
    const updated = notifications.map(n => ({ ...n, read: true }));
    setNotifications(updated);
    localStorage.setItem('admin_doctor_notifications', JSON.stringify(updated));
    toast.success("Notificações marcadas como lidas.");
  };

  useEffect(() => {
    if (!doctor?.id) return;

    const syncFromDb = async () => {
      const { data } = await supabase
        .from('doctors')
        .select('is_online, is_available')
        .eq('id', doctor.id)
        .maybeSingle();
      if (data) {
        setIsOnline(Boolean(data.is_online && (data.is_available ?? true)));
      }
    };

    syncFromDb();
    const poll = setInterval(syncFromDb, 20_000);
    const onVisible = () => { if (document.visibilityState === 'visible') syncFromDb(); };
    document.addEventListener('visibilitychange', onVisible);

    const channel = supabase
      .channel(`doctor:${doctor.user_id}:online-status`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'doctors', filter: `id=eq.${doctor.id}` },
        (payload: any) => {
          const row = payload.new;
          if (!row) return;
          setIsOnline(Boolean(row.is_online && (row.is_available ?? true)));
          setDoctor((prev: any) => (prev ? { ...prev, ...row } : prev));
        }
      )
      .subscribe();

    return () => {
      clearInterval(poll);
      document.removeEventListener('visibilitychange', onVisible);
      supabase.removeChannel(channel);
    };
  }, [doctor?.id, doctor?.user_id]);

  // Item 7: Batimento de presença (~30 segundos) enquanto o médico está logado em /consultorio com ON ativo.
  // Sem batimento por 2 minutos (aba fechada ou desconectado), a vitrine mostra offline automaticamente.
  useEffect(() => {
    if (!doctor?.id || !isOnline) return;

    sendDoctorPresenceHeartbeat(supabase, {
      doctorId: doctor.id,
      userId: doctor.user_id,
      isOnline: true,
      event: "doctor_presence_enter",
    }).catch(() => {});

    const hbTimer = setInterval(() => {
      sendDoctorPresenceHeartbeat(supabase, {
        doctorId: doctor.id,
        userId: doctor.user_id,
        isOnline: true,
        event: "doctor_presence_heartbeat",
      }).catch(() => {});
    }, DOCTOR_PRESENCE_HEARTBEAT_INTERVAL_MS);

    const handlePageUnload = () => {
      sendDoctorPresenceHeartbeat(supabase, {
        doctorId: doctor.id,
        userId: doctor.user_id,
        isOnline: false,
        event: "doctor_presence_exit",
      }).catch(() => {});
    };

    window.addEventListener("pagehide", handlePageUnload);
    window.addEventListener("beforeunload", handlePageUnload);

    return () => {
      clearInterval(hbTimer);
      window.removeEventListener("pagehide", handlePageUnload);
      window.removeEventListener("beforeunload", handlePageUnload);
    };
  }, [doctor?.id, doctor?.user_id, isOnline]);

  const toggleOnlineStatus = async () => {
    try {
      setUpdatingStatus(true);
      const newStatus = !isOnline;

      // Update local state & localStorage for immediate UI sync
      setIsOnline(newStatus);
      if (doctor?.id) {
        localStorage.setItem(`doctor_online_status_${doctor.id}`, String(newStatus));
      }

      // Attempt Supabase update + presence log
      if (doctor?.id) {
        await sendDoctorPresenceHeartbeat(supabase, {
          doctorId: doctor.id,
          userId: doctor.user_id,
          isOnline: newStatus,
          event: newStatus ? "doctor_presence_enter" : "doctor_presence_exit",
        });
      }

      // Ao ficar ONLINE, pedimos a localização do médico (1x) para cruzar pacientes próximos.
      if (newStatus) {
        const { captureUserGeolocation } = await import("@/lib/geolocation-capture");
        captureUserGeolocation(true, "doctor_online").catch(() => {});
      }

      toast.success(newStatus ? "🟢 Você está ONLINE — Card Ativo na página Profissionais." : "🔴 Você está OFFLINE no card de Profissionais.");
    } catch (error: any) {
      console.error("Error toggling status:", error);
      toast.error("Erro ao atualizar status de disponibilidade: " + (error?.message || "Tente novamente."));
    } finally {
      setUpdatingStatus(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-dvh bg-background flex flex-col">
        <Navbar />
        <div className="flex-1 flex items-center justify-center">
          <Loader2 className="animate-spin text-primary h-8 w-8" />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-dvh bg-background flex flex-col">
      <Navbar />
      
      {doctor && (
        <div className="px-4 pb-3 pt-[calc(var(--site-header-height,128px)+12px)] bg-card border-b flex justify-between items-center flex-wrap gap-3">
          <button
            onClick={toggleOnlineStatus}
            disabled={updatingStatus}
            aria-pressed={isOnline}
            className={`w-full order-first flex items-center gap-3 px-4 py-3 rounded-2xl border-2 font-black text-lg transition-all ${isOnline ? "bg-primary/15 border-primary text-primary shadow-[0_0_18px_hsl(var(--primary)/0.45)]" : "bg-muted/50 border-border text-muted-foreground"}`}
          >
            <img src="/dr-verdinho.png" alt="" className={`w-11 h-11 rounded-full object-cover bg-background ${isOnline ? "" : "grayscale opacity-70"}`} />
            <span className="flex-1 text-left leading-tight">
              <span className="block text-xs font-bold opacity-80">{profile?.full_name || doctor.name}</span>
              {isOnline ? "ON · Atendendo" : "OFF · Toque para ficar ON"}
            </span>
            <span className={`w-3.5 h-3.5 rounded-full ${isOnline ? "bg-primary animate-pulse" : "bg-muted-foreground/50"}`} />
          </button>
          <div className="w-full -mx-4 sm:mx-0"><FrogMoodBanner /></div>
          <div className="w-full">
            <ScreenMirrorPanel userId={account.user?.id ?? null} signingOut={account.signingOut} />
          </div>
          <div className="w-full">
            <ProfileAvatarCard
              userId={profile?.id}
              fullName={profile?.full_name || doctor.name || "Médico"}
              phone={profile?.phone}
              avatarUrl={profile?.avatar_url || doctor.avatar_url}
              completedCount={0}
              onUpdated={(url) => setProfile((p: any) => ({ ...p, avatar_url: url }))}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button 
              onClick={() => window.history.back()}
              className="px-3 py-1.5 rounded-xl bg-muted/60 hover:bg-muted text-foreground font-bold text-xs flex items-center gap-1 transition-colors"
              title="Voltar à página anterior"
            >
              <ArrowLeft size={16} /> <span className="hidden sm:inline">Voltar</span>
            </button>



            <button 
              onClick={() => {
                const lastName = (profile?.full_name || '').split(' ').slice(-1)[0] || 'MEDICO';
                const refCode = doctor.crm ? `DR_${lastName}_CRM${doctor.crm}`.toUpperCase() : doctor.id;
                navigator.clipboard.writeText(`https://plantayraiz.com.br/cadastro-profissional?ref=${refCode}`);
                toast.success("Link copiado! Envie para seus convidados.");
              }}
              className="px-4 py-1.5 rounded-full whitespace-nowrap text-xs font-bold flex items-center gap-2 transition-colors shadow-sm bg-gradient-to-r from-purple-600 to-indigo-600 text-white hover:opacity-90"
            >
              <Gift size={15} /> Link Médico Sócio
            </button>

            <button 
              onClick={() => openGlobalTour("medico")}
              className="px-4 py-1.5 rounded-full whitespace-nowrap text-xs font-bold flex items-center gap-2 transition-all shadow-sm bg-gradient-to-r from-sky-500 to-blue-600 text-white hover:scale-105"
            >
              <Sparkles size={15} /> 🚀 Tour 3D (93% PIX)
            </button>

            <button
              onClick={() => setShowProntuarioModal(true)}
              className="px-4 py-1.5 rounded-full whitespace-nowrap text-xs md:text-sm font-extrabold flex items-center gap-2 transition-all shadow-md bg-gradient-to-r from-emerald-600 to-green-700 text-white hover:scale-105 border border-emerald-400/40"
              title="Importar e Exportar Prontuário / Buscar Paciente por Nome ou CPF"
            >
              <FolderUp size={15} /> 📂 Importar / Exportar Prontuário & CPF
            </button>

            <button
              onClick={() => setShowScheduleModal(true)}
              className="px-4 py-1.5 rounded-full whitespace-nowrap text-xs md:text-sm font-extrabold flex items-center gap-2 transition-all shadow-md bg-gradient-to-r from-blue-600 to-indigo-700 text-white hover:scale-105 border border-blue-400/40"
              title="Escolher Horários de Atendimento para Pacientes Agendados e Consulta por Vídeo"
            >
              <CalendarRange size={15} /> 📅 Escolher Horários & Vídeo
            </button>

            <Link
              to="/atualizar-documentos-medico"
              className="px-4 py-1.5 rounded-full whitespace-nowrap text-xs md:text-sm font-extrabold flex items-center gap-2 transition-all shadow-md bg-gradient-to-r from-emerald-600/30 to-teal-600/30 text-emerald-300 hover:bg-emerald-500/20 border border-emerald-500/60 hover:scale-105"
              title="Anexar documentos KYC, CRM, comprovação de especialidade e dados de cadastro"
            >
              <FolderUp size={15} /> 📎 Atualizar Cadastro & KYC
            </Link>

            <button
              onClick={() => setShowCashOutModal(true)}
              data-testid="doctor-sacar-button"
              className="px-4 py-1.5 rounded-full whitespace-nowrap text-xs md:text-sm font-extrabold flex items-center gap-2 transition-all shadow-md bg-gradient-to-r from-amber-500 to-emerald-600 text-black hover:scale-105 border border-amber-300/60"
              title="Sacar saldo disponível via Pix (com confirmação de chave mascarada)"
            >
              <Wallet size={15} /> 💸 Sacar {walletBalance > 0 ? `(R$ ${walletBalance.toFixed(2).replace(".", ",")})` : ""}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            {nextAppointment ? (
              <Link to={`/workspace-medico?patient=${nextAppointment.patient_id}&appt=${nextAppointment.id}`} className="px-4 py-1.5 rounded-full whitespace-nowrap text-sm font-bold flex items-center gap-2 transition-colors shadow-sm bg-blue-600 text-white hover:bg-blue-700">
                <Video size={16} /> Iniciar Vídeo
              </Link>
            ) : (
              <span className="px-4 py-1.5 rounded-full whitespace-nowrap text-sm font-bold flex items-center gap-2 bg-muted text-muted-foreground">
                <Video size={16} /> Sem consulta agendada
              </span>
            )}
            {/* 🔔 Sino de Notificações do Admin */}
            <button
              onClick={() => setShowNotificationsModal(true)}
              className={`p-2 rounded-full relative transition-all shadow-sm ${
                unreadCount > 0 
                  ? "bg-rose-500 text-white animate-bounce ring-2 ring-rose-400" 
                  : "bg-muted/70 hover:bg-muted text-foreground"
              }`}
              title="Notificações & Recados da Administração"
            >
              <Bell size={18} />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 bg-white text-rose-600 text-[10px] font-black w-4 h-4 rounded-full flex items-center justify-center border border-rose-500">
                  {unreadCount}
                </span>
              )}
            </button>


          </div>
        </div>
      )}

      {/* 🔔 MODAL DE RECADOS DA ADMINISTRAÇÃO */}
      <Dialog open={showNotificationsModal} onOpenChange={setShowNotificationsModal}>
        <DialogContent className="max-w-md bg-card border-border">
          <DialogHeader className="border-b pb-3">
            <DialogTitle className="text-lg font-black flex items-center gap-2 text-foreground">
              <Bell className="text-rose-400" size={20} /> Recados & Notificações da Administração
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Mensagens diretas enviadas pela equipe de auditoria da Planta y Raíz.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3 py-3 max-h-[60vh] overflow-y-auto">
            {notifications.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground text-xs">
                Nenhum recado ou pendência no momento. Seu cadastro está regular!
              </div>
            ) : (
              notifications.map((n) => (
                <div 
                  key={n.id}
                  className={`p-3 rounded-xl border transition-all ${
                    n.type === 'urgent' 
                      ? 'bg-rose-950/20 border-rose-500/40 text-foreground' 
                      : 'bg-muted/30 border-border text-foreground'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <Badge variant={n.type === 'urgent' ? 'destructive' : 'secondary'} className="text-[10px] font-bold">
                      {n.type === 'urgent' ? '🔴 ATENÇÃO - URGENTE' : '🟢 INFORMATIVO'}
                    </Badge>
                    <span className="text-[10px] text-muted-foreground">{n.date}</span>
                  </div>
                  <p className="text-xs font-bold text-foreground mt-1">{n.title}</p>
                  <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">{n.message}</p>
                </div>
              ))
            )}
          </div>

          {notifications.length > 0 && (
            <div className="pt-2 border-t flex justify-end">
              <Button size="sm" onClick={markAllAsRead} className="text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl">
                <CheckCircle2 size={14} className="mr-1.5" /> Marcar como Lido
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {doctor && !doctor.is_verified && (
        <div className="px-4 py-3 bg-amber-500/10 border-b border-amber-500/20">
          <div className="container mx-auto flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" />
            <div>
              <h4 className="text-sm font-semibold text-amber-500">Cadastro em Análise</h4>
              <p className="text-sm text-amber-500/80 mt-1">
                ⚡ Seu cadastro está em análise pela nossa Diretoria Técnica. O prazo de aprovação e publicação do seu Card na plataforma é de até 12 horas. Enquanto isso, complete seus documentos e horários.
              </p>
            </div>
          </div>
        </div>
      )}

      <div className={`flex-1 container mx-auto pb-6 ${doctor ? "pt-6" : "pt-[calc(var(--site-header-height,128px)+16px)]"}`}>
        {doctor?.id && (
          <div className="mb-5">
            <ConsultationOfferBanner doctorId={doctor.id} />
          </div>
        )}
        {doctor && profile && (
          <div className="mb-5">
            <PendingDocsNotice userId={doctor.user_id} profile={profile} doctorName={profile.full_name} />
          </div>
        )}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">

          <TabsList className="mb-6 w-full flex flex-nowrap overflow-x-auto h-auto p-1.5 bg-card/90 backdrop-blur-md border border-border/60 rounded-xl gap-2 whitespace-nowrap scrollbar-none">
            <TabsTrigger value="atendimentos" className="shrink-0 whitespace-nowrap px-4 py-2 text-xs md:text-sm font-bold rounded-lg transition-all">Atendimentos</TabsTrigger>
            <TabsTrigger value="meu-kit" className="shrink-0 whitespace-nowrap px-4 py-2 text-xs md:text-sm font-extrabold rounded-lg transition-all bg-emerald-500/15 text-emerald-500 data-[state=active]:bg-emerald-600 data-[state=active]:text-white border border-emerald-500/30">
              🧰 Meu Kit do Assinante
            </TabsTrigger>
            <TabsTrigger value="prontuarios-pacientes" className="shrink-0 whitespace-nowrap px-4 py-2 text-xs md:text-sm font-extrabold rounded-lg transition-all bg-emerald-500/15 text-emerald-400 data-[state=active]:bg-emerald-600 data-[state=active]:text-white border border-emerald-500/30">
              📂 Prontuário & Pacientes (Importar / Exportar / CPF)
            </TabsTrigger>
            <TabsTrigger value="horarios-video" className="shrink-0 whitespace-nowrap px-4 py-2 text-xs md:text-sm font-extrabold rounded-lg transition-all bg-blue-500/15 text-blue-400 data-[state=active]:bg-blue-600 data-[state=active]:text-white border border-blue-500/30">
              📅 Horários & Consulta por Vídeo
            </TabsTrigger>
            <TabsTrigger value="copiloto-vip" className="shrink-0 whitespace-nowrap px-4 py-2 text-xs md:text-sm font-extrabold rounded-lg transition-all bg-gradient-to-r from-emerald-500/20 to-cyan-500/20 text-emerald-400 data-[state=active]:bg-gradient-to-r data-[state=active]:from-emerald-500 data-[state=active]:to-teal-500 data-[state=active]:text-black border border-emerald-500/30">
              🧠 Copiloto de Evidências (PubMed)
            </TabsTrigger>
            <TabsTrigger value="juridico" className="shrink-0 whitespace-nowrap px-4 py-2 text-xs md:text-sm font-extrabold rounded-lg transition-all bg-indigo-500/15 text-indigo-400 data-[state=active]:bg-indigo-600 data-[state=active]:text-white border border-indigo-500/30">
              ⚖️ Assistente Jurídico
            </TabsTrigger>
            <TabsTrigger value="financeiro" className="shrink-0 whitespace-nowrap px-4 py-2 text-xs md:text-sm font-bold rounded-lg transition-all">
              💰 Financeiro
            </TabsTrigger>
            <TabsTrigger value="ranking-plantacoin" className="shrink-0 whitespace-nowrap px-4 py-2 text-xs md:text-sm font-bold rounded-lg transition-all bg-amber-500/10 text-amber-400 data-[state=active]:bg-amber-500 data-[state=active]:text-black">
              🏆 Ranking & PlantaCoins
            </TabsTrigger>
            <TabsTrigger value="fila-assincrona" className="shrink-0 whitespace-nowrap px-4 py-2 text-xs md:text-sm font-bold rounded-lg transition-all">Fila Assíncrona</TabsTrigger>
            <TabsTrigger value="perfil" className="shrink-0 whitespace-nowrap px-4 py-2 text-xs md:text-sm font-extrabold rounded-lg transition-all bg-amber-500/15 text-amber-400 data-[state=active]:bg-amber-600 data-[state=active]:text-white border border-amber-500/40">📎 Meu Cadastro & Documentos KYC</TabsTrigger>
            <TabsTrigger value="time" className="shrink-0 whitespace-nowrap px-4 py-2 text-xs md:text-sm font-bold rounded-lg transition-all">Meu Time</TabsTrigger>
            <TabsTrigger value="educacao" className="shrink-0 whitespace-nowrap px-4 py-2 text-xs md:text-sm font-bold rounded-lg transition-all">Educação Continuada</TabsTrigger>
          </TabsList>
          
          <TabsContent value="atendimentos" className="mt-0 border-0 p-0">
            {doctor?.id ? <RealWaitingRoom doctorId={doctor.id} /> : null}
          </TabsContent>

          <TabsContent value="prontuarios-pacientes" className="mt-0 border-0 p-0">
            <DoctorProntuarioImportExportModal
              inline
              doctorId={doctor?.id}
              doctorName={profile?.full_name}
            />
          </TabsContent>

          <TabsContent value="horarios-video" className="mt-0 border-0 p-0">
            <DoctorScheduleAndVideoModal
              inline
              doctorId={doctor?.id}
            />
          </TabsContent>

          <TabsContent value="meu-kit" className="mt-0 border-0 p-0">
            <MeuKitAssinante planTier={doctor?.plan_tier} onOpenTab={setActiveTab} />
          </TabsContent>

          <TabsContent value="copiloto-vip" className="mt-0 border-0 p-0">
            <CopilotoEvidencias />
          </TabsContent>

          <TabsContent value="juridico" className="mt-0 border-0 p-0">
            <AssistenteJuridico />
          </TabsContent>

          <TabsContent value="financeiro" className="mt-0 border-0 p-0">
            {doctor?.id ? <DoctorFinancePanel doctorId={doctor.id} /> : null}
          </TabsContent>

          <TabsContent value="ranking-plantacoin" className="mt-0 border-0 p-0">
            <DoctorRankingPlantaCoin />
          </TabsContent>

          <TabsContent value="fila-assincrona" className="mt-0 border-0 p-0">
            <FilaAssincrona currentTier={doctor?.plan_tier} />
          </TabsContent>
          
          <TabsContent value="perfil" className="mt-0">
            {doctor?.id && doctor?.user_id && <DoctorShareLinks doctorId={doctor.id} userId={doctor.user_id} />}
            {doctor && profile ? (
              <DoctorProfileSettings
                doctor={doctor} 
                profile={profile} 
                onUpdate={fetchData} 
              />
            ) : (
              <div className="text-center py-10 text-muted-foreground">
                Perfil médico não encontrado.
              </div>
            )}
          </TabsContent>
          
          <TabsContent value="time" className="mt-0">
            {doctor && profile ? (
              <DoctorTeamDashboard doctor={doctor} profile={profile} />
            ) : (
              <div className="p-10 text-center border rounded-xl bg-card">
                <p className="text-muted-foreground mt-2">Carregando dados do time...</p>
              </div>
            )}
          </TabsContent>

          <TabsContent value="educacao" className="mt-0">
            <DoctorEducationDashboard />
          </TabsContent>
        </Tabs>
      </div>
      <DoctorProntuarioImportExportModal
        open={showProntuarioModal}
        onOpenChange={setShowProntuarioModal}
        doctorId={doctor?.id}
        doctorName={profile?.full_name}
      />
      <DoctorScheduleAndVideoModal
        open={showScheduleModal}
        onOpenChange={setShowScheduleModal}
        doctorId={doctor?.id}
      />
      <DoctorCashOutModal
        open={showCashOutModal}
        onOpenChange={setShowCashOutModal}
        balanceReais={walletBalance}
        plantaCoinBalance={0}
        doctorId={doctor?.id || ""}
        pixKey={walletPixKey}
        onSuccess={fetchData}
      />
      <InteractiveTour3DModal initialRole="medico" autoOpen={true} />
    </div>
  );
};

export default Consultorio;
