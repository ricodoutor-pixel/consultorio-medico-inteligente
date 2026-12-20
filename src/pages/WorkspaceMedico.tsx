import { DoctorIoMTDashboard } from '@/components/diagnostics/DoctorIoMTDashboard';
import { useState, useEffect } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { Navbar } from "@/components/Navbar";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import { FileText, Clock, FilePlus, ChevronLeft, Calendar, Stethoscope, Video, MessageSquare, BookOpen, Brain, Sparkles, Loader2, FolderUp } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { DoctorQuickActions } from "@/components/doctor/DoctorQuickActions";
import { PrescriptionTemplates } from "@/components/doctor/PrescriptionTemplates";
import { TriageSummaryCard } from "@/components/doctor/TriageSummaryCard";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { JitsiRoom, VideoAccessError } from "@/components/consultation/JitsiRoom";
import { requestConsultationVideoAccess } from "@/lib/consultation-video";
import { ConsultationChatPanel } from "@/components/consultation/ConsultationChatPanel";
import { isConsultationAppointmentId } from "@/lib/consultation-chat";
import { FreeSignatureModal } from "@/components/prescription/FreeSignatureModal";
import { generatePrescriptionPDF } from "@/lib/prescriptionPDF";
import { loadDoctorSignatureImageUrl } from "@/lib/kyc-docs";
import { Cid10Search } from "@/components/doctor/Cid10Search";
import { PatientTimeline } from "@/components/doctor/PatientTimeline";
import { PatientEvolutionChart } from "@/components/doctor/PatientEvolutionChart";
import { ClinicalAlertsBar } from "@/components/doctor/ClinicalAlertsBar";
import { AnamnesisTemplatePicker } from "@/components/doctor/AnamnesisTemplatePicker";
import { ScribeRecorder } from "@/components/doctor/ScribeRecorder";
import { APP_CONFIG } from "@/lib/app-config";
import { ageOn, CONSULTATION_DOCUMENTS, type ConsultationDocumentKind, parsePrescriptionText } from "@/lib/consultation-prescription";
import type { Json } from "@/integrations/supabase/types";
import { DrugInteractionAlertCard } from "@/components/consultation/DrugInteractionAlertCard";
import { ManualMedicoModal } from "@/components/medico/ManualMedicoModal";
import { loadDoctorPatientRecords } from "@/components/doctor/DoctorProntuarioImportExportModal";
import { DoctorShareLinks } from "@/components/doctor/DoctorShareLinks";

const WorkspaceMedico = () => {
  const [searchParams] = useSearchParams();
  const patientId = searchParams.get("patient");
  const appointmentId = searchParams.get("appt");
  const type = searchParams.get("type") || "video"; // "video" or "chat"
  const paramName = searchParams.get("name");
  const paramCpf = searchParams.get("cpf");
  
  const navigate = useNavigate();
  const { toast } = useToast();
  
  const [patient, setPatient] = useState<any>(null);
  const [appointment, setAppointment] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [isOnline, setIsOnline] = useState(false);
  const [doctorId, setDoctorId] = useState<string | null>(null);
  const [doctorUserId, setDoctorUserId] = useState<string | null>(null);

  // EMR state
  const [notes, setNotes] = useState("");
  const [diagnosis, setDiagnosis] = useState("");
  const [diagnosisCid, setDiagnosisCid] = useState("");
  const [treatmentPlan, setTreatmentPlan] = useState("");
  
  // Prescription state
  const [prescriptionText, setPrescriptionText] = useState("");
  const [issuingRx, setIssuingRx] = useState(false);
  const [rxSigning, setRxSigning] = useState<{
    prescriptionId: string; base64: string; filename: string; doctorName: string; doctorCrm: string;
  } | null>(null);
  const [rxSignedUrl, setRxSignedUrl] = useState<string | null>(null);
  const [docKind, setDocKind] = useState<ConsultationDocumentKind>("simples");
  const [activeTab, setActiveTab] = useState("evolution");
  // Atalhos do topo abrem a aba de documentos já no tipo escolhido.
  const openDocument = (kind: ConsultationDocumentKind) => {
    setDocKind(kind);
    setPrescriptionText("");
    setRxSignedUrl(null);
    setActiveTab("prescription");
  };

  // Copilot state
  const [copilotLoading, setCopilotLoading] = useState(false);
  const [copilotSuggestion, setCopilotSuggestion] = useState("");

  // Video Room State
  const [roomInfo, setRoomInfo] = useState<{ roomName: string; domain: string; jwt?: string } | null>(null);
  const [roomError, setRoomError] = useState<string | null>(null);

  // Sala da consulta real: mesma sala do paciente, nunca outro servidor em caso de falha.
  const loadRealVideoRoom = async () => {
    if (!appointmentId) return;
    setRoomError(null);
    setRoomInfo(null);
    try {
      setRoomInfo(await requestConsultationVideoAccess((name, options) => supabase.functions.invoke(name, options), appointmentId));
    } catch (err) {
      setRoomError(err instanceof Error ? err.message : "Não foi possível abrir o vídeo agora.");
    }
  };

  useEffect(() => {
    if (!patientId || !appointmentId) {
      navigate("/dashboard-medico");
      return;
    }
    fetchData();
  }, [patientId, appointmentId]);

  const fetchData = async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      
      if (session) {
         const { data: realDoc } = await supabase
           .from("doctors")
           .select("id")
           .eq("user_id", session.user.id)
           .maybeSingle();
         setDoctorUserId(session.user.id);
         const docId = realDoc?.id || session.user.id;
         setDoctorId(docId);
         setIsOnline(localStorage.getItem(`doctor_online_${docId}`) === "true");
      }

      const [patientRes, apptRes, recordRes, roomRes] = await Promise.all([
        supabase.from("profiles").select("*").eq("id", patientId).maybeSingle(),
        supabase.from("appointments").select("*").eq("id", appointmentId).maybeSingle(),
        supabase.from("medical_records").select("*").eq("appointment_id", appointmentId).maybeSingle(),
        // Consulta real usa consultation-video-token (abaixo); create-video-room alteraria o status da consulta.
        type === 'video' && !isConsultationAppointmentId(appointmentId)
          ? supabase.functions.invoke("create-video-room", { body: { appointmentId } })
          : Promise.resolve({ data: null, error: null })
      ]);

      const importedMatch = loadDoctorPatientRecords().find((r) => r.id === patientId);

      if (patientRes.data) {
        setPatient(patientRes.data);
      } else if (importedMatch || paramName) {
        setPatient({
          id: patientId || importedMatch?.id || "paciente-importado",
          full_name: importedMatch?.name || paramName || "Paciente Agendado",
          cpf: importedMatch?.cpf || paramCpf || "Não informado",
          email: importedMatch?.email || "",
          whatsapp: importedMatch?.phone || "",
        });
      } else {
        // Nunca inventar paciente: mostra que os dados não foram carregados.
        setPatient({ id: patientId, full_name: "Paciente (dados não carregados)" });
      }

      if (apptRes.data) {
        setAppointment(apptRes.data);
      } else {
        setAppointment({
          id: appointmentId,
          patient_id: patientId,
          type,
          status: "unknown",
          notes: importedMatch?.clinicalNotes || "",
        });
      }

      if (recordRes.data) {
        if (recordRes.data.notes) setNotes(recordRes.data.notes);
        if (recordRes.data.diagnosis) setDiagnosis(recordRes.data.diagnosis);
        if (recordRes.data.diagnosis_cid) setDiagnosisCid(recordRes.data.diagnosis_cid);
        if (recordRes.data.treatment_plan) setTreatmentPlan(recordRes.data.treatment_plan);
      } else if (importedMatch) {
        setNotes(importedMatch.clinicalNotes || "");
        setDiagnosis(importedMatch.diagnosisCid || "");
        setTreatmentPlan(importedMatch.treatmentPlan || "");
      }
      // Sem prontuário: campos começam vazios — nunca preencher dados clínicos de exemplo.
      
      const isRealAppointment = Boolean(appointmentId && /^[0-9a-f-]{36}$/i.test(appointmentId));
      if (isRealAppointment && apptRes.data && !["in_progress", "completed", "cancelled"].includes(apptRes.data.status)) {
        // Médico entrou: o paciente vê a sala abrir na página da consulta.
        const { error: joinErr } = await supabase.from("appointments").update({ status: "in_progress", updated_at: new Date().toISOString() }).eq("id", appointmentId!);
        if (!joinErr) setAppointment({ ...apptRes.data, status: "in_progress" });
      }
      if (isRealAppointment && apptRes.data?.payment_status === "paid" && !["completed", "cancelled"].includes(apptRes.data.status)) {
        // Avisa o paciente por WhatsApp que o médico entrou (o servidor envia uma única vez por consulta).
        void supabase.functions.invoke("consultation-patient-notify", {
          body: { appointment_id: appointmentId, event: "doctor_joined" },
        });
      }
      if (type === 'video') {
        if (isRealAppointment) {
          // Mesma sala que o paciente abre (Jitsi próprio com token quando configurado no servidor).
          void loadRealVideoRoom();
        } else if (roomRes.data?.ok && roomRes.data?.roomName) {
          setRoomInfo({
            roomName: roomRes.data.roomName,
            domain: roomRes.data.domain,
            jwt: roomRes.data.doctorJwt
          });
        } else {
          // Fallback resiliente para sala de telemedicina segura
          setRoomInfo({
            roomName: `plantayraiz-consultorio-${appointmentId || 'sim-01'}`,
            domain: "meet.jit.si",
          });
        }
      }
    } catch (e) {
      console.error(e);
      // Erro de rede: não inventa paciente; mantém a sala da consulta real para não interromper o atendimento.
      setPatient((prev: Record<string, unknown> | null) => prev ?? { id: patientId, full_name: "Paciente (dados não carregados)" });
      toast({ title: "Falha ao carregar a consulta", description: "Verifique a conexão e recarregue a página.", variant: "destructive" });
      if (type === "video" && appointmentId && /^[0-9a-f-]{36}$/i.test(appointmentId)) {
        void loadRealVideoRoom();
      }
    } finally {
      setLoading(false);
    }
  };

  const toggleOnline = async (val: boolean) => {
    setIsOnline(val);
    localStorage.setItem(`mock_online_${doctorId}`, String(val));
    window.dispatchEvent(new Event("mock_online_changed"));
    
    // Atualiza o status real no banco de dados para refletir na vitrine
    const { data: { session } } = await supabase.auth.getSession();
    if (session) {
      const { error } = await supabase.from('doctors').update({
        is_online: val,
        is_available: val
      }).eq('user_id', session.user.id);
      
      if (error) {
        console.error("Erro ao atualizar status:", error);
        toast({ title: "Erro", description: "Falha ao sincronizar status online.", variant: "destructive" });
        return;
      }
    }
    
    toast({ title: val ? "Você está Online ✅" : "Você está Offline" });
  };

  const handleSaveEMR = async () => {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) return;

    try {
      if (!patientId) throw new Error("sem paciente");
      const { error } = await supabase.from("medical_records").insert({
        patient_id: patientId,
        doctor_id: session.user.id,
        appointment_id: isConsultationAppointmentId(appointmentId) ? appointmentId : null,
        notes: notes,
        diagnosis: diagnosis,
        diagnosis_cid: diagnosisCid || null,
        treatment_plan: treatmentPlan,
      });
      if (error) throw error;
      toast({ title: "Salvo com sucesso", description: "Evolução registrada no prontuário." });
    } catch (error) {
      toast({ title: "Erro", description: "Não foi possível salvar.", variant: "destructive" });
    }
  };

  // Receita: grava a prescrição, gera o PDF timbrado e abre a assinatura gov.br (ITI).
  const issuePrescription = async () => {
    const docMeta = CONSULTATION_DOCUMENTS[docKind];
    const items = parsePrescriptionText(prescriptionText);
    if (!items.length) {
      toast({ title: "Documento vazio", description: "Escreva o conteúdo do documento.", variant: "destructive" });
      return;
    }
    if (!isConsultationAppointmentId(appointmentId) || !patientId || !doctorUserId) {
      toast({ title: "Receita indisponível", description: "A receita só pode ser emitida numa consulta real.", variant: "destructive" });
      return;
    }
    setIssuingRx(true);
    try {
      const [{ data: doc }, { data: docProfile }] = await Promise.all([
        supabase.from("doctors").select("id, crm, crm_state, is_verified").eq("user_id", doctorUserId).maybeSingle(),
        supabase.from("profiles").select("full_name").eq("id", doctorUserId).maybeSingle(),
      ]);
      if (!doc?.is_verified) throw new Error("Seu cadastro médico precisa estar aprovado para emitir receitas.");

      const { data: rx, error: rxErr } = await supabase
        .from("prescriptions")
        .insert({
          doctor_id: doc.id,
          patient_id: patientId,
          appointment_id: appointmentId,
          medications: (docKind === "simples" ? items : []) as unknown as Json,
          instructions: prescriptionText.trim(),
          prescription_type: docKind,
          status: "draft",
        })
        .select("id")
        .single();
      if (rxErr || !rx) throw new Error(`Não foi possível registrar o documento (${docMeta.label.toLowerCase()}).`);

      const pdf = await generatePrescriptionPDF({
        clinicName: APP_CONFIG.COMPANY.NAME,
        clinicPhone: APP_CONFIG.COMPANY.PHONE,
        doctorName: docProfile?.full_name || "Médico(a)",
        doctorCRM: doc.crm,
        doctorCRMState: doc.crm_state,
        patientName: patient?.full_name || "Paciente",
        patientCPF: patient?.cpf || "Não informado",
        patientAge: ageOn(patient?.date_of_birth),
        medications: items,
        documentTitle: docMeta.title,
        sectionTitle: docMeta.section,
        bodyText: prescriptionText.trim(),
        signatureUrl: (await loadDoctorSignatureImageUrl(doctorUserId).catch(() => null)) ?? undefined,
        date: new Date(),
      });
      setRxSigning({
        prescriptionId: rx.id,
        base64: pdf.output("datauristring").split(",")[1] ?? "",
        filename: `${docMeta.filePrefix}_${rx.id.slice(0, 8)}.pdf`,
        doctorName: docProfile?.full_name || "Médico(a)",
        doctorCrm: `${doc.crm}/${doc.crm_state}`,
      });
    } catch (e) {
      toast({ title: "Erro na receita", description: e instanceof Error ? e.message : "Tente de novo.", variant: "destructive" });
    } finally {
      setIssuingRx(false);
    }
  };

  const handleCopilotAction = async (action: "suggest_treatment" | "format_soap") => {
    setCopilotLoading(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) return;
      
      const { data, error } = await supabase.functions.invoke("clinical-copilot", {
        body: {
          action,
          patientInfo: patient?.full_name,
          notes: notes,
          triageSummary: typeof appointment?.notes === "string" ? appointment.notes : "",
        }
      });
      if (error) throw error;
      
      if (action === "suggest_treatment") {
        setCopilotSuggestion(data.result);
      } else if (action === "format_soap") {
        setNotes(data.result);
        toast({ title: "Transcrição Concluída", description: "Anotações convertidas para formato SOAP." });
      }
    } catch (err) {
      toast({ title: "Erro no Copiloto", description: "Falha ao conectar com a IA.", variant: "destructive" });
    } finally {
      setCopilotLoading(false);
    }
  };

  const isRealAppointment = isConsultationAppointmentId(appointmentId);
  const consultationLive =
    isRealAppointment && appointment?.payment_status === "paid" && appointment?.status === "in_progress";

  // Médico encerra (vídeo ou chat): o paciente passa para a avaliação, que libera o repasse.
  const endConsultation = async () => {
    if (isRealAppointment) {
      const { error } = await supabase
        .from("appointments")
        .update({ status: "completed", updated_at: new Date().toISOString() })
        .eq("id", appointmentId!);
      if (error) {
        toast({ title: "Não foi possível encerrar", description: "Tente de novo.", variant: "destructive" });
        return;
      }
    }
    navigate("/dashboard-medico");
  };

  if (loading) return <div className="flex h-dvh items-center justify-center">Carregando Workspace...</div>;

  return (
    <div className="flex flex-col h-dvh bg-background overflow-hidden">
      <Navbar />
      
      {/* Top Header */}
      <div className="h-16 border-b border-border bg-card/30 flex items-center justify-between px-6 mt-16 shrink-0">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={() => navigate("/dashboard-medico")}>
            <ChevronLeft size={20} />
          </Button>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-semibold text-lg">{patient?.full_name || "Paciente Remoto"}</h2>
              <Badge variant={type === 'video' ? "default" : "secondary"} className="text-[10px]">
                {type === 'video' ? "Teleconsulta por Vídeo - Resolução CFM 2.314/22" : "Consulta Médica por Chat Clínico"}
              </Badge>
            </div>
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <span className="flex items-center gap-1"><Clock size={12}/> {appointment?.scheduled_at ? new Date(appointment.scheduled_at).toLocaleDateString() : "Hoje"}</span>
              <span>•</span>
              <span className="flex items-center gap-1 uppercase">{type === 'video' ? <Video size={12}/> : <MessageSquare size={12}/>} Consulta</span>
            </div>
          </div>
        </div>
        
        <div className="flex items-center gap-4">
          <ManualMedicoModal />
          <Button 
            variant="outline" 
            size="sm" 
            onClick={() => navigate("/atualizar-documentos-medico")}
            className="text-xs h-8 px-2.5 border-emerald-500/40 text-emerald-400 hover:bg-emerald-500/10 hidden md:inline-flex items-center gap-1.5"
            title="Atualizar dados de cadastro ou anexar documentos KYC"
          >
            <FolderUp size={13} /> Cadastro & KYC
          </Button>
          <div className="flex items-center gap-2 px-4 py-1.5 rounded-full bg-background border border-border">
            <div className={`w-2.5 h-2.5 rounded-full ${isOnline ? "bg-primary animate-pulse" : "bg-muted-foreground"}`} />
            <span className="text-xs font-bold mr-2">{isOnline ? "Online" : "Offline"}</span>
            <Switch checked={isOnline} onCheckedChange={toggleOnline} className="scale-75 data-[state=checked]:bg-primary" />
          </div>
          
          <DoctorQuickActions 
            patientId={patientId || ""} 
            appointmentId={appointmentId || ""} 
            patientName={patient?.full_name || ""}
            onOpenDocument={openDocument}
            onEnd={() => void endConsultation()}
          />
        </div>
      </div>

      {/* Split Pane Area */}
      <div className="flex flex-1 overflow-hidden">
        
        {/* Left Side: Video/Chat iframe */}
        <div className="w-1/2 border-r border-border bg-black/5 flex flex-col relative min-h-0">
           <div className={type === 'video' ? "flex-1 min-h-0 flex flex-col" : "hidden"}>
           {type === 'video' ? (
             roomError ? (
               <VideoAccessError message={roomError} onRetry={() => void loadRealVideoRoom()} />
             ) : roomInfo ? (
               <JitsiRoom 
                 roomName={roomInfo.roomName}
                 domain={roomInfo.domain}
                 jwt={roomInfo.jwt}
                 isDoctor={true}
                 onClose={() => void endConsultation()}
               />
             ) : (
               <div className="flex-1 flex flex-col items-center justify-center">
                 <Loader2 className="w-10 h-10 text-primary animate-spin mb-4" />
                 <p className="text-muted-foreground font-bold">Iniciando sala criptografada...</p>
               </div>
             )
           ) : null}
           </div>

           {/* Chat ao vivo com o paciente (mesmas mensagens da tela do paciente) */}
           {isRealAppointment && doctorUserId ? (
             <div className={type === 'video' ? "h-[40%] min-h-[220px] border-t border-border" : "flex-1 min-h-0"}>
               <ConsultationChatPanel
                 appointmentId={appointmentId!}
                 doctorUserId={doctorUserId}
                 patientName={patient?.full_name}
                 live={consultationLive}
                 onEnd={type === 'video' ? undefined : () => void endConsultation()}
               />
             </div>
           ) : type !== 'video' ? (
             <div className="flex items-center justify-center h-full flex-col text-muted-foreground p-6 text-center">
               <MessageSquare size={48} className="mb-4 opacity-50" />
               <p>O chat abre apenas em uma consulta real paga.</p>
             </div>
           ) : null}
        </div>

        {/* Right Side: EMR & Tools */}
        <div className="w-1/2 flex flex-col bg-card/10 overflow-hidden">
          {doctorId && doctorUserId && (
            <div className="p-4 border-b border-border shrink-0">
              <DoctorShareLinks doctorId={doctorId} userId={doctorUserId} />
            </div>
          )}
          <div className="p-4 border-b border-border shrink-0 bg-background/50">
             <TriageSummaryCard notes={notes} />
          </div>

          <div className="flex-1 overflow-auto p-4">
            <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
              <TabsList className="w-full grid grid-cols-3 mb-6 bg-background/50 border border-border">
                <TabsTrigger value="evolution">Evolução (SOAP)</TabsTrigger>
                <TabsTrigger value="prescription">Receituário</TabsTrigger>
                <TabsTrigger value="history">Histórico</TabsTrigger>
              </TabsList>
              
              <TabsContent value="evolution" className="space-y-4">
                <ClinicalAlertsBar notes={typeof appointment?.notes === "string" ? appointment.notes : null} />
                <div className="space-y-2">
                  <Label>Diagnóstico / Hipótese (CID-10)</Label>
                  <Cid10Search
                    value={diagnosis}
                    onChange={(text) => {
                      setDiagnosis(text);
                      if (diagnosisCid && !text.startsWith(diagnosisCid)) setDiagnosisCid("");
                    }}
                    onSelect={(item) => setDiagnosisCid(item[0])}
                  />
                </div>
                <div className="space-y-2">
                  <div className="flex justify-between items-end mb-1">
                    <Label>Evolução / Notas Clínicas</Label>
                    <div className="flex gap-2">
                    <AnamnesisTemplatePicker notes={notes} onChange={setNotes} />
                    <Button variant="outline" size="sm" className="h-7 text-xs bg-purple-50 text-purple-700 border-purple-200 hover:bg-purple-100 hover:text-purple-800" onClick={() => handleCopilotAction("format_soap")} disabled={copilotLoading || !notes}>
                      {copilotLoading ? <Loader2 size={12} className="mr-1 animate-spin" /> : <Sparkles size={12} className="mr-1" />}
                      Formatar em SOAP
                    </Button>
                    </div>
                  </div>
                  <ScribeRecorder
                    appointmentId={isConsultationAppointmentId(appointmentId) ? appointmentId! : undefined}
                    onSoap={(text) => setNotes((prev) => (prev.trim() ? `${prev.trimEnd()}\n\n${text}` : text))} />
                  <Textarea className="min-h-[150px]" placeholder="Paciente relata melhora no quadro álgico após início de CBD 20%..." value={notes} onChange={e => setNotes(e.target.value)} />
                </div>
                <div className="space-y-2">
                  <div className="flex justify-between items-end mb-1">
                    <Label>Plano Terapêutico</Label>
                    <Button variant="outline" size="sm" className="h-7 text-xs bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100 hover:text-emerald-800" onClick={() => handleCopilotAction("suggest_treatment")} disabled={copilotLoading}>
                      {copilotLoading ? <Loader2 size={12} className="mr-1 animate-spin" /> : <Brain size={12} className="mr-1" />}
                      Copiloto: Sugerir Tratamento
                    </Button>
                  </div>
                  {copilotSuggestion && (
                    <div className="p-3 bg-emerald-50/50 border border-emerald-100 rounded-lg mb-2 relative group">
                      <Button variant="ghost" size="icon" className="absolute top-1 right-1 h-6 w-6 opacity-0 group-hover:opacity-100 transition-opacity" onClick={() => setCopilotSuggestion("")}>&times;</Button>
                      <p className="text-xs font-bold text-emerald-800 mb-1 flex items-center gap-1"><Brain size={12}/> Sugestão do Copiloto (Revisar):</p>
                      <p className="text-xs text-emerald-700 whitespace-pre-wrap">{copilotSuggestion}</p>
                      <Button variant="link" size="sm" className="p-0 h-auto text-xs text-emerald-600 mt-2" onClick={() => setTreatmentPlan(prev => prev ? prev + "\n" + copilotSuggestion : copilotSuggestion)}>Incorporar ao Plano</Button>
                    </div>
                  )}
                  <Textarea className="min-h-[100px]" placeholder="Ajuste de dose, solicitar novos exames..." value={treatmentPlan} onChange={e => setTreatmentPlan(e.target.value)} />
                </div>
                <Button className="w-full" onClick={handleSaveEMR}><FilePlus size={16} className="mr-2"/> Salvar Evolução</Button>
              </TabsContent>
              
              <TabsContent value="prescription" className="space-y-4">
                <div className="flex flex-wrap gap-2">
                  {(Object.keys(CONSULTATION_DOCUMENTS) as ConsultationDocumentKind[]).map((k) => (
                    <Button
                      key={k}
                      type="button"
                      size="sm"
                      variant={docKind === k ? "default" : "outline"}
                      onClick={() => openDocument(k)}
                    >
                      {CONSULTATION_DOCUMENTS[k].label}
                    </Button>
                  ))}
                </div>
                {docKind === "simples" && (
                  <PrescriptionTemplates onSelectTemplate={(text) => setPrescriptionText(prev => prev ? prev + '\n\n' + text : text)} />
                )}
                <div className="space-y-2 mt-4">
                  <Label>{docKind === "simples" ? "Posologia (Receituário Simples)" : CONSULTATION_DOCUMENTS[docKind].label}</Label>
                  <Textarea
                    className="min-h-[200px] font-mono text-sm"
                    value={prescriptionText}
                    onChange={e => setPrescriptionText(e.target.value)}
                    placeholder={CONSULTATION_DOCUMENTS[docKind].placeholder}
                  />
                </div>

                <DrugInteractionAlertCard
                  cannabinoids={prescriptionText}
                  patientMedications={notes}
                  className="mt-2"
                />

                <Button
                  className="w-full bg-blue-600 hover:bg-blue-700"
                  onClick={() => void issuePrescription()}
                  disabled={issuingRx || rxSignedUrl !== null}
                >
                  {issuingRx ? <Loader2 size={16} className="mr-2 animate-spin" /> : null}
                  {rxSignedUrl
                    ? `${CONSULTATION_DOCUMENTS[docKind].label} assinado(a) e entregue ao paciente`
                    : `Emitir & Assinar ${CONSULTATION_DOCUMENTS[docKind].label} (gov.br)`}
                </Button>
                {rxSigning && (
                  <FreeSignatureModal
                    open={!!rxSigning}
                    onOpenChange={(v) => { if (!v) setRxSigning(null); }}
                    prescriptionId={rxSigning.prescriptionId}
                    unsignedPdfBase64={rxSigning.base64}
                    filename={rxSigning.filename}
                    patient={{ name: patient?.full_name || "Paciente", whatsapp: "" }}
                    doctor={{ name: rxSigning.doctorName, crm: rxSigning.doctorCrm }}
                    appointmentId={appointmentId || undefined}
                    onCompleted={(url) => setRxSignedUrl(url)}
                  />
                )}

              </TabsContent>

              <TabsContent value="history">
                {patientId ? (
                  <>
                    <PatientEvolutionChart patientId={patientId} />
                    <PatientTimeline patientId={patientId} />
                  </>
                ) : null}
              </TabsContent>
            </Tabs>
          </div>

        </div>
      </div>
    </div>
  );
};

export default WorkspaceMedico;
