import { ControlLine, type Order, type OrderResult, type PhoneField, type PictureSize } from "@/lib/mirror-control";
import { rpc, rpcFailure } from "@/lib/rpc";

/**
 * Computador: mostra o QR Code, espera o aplicativo Android e exibe a tela que ele transmite.
 * Quem decide permissão, prazo e uso único é o servidor (supabase/migrations/20261224200000_phone_mirror.sql).
 * O vídeo vem direto do celular por WebRTC, sem gravação; por aqui passa só a negociação da conexão.
 */
export type MirrorPhase = "preparing" | "waiting" | "connecting" | "live" | "reconnecting" | "ended";

export interface AssistAccess {
  url: string;
  session: string;
}

/** Atraso da imagem, em milissegundos: a rede e a espera do vídeo neste computador. Não conta o que o celular leva para capturar. */
export interface Quality { delay: number; level: "boa" | "média" | "ruim" }

export interface MirrorState {
  phase: MirrorPhase;
  /** Código do QR. Só existe enquanto ainda pode ser lido. */
  code: string | null;
  /** Número igual nos dois aparelhos: confirma que é este computador. */
  verifyCode: string | null;
  stream: MediaStream | null;
  /** Chegam quadros novos. Conectado não basta para dizer que a tela está ao vivo. */
  pictured: boolean;
  /** Comandos pelo computador: nulo se o aplicativo do celular só mostra a tela, falso enquanto a pessoa não os liga nele. */
  control: boolean | null;
  /** O campo selecionado no celular; nulo se não há nenhum, e ausente se o celular não diz. */
  field?: PhoneField | null;
  /** Quando a pessoa tocou no próprio celular, durante o modo noite. */
  touched?: number;
  quality: Quality | null;
  /** O proprietário ligou a assistência do Claude no servidor. */
  assistAvailable: boolean;
  /** Preenchido só enquanto a pessoa autoriza o Claude no celular. */
  assist: AssistAccess | null;
  /** A Enfª Brisa está aberta para esta conta. */
  brisaAvailable: boolean;
  /** A sessão, só enquanto a pessoa autoriza a Brisa no celular. */
  brisa: string | null;
  endReason: string | null;
}

export const MIRROR_START: MirrorState = {
  phase: "preparing", code: null, verifyCode: null, stream: null, pictured: false, control: null, quality: null, assistAvailable: false, assist: null,
  brisaAvailable: false, brisa: null, endReason: null,
};

export const MIRROR_APP_ID = "br.com.plantayraiz.espelho";
const CODE_RE = /^[a-f0-9]{32}$/;

/** O código vai depois do #: não chega a servidores, registros de acesso nem ao Analytics. */
export function mirrorPhoneUrl(origin: string, code: string): string {
  return `${origin}/espelhamento/celular#s=${code}`;
}

export function mirrorCodeFromHash(hash: string): string | null {
  const value = new URLSearchParams(hash.replace(/^#/, "")).get("s");
  return value && CODE_RE.test(value) ? value : null;
}

/**
 * No celular: código lido pela câmera e a hora da leitura. O index.html já o tirou do endereço, antes de qualquer
 * medição carregar, e o guardou só nesta aba: voltar aqui depois de instalar o aplicativo não o perde.
 */
export function mirrorCodeOnPhone(hash: string): { code: string; readAt: number } | null {
  // Outro QR Code lido com esta página já aberta.
  const fresh = mirrorCodeFromHash(hash);
  if (fresh) return { code: fresh, readAt: Date.now() };
  try {
    const [readAt, stored = ""] = (sessionStorage.getItem("espelho:qr") ?? "").split("#");
    const code = mirrorCodeFromHash(stored);
    return code ? { code, readAt: Number(readAt) } : null;
  } catch {
    return null; // navegador que bloqueia o armazenamento: basta ler o QR Code de novo
  }
}

/**
 * Abre o aplicativo instalado com o código desta página. Sem o aplicativo, o Chrome volta para cá, nas instruções
 * de instalação e com o mesmo código: o Android não guarda sozinho o endereço da primeira leitura.
 */
export function mirrorAppIntent(origin: string, code: string): string {
  const fallback = encodeURIComponent(`${origin}/espelhamento/celular?instalar=1#s=${code}`);
  return `intent://parear?s=${code}#Intent;scheme=plantayraizespelho;package=${MIRROR_APP_ID};S.browser_fallback_url=${fallback};end`;
}

/** Abre o leitor de QR Code do aplicativo. Sem ele, ou com um antigo que não tem leitor, o Chrome mostra as instruções de instalação. */
export function mirrorScanIntent(origin: string): string {
  const fallback = encodeURIComponent(`${origin}/espelhamento/celular?instalar=1`);
  return `intent://escanear#Intent;scheme=plantayraizespelho;package=${MIRROR_APP_ID};S.browser_fallback_url=${fallback};end`;
}

type Signal =
  | { id: number; kind: "offer"; payload: { sdp: string } }
  | { id: number; kind: "ice"; payload: { candidates: RTCIceCandidateInit[] } };

// Respostas das funções SQL. Recusa esperada vem em `error`, sem os outros campos.
interface CreateReply { error?: string; session: string; code: string; verify_code: string }
interface SendReply { error?: string; reason: string }
interface PollReply {
  error?: string;
  status: "waiting" | "paired" | "ended";
  reason: string;
  signals: Signal[];
  assist_available: boolean;
  assist_url?: string;
  /** Ausentes no servidor que ainda não tem a Brisa. */
  brisa_available?: boolean;
  brisa?: boolean;
  ice?: RTCIceServer[];
}

export interface MirrorDeps {
  rpc: <T>(name: string, args?: Record<string, unknown>) => Promise<T>;
  createPeer: (config: RTCConfiguration) => RTCPeerConnection;
}

const REAL: MirrorDeps = { rpc, createPeer: config => new RTCPeerConnection(config) };

const PAIRING_POLL_MS = 1_000;
const LIVE_POLL_MS = 4_000;
/** Quanto se espera a rede voltar, sem outro QR Code. O servidor também tem o limite dele, e vale o menor. */
const SILENCE_LIMIT_MS = 120_000;
const RECONNECT_LIMIT_MS = 120_000;
/** Conectado, mas com a imagem parada, já não é a rede. */
const FROZEN_LIMIT_MS = 25_000;
/** Com a tela parada, o celular repete a imagem a cada segundo. */
const STILL_LIMIT_MS = 5_000;
const QUALITY_MS = 3_000;
const CANDIDATE_BATCH_MS = 200;
const MAX_CANDIDATES = 20;
const GOODBYE_MS = 300;

/** Contadores do vídeo que o navegador soma desde o começo (RTCInboundRtpStreamStats). */
const COUNTERS = ["packetsReceived", "packetsLost", "jitterBufferDelay", "jitterBufferEmittedCount", "totalDecodeTime", "framesDecoded"] as const;
type Sample = { at: number } & Record<(typeof COUNTERS)[number], number>;

/** Como a imagem chegou entre duas medidas. `roundTrip` é a ida e volta na rede, em segundos. */
function qualityBetween(before: Sample, now: Sample, roundTrip: number): Quality {
  const grew = (name: (typeof COUNTERS)[number]) => now[name] - before[name];
  const each = (total: number, count: number) => (count > 0 ? total / count : 0);
  const waited = each(grew("jitterBufferDelay"), grew("jitterBufferEmittedCount")) + each(grew("totalDecodeTime"), grew("framesDecoded"));
  const lost = each(grew("packetsLost"), grew("packetsLost") + grew("packetsReceived"));
  const delay = Math.round(1_000 * (roundTrip / 2 + waited));
  return { delay, level: delay <= 250 && lost <= 0.02 ? "boa" : delay <= 600 && lost <= 0.08 ? "média" : "ruim" };
}

/** Uma sessão, do QR Code ao fim. Não se reutiliza: terminou, só com outro QR Code. */
export class MirrorHost {
  private state = MIRROR_START;
  private session: string | null = null;
  private cursor = 0;
  private over = false;
  private pc: RTCPeerConnection | null = null;
  private channel: RTCDataChannel | null = null;
  private lastContact = 0;
  private downSince: number | null = null;
  private liveSince = 0;
  private frames = 0;
  private lastFrameAt = 0;
  private sample: Sample | null = null;
  private readonly control = new ControlLine(message => this.say(message), news => this.update(news));
  private candidates: RTCIceCandidateInit[] = [];
  private outbox: { kind: "answer" | "ice"; payload: unknown }[] = [];
  private flushing = false;
  private polling = false;
  private pollTimer?: ReturnType<typeof setTimeout>;
  private watchTimer?: ReturnType<typeof setInterval>;

  constructor(private readonly onState: (state: MirrorState) => void, private readonly deps: MirrorDeps = REAL) {}

  async start(): Promise<void> {
    let reply: CreateReply;
    try {
      reply = await this.deps.rpc<CreateReply>("phone_mirror_create");
    } catch (error) {
      return this.finish(rpcFailure(error), false);
    }
    if (reply.error) return this.finish(reply.error, false);
    // Fechou a página enquanto o servidor respondia: o QR que ninguém verá não pode ficar valendo.
    if (this.over) return void this.tell(reply.session, "computer_stopped");
    this.session = reply.session;
    this.lastContact = Date.now();
    this.update({ phase: "waiting", code: reply.code, verifyCode: reply.verify_code });
    this.watchTimer = setInterval(() => this.watch(), 1_000);
    void this.poll();
  }

  /** A internet deste computador voltou: não espera a vez da próxima consulta. */
  hurry(): void {
    if (this.session) void this.poll();
  }

  /** Pede uma ação ao celular e espera a resposta dele. */
  order(order: Order, picture?: PictureSize): Promise<OrderResult> {
    return this.state.phase === "live" && this.state.pictured ? this.control.order(order, picture) : Promise.resolve("blind");
  }

  /** Modo noite: a transmissão deixa de acabar em 60 minutos e vai até 10 horas. Devolve o motivo, se não deu. */
  async night(on: boolean): Promise<string> {
    try {
      const { error = "" } = await this.deps.rpc<{ error?: string }>("phone_mirror_host_night", { p_session: this.session, p_on: on });
      return error;
    } catch {
      return "offline";
    }
  }

  /** Encerra nos dois lados e no servidor. */
  close(reason: "computer_stopped" | "signed_out" = "computer_stopped"): void {
    this.finish(reason, true);
  }

  /** Uma consulta por vez: quem chama durante outra só espera a próxima, que já usa o intervalo certo. */
  private async poll(): Promise<void> {
    if (this.polling || this.over) return;
    this.polling = true;
    clearTimeout(this.pollTimer);
    let reply: PollReply | null = null;
    try {
      await this.flush();
      if (!this.over) reply = await this.deps.rpc<PollReply>("phone_mirror_host_poll", { p_session: this.session, p_after: this.cursor });
    } catch {
      // Sem rede: tenta de novo na próxima; watch() encerra se o silêncio passar do limite.
    }
    if (reply && !this.over) {
      if (reply.status === "ended") this.finish(reply.reason, false);
      else if (reply.error) this.finish("connection_lost", false);
      else await this.receive(reply).catch(() => this.finish("browser_error", true));
    }
    this.polling = false;
    if (this.over) return;
    this.pollTimer = setTimeout(() => void this.poll(), this.state.phase === "live" ? LIVE_POLL_MS : PAIRING_POLL_MS);
  }

  private async receive(reply: PollReply): Promise<void> {
    this.lastContact = Date.now();
    if (reply.assist_available !== this.state.assistAvailable || reply.assist_url !== this.state.assist?.url) {
      this.update({ assistAvailable: reply.assist_available, assist: reply.assist_url ? { url: reply.assist_url, session: this.session! } : null });
    }
    const [brisaAvailable, brisa] = [reply.brisa_available === true, reply.brisa === true ? this.session : null];
    if (brisaAvailable !== this.state.brisaAvailable || brisa !== this.state.brisa) this.update({ brisaAvailable, brisa });
    if (reply.status === "paired" && this.state.phase === "waiting") this.update({ phase: "connecting", code: null });
    for (const signal of reply.signals) {
      this.cursor = Math.max(this.cursor, signal.id);
      if (signal.kind === "offer") await this.answer(signal.id, signal.payload.sdp, reply.ice ?? []);
      if (signal.kind === "ice") {
        for (const candidate of signal.payload.candidates) await this.pc?.addIceCandidate(candidate).catch(() => {});
      }
      if (this.over) return;
    }
  }

  /** A primeira oferta abre a conexão; as seguintes a refazem quando o celular troca de rede. */
  private async answer(offer: number, sdp: string, iceServers: RTCIceServer[]): Promise<void> {
    const pc = this.pc ?? this.connect(iceServers);
    await pc.setRemoteDescription({ type: "offer", sdp });
    if (this.over) return;
    await pc.setLocalDescription(await pc.createAnswer());
    this.outbox = this.outbox.filter(message => message.kind !== "answer");
    this.outbox.push({ kind: "answer", payload: { sdp: pc.localDescription!.sdp, offer } });
    await this.flush().catch(() => {});
  }

  private connect(iceServers: RTCIceServer[]): RTCPeerConnection {
    const pc = this.deps.createPeer({ iceServers });
    this.pc = pc;
    pc.ontrack = ({ track, streams }) => this.update({ stream: streams[0] ?? new MediaStream([track]) });
    pc.ondatachannel = ({ channel }) => {
      this.channel = channel;
      channel.onmessage = ({ data }) => {
        if (this.over || typeof data !== "string" || data.length > 4096) return;
        let message: Record<string, unknown> | null;
        try { message = JSON.parse(data); } catch { return; }
        if (message?.t === "bye") this.finish(typeof message.reason === "string" ? message.reason : "phone_stopped", true);
        else if (message) this.control.hear(message);
      };
    };
    pc.onicecandidate = ({ candidate }) => {
      if (!candidate?.candidate || this.over) return;
      this.candidates.push({ candidate: candidate.candidate, sdpMid: candidate.sdpMid, sdpMLineIndex: candidate.sdpMLineIndex });
      if (this.candidates.length === 1) setTimeout(() => this.sendCandidates(), CANDIDATE_BATCH_MS);
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === "connected") {
        this.downSince = null;
        this.liveSince = Date.now();
        this.sample = null;
        this.update({ phase: "live" });
      } else if (["disconnected", "failed"].includes(pc.connectionState) && this.state.phase === "live") {
        this.downSince = Date.now();
        this.update({ phase: "reconnecting" });
        // A nova oferta do celular chega pelo servidor: volta a consultar a cada segundo.
        void this.poll();
      }
    };
    return pc;
  }

  private sendCandidates(): void {
    while (this.candidates.length) {
      this.outbox.push({ kind: "ice", payload: { candidates: this.candidates.splice(0, MAX_CANDIDATES) } });
    }
    this.flush().catch(() => {});
  }

  /** Envia na ordem. Sem rede, lança e a mensagem fica na fila para a próxima consulta. */
  private async flush(): Promise<void> {
    if (this.flushing) return;
    this.flushing = true;
    try {
      while (this.outbox.length && !this.over) {
        const message = this.outbox[0];
        const reply = await this.deps.rpc<SendReply>("phone_mirror_host_send", { p_session: this.session, p_kind: message.kind, p_payload: message.payload });
        this.outbox = this.outbox.filter(other => other !== message);
        if (reply.error && !this.over) return this.finish(reply.error === "not_paired" ? reply.reason : "browser_error", reply.error !== "not_paired");
      }
    } finally {
      this.flushing = false;
    }
  }

  /** Nada fica ativo em silêncio: sem servidor, sem o celular ou com a imagem parada, encerra sozinho. */
  private watch(): void {
    const now = Date.now();
    const frozen = this.frames > 0 && this.state.phase === "live" && now - Math.max(this.lastFrameAt, this.liveSince) > FROZEN_LIMIT_MS;
    if (frozen || now - this.lastContact > SILENCE_LIMIT_MS || (this.downSince !== null && now - this.downSince > RECONNECT_LIMIT_MS)) {
      return this.finish("connection_lost", true);
    }
    void this.measure();
  }

  private async measure(): Promise<void> {
    const report = await this.pc?.getStats().catch(() => null);
    if (!report) return;
    const entries: RTCStats[] = [];
    report.forEach(entry => entries.push(entry));
    const find = <T,>(type: RTCStatsType, wanted: (entry: T) => unknown = () => true) => entries.find(entry => entry.type === type && wanted(entry as T)) as T | undefined;
    const video = find<RTCInboundRtpStreamStats>("inbound-rtp");
    const now = Date.now();
    if (video && (video.framesDecoded ?? 0) > this.frames) {
      this.frames = video.framesDecoded!;
      this.lastFrameAt = now;
    }
    const pictured = now - this.lastFrameAt < STILL_LIMIT_MS;
    if (pictured !== this.state.pictured) this.update({ pictured });

    if (!video || (this.sample && now - this.sample.at < QUALITY_MS)) return;
    const counted = video as unknown as Record<string, number | undefined>;
    const sample = Object.fromEntries([["at", now], ...COUNTERS.map(name => [name, counted[name] ?? 0])]) as Sample;
    // Depois de trocar de rede sobram caminhos antigos: vale o que está em uso.
    const inUse = find<RTCTransportStats>("transport")?.selectedCandidatePairId;
    const route = find<RTCIceCandidatePairStats>("candidate-pair", pair => (inUse ? pair.id === inUse : pair.nominated && pair.state === "succeeded"));
    if (this.sample && route?.currentRoundTripTime !== undefined) this.update({ quality: qualityBetween(this.sample, sample, route.currentRoundTripTime) });
    this.sample = sample;
  }

  /** Fala direto com o celular, sem passar pelo servidor. */
  private say(message: object): boolean {
    if (this.channel?.readyState !== "open") return false;
    try {
      this.channel.send(JSON.stringify(message));
      return true;
    } catch {
      return false; // fechou neste instante: o celular fica sabendo pelo servidor
    }
  }

  private update(change: Partial<MirrorState>): void {
    if (this.over) return;
    this.state = { ...this.state, ...change };
    this.onState(this.state);
  }

  private finish(reason: string, tellServer: boolean): void {
    if (this.over) return;
    this.over = true;
    this.state.stream?.getTracks().forEach(track => track.stop());
    // A oferta chegou, mas a conexão nunca abriu: não foi uma queda, foi a rede entre os dois. A página diz o que fazer.
    const endReason = reason === "connection_lost" && this.pc && !this.liveSince ? "no_route" : reason;
    this.state = { ...this.state, phase: "ended", stream: null, pictured: false, control: null, field: undefined, quality: null, code: null, assist: null, brisa: null, endReason };
    this.onState(this.state);
    this.control.close();
    clearTimeout(this.pollTimer);
    clearInterval(this.watchTimer);
    this.say({ t: "bye", reason });
    const pc = this.pc;
    if (pc) setTimeout(() => pc.close(), GOODBYE_MS);
    // Que a tela apagou, só o celular conta e só a página mostra: o servidor guarda o motivo geral.
    if (tellServer && this.session) void this.tell(this.session, reason === "screen_off" ? "capture_revoked" : reason);
  }

  private async tell(session: string, reason: string): Promise<void> {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await this.deps.rpc("phone_mirror_host_end", { p_session: session, p_reason: reason });
        return;
      } catch {
        await new Promise(resolve => setTimeout(resolve, 1_000));
      }
    }
    // Se nada chegar, o servidor encerra sozinho depois de um tempo sem notícia deste computador.
  }
}
