import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import {
  MIRROR_APP_ID, MirrorHost, mirrorAppIntent, mirrorCodeFromHash, mirrorCodeOnPhone, mirrorPhoneUrl, mirrorScanIntent, type MirrorDeps, type MirrorState,
} from "@/lib/phone-mirror";

const CODE = "0123456789abcdef0123456789abcdef";

describe("endereços do pareamento", () => {
  it("leva o código só depois do #, fora de servidores e do Analytics", () => {
    const url = new URL(mirrorPhoneUrl("https://exemplo.test", CODE));
    expect(url.search).toBe("");
    expect(url.pathname).toBe("/espelhamento/celular");
    expect(mirrorCodeFromHash(url.hash)).toBe(CODE);
  });

  it("recusa endereço sem código ou com código malformado", () => {
    for (const hash of ["", "#s=abc", `#s=${CODE.slice(1)}Z`, `#s=${CODE}0`, `#x=${CODE}`]) expect(mirrorCodeFromHash(hash), hash).toBeNull();
  });

  it("abre só o nosso aplicativo e, sem ele, volta para as instruções com o mesmo código", () => {
    const intent = mirrorAppIntent("https://exemplo.test", CODE);
    expect(intent).toMatch(new RegExp(`^intent://parear\\?s=${CODE}#Intent;scheme=plantayraizespelho;package=${MIRROR_APP_ID};`));
    const fallback = new URL(decodeURIComponent(intent.match(/S\.browser_fallback_url=([^;]+);end$/)![1]));
    expect(fallback.searchParams.get("instalar")).toBe("1");
    expect(mirrorCodeFromHash(fallback.hash)).toBe(CODE);
  });

  it("abre o leitor do aplicativo e, sem ele, as instruções de instalação", () => {
    const [, app, fallback] = mirrorScanIntent("https://exemplo.test").match(/^intent:\/\/escanear#Intent;scheme=plantayraizespelho;package=([^;]+);S\.browser_fallback_url=([^;]+);end$/)!;
    expect(app).toBe(MIRROR_APP_ID);
    expect(decodeURIComponent(fallback)).toBe("https://exemplo.test/espelhamento/celular?instalar=1");
    const link = readFileSync("apps/espelho-android/app/src/main/java/br/com/plantayraiz/espelho/PairingLink.kt", "utf8");
    expect(link).toContain('const val SCAN = "plantayraizespelho://escanear"');
  });

  it("no celular, o código sai do endereço antes de qualquer medição e volta depois de instalar o aplicativo", () => {
    const html = readFileSync("index.html", "utf8");
    const script = html.match(/<script>\s*(\/\/ Espelhamento, página do celular[\s\S]*?)<\/script>/)!;
    expect(html.indexOf(script[0])).toBeLessThan(html.search(/gtag|fbq|googletagmanager/));

    const stored = new Map<string, string>();
    const storage = { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => void stored.set(key, value) };
    const open = (address: string) => {
      let shown = address;
      const history = { replaceState: (_state: unknown, _title: string, url: string) => { shown = url; } };
      new Function("location", "sessionStorage", "history", script[1])(new URL(address), storage, history);
      return shown;
    };
    vi.stubGlobal("sessionStorage", storage);
    vi.useFakeTimers({ now: 1_000 });
    expect(mirrorCodeOnPhone("")).toBeNull();
    expect(open(mirrorPhoneUrl("https://exemplo.test", CODE))).toBe("/espelhamento/celular");
    expect(mirrorCodeOnPhone("")).toEqual({ code: CODE, readAt: 1_000 });
    // Sem o aplicativo, o Chrome volta com o mesmo código: o prazo continua contando da primeira leitura.
    vi.setSystemTime(60_000);
    expect(open(`https://exemplo.test/espelhamento/celular?instalar=1#s=${CODE}`)).toBe("/espelhamento/celular?instalar=1");
    expect(mirrorCodeOnPhone("")).toEqual({ code: CODE, readAt: 1_000 });
    // Outra leitura, na mesma aba, vale no lugar da anterior.
    expect(mirrorCodeOnPhone(`#s=${CODE.replace("0", "f")}`)).toEqual({ code: CODE.replace("0", "f"), readAt: 60_000 });
    // As outras páginas não são tocadas.
    expect(open(`https://exemplo.test/outra#s=${CODE}`)).toBe(`https://exemplo.test/outra#s=${CODE}`);
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("usa o mesmo endereço e identificador que o aplicativo Android reconhece", () => {
    const manifest = readFileSync("apps/espelho-android/app/src/main/AndroidManifest.xml", "utf8");
    const gradle = readFileSync("apps/espelho-android/app/build.gradle.kts", "utf8");
    expect(gradle).toContain(`applicationId = "${MIRROR_APP_ID}"`);
    expect(manifest).toContain('android:host="plantayraiz.com.br" android:path="/espelhamento/celular"');
    expect(manifest).toContain('android:scheme="plantayraizespelho" android:host="parear"');
    expect(manifest).toContain('<data android:host="escanear" />');
  });
});

/** Servidor em memória com o mesmo contrato das funções SQL (testadas à parte em supabase/tests/phone-mirror). */
interface Message { kind: string; payload: { sdp?: string; offer?: number; candidates?: unknown[] } }

class FakeServer {
  createError: unknown = null;
  createReply: Record<string, unknown> = { session: "sessao", code: CODE, verify_code: "4821", pair_expires_in: 300 };
  status: "waiting" | "paired" | "ended" = "waiting";
  reason = "";
  assistUrl: string | undefined;
  assistAvailable = false;
  sent: Message[] = [];
  ended: unknown[] = [];
  calls: string[] = [];
  private signals: (Message & { id: number })[] = [];
  private nextId = 1;

  signal(kind: string, payload: Message["payload"]) {
    this.signals.push({ id: this.nextId, kind, payload });
    return this.nextId++;
  }

  rpc: MirrorDeps["rpc"] = async <T,>(name: string, args: Record<string, unknown> = {}) => this.reply(name, args) as T;

  private reply(name: string, args: Record<string, unknown>): unknown {
    this.calls.push(name);
    if (name === "phone_mirror_create" && this.createError) throw this.createError;
    if (name === "phone_mirror_create") return this.createReply;
    if (name === "phone_mirror_host_end") { this.ended.push(args.p_reason); return { status: "ended" }; }
    if (name === "phone_mirror_host_send") {
      if (this.status !== "paired") return { error: "not_paired", reason: this.reason };
      this.sent.push({ kind: args.p_kind, payload: args.p_payload } as Message);
      return { id: this.nextId++ };
    }
    if (name === "phone_mirror_host_poll") {
      if (this.status === "ended") return { status: "ended", reason: this.reason };
      const signals = this.signals.filter(s => s.id > Number(args.p_after));
      return {
        status: this.status, signals, assist_available: this.assistAvailable, assist_url: this.assistUrl, expires_in: 3000,
        ...(signals.some(s => s.kind === "offer") ? { ice: [{ urls: ["stun:stun.exemplo.test"] }] } : {}),
      };
    }
    throw new Error(`função inesperada: ${name}`);
  }

  polls() { return this.calls.filter(name => name === "phone_mirror_host_poll").length; }
}

interface FakeChannel { readyState: string; send: ReturnType<typeof vi.fn>; onmessage: ((event: { data: unknown }) => void) | null }

class FakePeer {
  connectionState = "new";
  localDescription: RTCSessionDescriptionInit | null = null;
  remote: RTCSessionDescriptionInit[] = [];
  candidates: RTCIceCandidateInit[] = [];
  closed = false;
  rejectOffer = false;
  /** Imagem parada: a contagem de quadros não anda. */
  frozen = false;
  /** A ida e volta na rede e a espera do vídeo, em segundos, e os pacotes perdidos em cada 100. */
  network = { roundTrip: 0.04, waited: 0.05, lost: 0 };
  private counted = { packetsReceived: 0, packetsLost: 0, jitterBufferDelay: 0, jitterBufferEmittedCount: 0, totalDecodeTime: 0, framesDecoded: 0 };
  // Preenchidos por MirrorHost, como no RTCPeerConnection de verdade.
  ontrack!: (event: { track: unknown; streams: unknown[] }) => void;
  ondatachannel!: (event: { channel: FakeChannel }) => void;
  onicecandidate!: (event: { candidate: RTCIceCandidateInit | null }) => void;
  onconnectionstatechange!: () => void;
  constructor(readonly config: RTCConfiguration) {}
  async setRemoteDescription(d: RTCSessionDescriptionInit) {
    if (this.rejectOffer) throw new Error("SDP inválido");
    this.remote.push(d);
    if (this.remote.length === 1) this.ontrack({ track: this.track, streams: [this.stream] });
  }
  async createAnswer() { return { type: "answer", sdp: `v=0 resposta ${this.remote.length}` }; }
  async setLocalDescription(d: RTCSessionDescriptionInit) { this.localDescription = d; }
  async addIceCandidate(c: RTCIceCandidateInit) { this.candidates.push(c); }
  async getStats() {
    const { counted, network } = this;
    if (!this.frozen) {
      counted.framesDecoded += 20;
      counted.totalDecodeTime += 20 * 0.01;
      counted.jitterBufferEmittedCount += 20;
      counted.jitterBufferDelay += 20 * network.waited;
      counted.packetsLost += network.lost;
      counted.packetsReceived += 100 - network.lost;
    }
    const pair = { type: "candidate-pair", nominated: true, state: "succeeded" };
    return new Map(Object.entries<object>({
      antigo: { ...pair, id: "antigo", currentRoundTripTime: 9 },
      par: { ...pair, id: "par", currentRoundTripTime: network.roundTrip },
      video: { type: "inbound-rtp", ...counted },
      transporte: { type: "transport", selectedCandidatePairId: "par" },
    }));
  }
  close() { this.closed = true; }
  track = { stop: vi.fn() };
  stream = { getTracks: () => [this.track] };
  change(state: string) { this.connectionState = state; this.onconnectionstatechange(); }
}

describe("sessão no computador", () => {
  let server: FakeServer;
  let peers: FakePeer[];
  let states: MirrorState[];
  let deps: MirrorDeps;
  let host: MirrorHost;
  const now = () => states[states.length - 1];
  const seconds = (n: number) => vi.advanceTimersByTimeAsync(n * 1000);

  beforeEach(() => {
    vi.useFakeTimers();
    server = new FakeServer();
    peers = [];
    states = [];
    deps = {
      rpc: server.rpc,
      createPeer: config => {
        const peer = new FakePeer(config);
        peers.push(peer);
        return peer as unknown as RTCPeerConnection;
      },
    };
    host = new MirrorHost(s => states.push(s), deps);
  });
  afterEach(() => { host.close(); vi.useRealTimers(); });

  async function live(frozen = false) {
    await host.start();
    server.status = "paired";
    server.signal("offer", { sdp: "v=0 oferta" });
    await seconds(1);
    peers[0].frozen = frozen;
    peers[0].change("connected");
    expect(now().phase).toBe("live");
  }

  function openChannel() {
    const channel: FakeChannel = { readyState: "open", send: vi.fn(), onmessage: null };
    peers[0].ondatachannel({ channel });
    return { channel, says: (message: object) => channel.onmessage!({ data: JSON.stringify(message) }) };
  }

  it("mostra o QR, some com ele quando um celular entra e só depois exibe a tela", async () => {
    await host.start();
    expect(now()).toMatchObject({ phase: "waiting", code: CODE, verifyCode: "4821", stream: null });
    server.status = "paired";
    await seconds(1);
    expect(now()).toMatchObject({ phase: "connecting", code: null, verifyCode: "4821", stream: null });
    const offer = server.signal("offer", { sdp: "v=0 oferta" });
    await seconds(1);
    expect(server.sent[0]).toEqual({ kind: "answer", payload: { sdp: "v=0 resposta 1", offer } });
    expect(peers[0].config.iceServers).toEqual([{ urls: ["stun:stun.exemplo.test"] }]);
    peers[0].change("connected");
    expect(now().phase).toBe("live");
    expect(now().stream).toBe(peers[0].stream);
  });

  it("recusas do servidor aparecem com motivo próprio e nada fica consultando", async () => {
    for (const reason of ["not_allowed", "sign_in_required", "too_many_sessions"]) {
      server.createReply = { error: reason };
      const seen: MirrorState[] = [];
      await new MirrorHost(s => seen.push(s), { rpc: server.rpc, createPeer: vi.fn() }).start();
      expect(seen).toHaveLength(1);
      expect(seen[0]).toMatchObject({ phase: "ended", endReason: reason, code: null });
    }
    server.createError = { code: "PGRST202", message: "function not found" };
    await host.start();
    expect(now().endReason).toBe("unavailable");
    await seconds(10);
    expect(server.polls()).toBe(0);
  });

  it("caminhos de rede vão em lotes de até 20 e chegam ao WebRTC", async () => {
    await live();
    for (let i = 0; i < 45; i++) peers[0].onicecandidate({ candidate: { candidate: `candidate:${i}`, sdpMid: "0", sdpMLineIndex: 0, usernameFragment: "x" } });
    peers[0].onicecandidate({ candidate: null });
    await seconds(1);
    const batches = server.sent.filter(m => m.kind === "ice").map(m => m.payload.candidates);
    expect(batches.map(b => b.length)).toEqual([20, 20, 5]);
    expect(batches[0][0]).toEqual({ candidate: "candidate:0", sdpMid: "0", sdpMLineIndex: 0 });
    server.signal("ice", { candidates: [{ candidate: "candidate:celular", sdpMid: "0", sdpMLineIndex: 0 }] });
    await seconds(4);
    expect(peers[0].candidates).toHaveLength(1);
  });

  it("conectado sem quadros não é ao vivo; imagem que para deixa de ser, e parada por 25 segundos encerra", async () => {
    await live(true);
    await seconds(60);
    expect(now()).toMatchObject({ phase: "live", pictured: false });
    peers[0].frozen = false;
    await seconds(1);
    expect(now()).toMatchObject({ phase: "live", pictured: true });
    peers[0].frozen = true;
    await seconds(4);
    expect(now().pictured).toBe(true);
    await seconds(2);
    expect(now()).toMatchObject({ phase: "live", pictured: false });
    await seconds(17);
    expect(now().phase).toBe("live");
    await seconds(5);
    expect(now()).toMatchObject({ phase: "ended", stream: null, pictured: false, endReason: "connection_lost" });
  });

  it("voltar de uma queda longa não encerra só porque a última imagem é velha", async () => {
    await live();
    await seconds(2);
    peers[0].change("disconnected");
    peers[0].frozen = true;
    await seconds(24);
    peers[0].change("connected");
    await seconds(2);
    expect(now()).toMatchObject({ phase: "live", pictured: false });
    peers[0].frozen = false;
    await seconds(1);
    expect(now().pictured).toBe(true);
  });

  it("comandos: só com a chave ligada no celular e imagem ao vivo; encerrar cancela o que faltava", async () => {
    await live();
    const { channel, says } = openChannel();
    const back = { do: "go", to: "back" } as const;
    expect(now().control, "aplicativo que só mostra a tela não diz nada").toBeNull();
    says({ t: "control", on: false });
    expect(now().control, "aceita comandos, com a chave ainda desligada").toBe(false);
    says({ t: "control", on: true, session: "sessao", epoch: "e", tick: 1, geometry: 1, width: 576, height: 1280 });
    expect(now().control).toBe(true);
    expect(await host.order(back)).toBe("blind");
    await seconds(1);
    const done = host.order(back);
    expect(JSON.parse(channel.send.mock.calls[0][0])).toEqual({ t: "cmd", session: "sessao", epoch: "e", geometry: 1, seq: 1, tick: 1, ...back });
    says({ t: "ack", seq: 1, result: "done" });
    expect(await done).toBe("done");

    peers[0].change("disconnected");
    expect(await host.order(back)).toBe("blind");
    peers[0].change("connected");
    const pending = host.order(back);
    host.close();
    expect(await pending).toBe("cancelled");
    expect(now()).toMatchObject({ phase: "ended", control: null });
    // Mensagem que ainda estava a caminho não religa nada.
    says({ t: "control", on: true, session: "sessao", epoch: "e2", tick: 9, geometry: 1, width: 576, height: 1280 });
    expect(now().control).toBeNull();
    expect(await host.order(back)).toBe("blind");
    expect(channel.send.mock.calls.map(([text]) => JSON.parse(text).t)).toEqual(["cmd", "cmd", "bye"]);
  });

  it("o campo selecionado no celular chega à página e some no fim", async () => {
    await live();
    const { says } = openChannel();
    says({ t: "control", on: true, session: "sessao", epoch: "e", tick: 1, geometry: 1, width: 576, height: 1280 });
    expect(now().field).toBeUndefined();
    says({ t: "field", on: true, hint: "Mensagem", lines: true, secret: false, text: "Olá", more: false });
    expect(now().field).toEqual({ hint: "Mensagem", lines: true, secret: false, text: "Olá", more: false });
    host.close();
    expect(now().field).toBeUndefined();
  });

  it("mede o atraso e a qualidade pelo caminho em uso, a cada 3 segundos", async () => {
    await live();
    expect(now().quality).toBeNull();
    await seconds(5);
    expect(now().quality).toEqual({ delay: 80, level: "boa" });
    peers[0].network = { roundTrip: 0.5, waited: 0.3, lost: 0 };
    await seconds(6);
    expect(now().quality).toEqual({ delay: 560, level: "média" });
    peers[0].network = { roundTrip: 0.04, waited: 0.05, lost: 10 };
    await seconds(6);
    expect(now().quality).toEqual({ delay: 80, level: "ruim" });
    host.close();
    expect(now().quality).toBeNull();
  });

  it("a internet deste computador voltou: consulta na hora, sem esperar a vez", async () => {
    await live();
    await seconds(4);
    const before = server.polls();
    host.hurry();
    await seconds(0);
    expect(server.polls()).toBe(before + 1);
    host.close();
    host.hurry();
    await seconds(5);
    expect(server.polls()).toBe(before + 1);
  });

  it("ao vivo consulta a cada 4 segundos", async () => {
    await live();
    await seconds(4);
    const before = server.polls();
    await seconds(40);
    expect(server.polls() - before).toBe(10);
  });

  it("troca de rede do celular: nova oferta na mesma conexão, sem abrir outra janela", async () => {
    await live();
    peers[0].change("disconnected");
    expect(now().phase).toBe("reconnecting");
    const offer = server.signal("offer", { sdp: "v=0 oferta 2" });
    await seconds(2);
    expect(peers).toHaveLength(1);
    expect(server.sent[server.sent.length - 1]).toEqual({ kind: "answer", payload: { sdp: "v=0 resposta 2", offer } });
    peers[0].change("connected");
    await seconds(60);
    expect(now().phase).toBe("live");
  });

  it("queda durante uma consulta não cria um segundo ciclo de consultas", async () => {
    await live();
    let release: () => void = () => {};
    deps.rpc = async (name, args) => {
      if (name === "phone_mirror_host_poll") await new Promise<void>(resolve => { release = resolve; });
      return server.rpc(name, args);
    };
    await seconds(4);
    peers[0].change("disconnected");
    deps.rpc = server.rpc;
    release();
    const before = server.polls();
    await seconds(10);
    expect(server.polls() - before).toBeLessThanOrEqual(11);
  });

  it("encerrar aqui some com a imagem na hora, avisa o celular direto e o servidor", async () => {
    await live();
    const { channel } = openChannel();
    host.close();
    expect(now()).toMatchObject({ phase: "ended", stream: null, endReason: "computer_stopped" });
    expect(peers[0].track.stop).toHaveBeenCalled();
    expect(channel.send).toHaveBeenCalledWith('{"t":"bye","reason":"computer_stopped"}');
    await seconds(1);
    expect(peers[0].closed).toBe(true);
    expect(server.ended).toEqual(["computer_stopped"]);
    const calls = server.calls.length;
    await seconds(30);
    expect(server.calls.length).toBe(calls);
  });

  it("encerrar no celular chega pelo canal direto, e mensagem estranha é ignorada", async () => {
    await live();
    const { channel } = openChannel();
    for (const data of ["{", "null", "7", '{"t":"tap"}', '{"t":"ack","seq":9}', new ArrayBuffer(8), `{"t":"bye","x":"${"a".repeat(5000)}"}`]) channel.onmessage!({ data });
    expect(now().phase).toBe("live");
    channel.onmessage!({ data: '{"t":"bye"}' });
    expect(now()).toMatchObject({ phase: "ended", stream: null, endReason: "phone_stopped" });
    await seconds(1);
    expect(server.ended).toEqual(["phone_stopped"]);
  });

  it("o celular diz por que encerrou, e a página mostra o mesmo motivo", async () => {
    await live();
    openChannel().says({ t: "bye", reason: "capture_revoked" });
    expect(now()).toMatchObject({ phase: "ended", stream: null, endReason: "capture_revoked" });
    await seconds(1);
    expect(server.ended).toEqual(["capture_revoked"]);
  });

  it("tela apagada no celular: a página diz que foi isso, e o servidor guarda o motivo geral", async () => {
    await live();
    openChannel().says({ t: "bye", reason: "screen_off" });
    expect(now()).toMatchObject({ phase: "ended", stream: null, endReason: "screen_off" });
    await seconds(1);
    expect(server.ended).toEqual(["capture_revoked"]);
  });

  it("todo encerramento decidido no servidor apaga a imagem em até 4 segundos, e o celular fica sabendo o motivo", async () => {
    await live();
    const { channel } = openChannel();
    server.status = "ended";
    server.reason = "signed_out";
    await seconds(4);
    expect(now()).toMatchObject({ phase: "ended", stream: null, endReason: "signed_out" });
    expect(channel.send).toHaveBeenCalledWith('{"t":"bye","reason":"signed_out"}');
    expect(server.ended).toEqual([]);
  });

  it("servidor sem resposta por 2 minutos encerra, mesmo com uma consulta travada", async () => {
    await live();
    deps.rpc = () => new Promise(() => {});
    await seconds(115);
    expect(now().phase).toBe("live");
    await seconds(10);
    expect(now()).toMatchObject({ phase: "ended", stream: null, endReason: "connection_lost" });
  });

  it("Wi-Fi que cai por mais de um minuto volta sozinho, na mesma sessão", async () => {
    await live();
    deps.rpc = () => Promise.reject(new Error("sem rede"));
    peers[0].change("disconnected");
    await seconds(80);
    expect(now()).toMatchObject({ phase: "reconnecting", endReason: null });
    deps.rpc = server.rpc;
    server.signal("offer", { sdp: "v=0 oferta 2" });
    await seconds(2);
    peers[0].change("connected");
    await seconds(60);
    expect(now()).toMatchObject({ phase: "live", pictured: true });
    expect(peers).toHaveLength(1);
  });

  it("celular que some e não volta encerra em 2 minutos", async () => {
    await live();
    peers[0].change("disconnected");
    peers[0].change("failed");
    await seconds(119);
    expect(now().phase).toBe("reconnecting");
    await seconds(3);
    expect(now().endReason).toBe("connection_lost");
    expect(server.ended).toEqual(["connection_lost"]);
  });

  it("autorizado no celular, mas em outra rede: o motivo mostrado é a rede, não uma queda", async () => {
    await host.start();
    server.status = "paired";
    server.signal("offer", { sdp: "v=0 oferta" });
    await seconds(2);
    expect(peers).toHaveLength(1);
    server.status = "ended";
    server.reason = "connection_lost";
    await seconds(2);
    expect(now()).toMatchObject({ phase: "ended", stream: null, endReason: "no_route" });
  });

  it("celular que some antes de autorizar não é problema de rede", async () => {
    await host.start();
    server.status = "paired";
    await seconds(2);
    server.status = "ended";
    server.reason = "connection_lost";
    await seconds(2);
    expect(peers).toHaveLength(0);
    expect(now().endReason).toBe("connection_lost");
  });

  it("rede instável no envio da resposta: ela vai na próxima consulta, uma vez só", async () => {
    await host.start();
    server.status = "paired";
    server.signal("offer", { sdp: "v=0 oferta" });
    let failures = 2;
    deps.rpc = async (name, args) => {
      if (name === "phone_mirror_host_send" && failures-- > 0) throw new TypeError("Failed to fetch");
      return server.rpc(name, args);
    };
    await seconds(4);
    expect(server.sent.map(m => m.kind)).toEqual(["answer"]);
  });

  it("vídeo que este navegador não aceita encerra com motivo, sem ficar pendurado", async () => {
    await host.start();
    server.status = "paired";
    deps.createPeer = config => Object.assign(new FakePeer(config), { rejectOffer: true }) as unknown as RTCPeerConnection;
    server.signal("offer", { sdp: "v=0 oferta" });
    await seconds(2);
    expect(now().endReason).toBe("browser_error");
    expect(server.ended).toEqual(["browser_error"]);
  });

  it("fechar a página enquanto o servidor responde encerra a sessão que ninguém viu", async () => {
    let answer: () => void = () => {};
    deps.rpc = async (name, args) => {
      if (name === "phone_mirror_create") await new Promise<void>(resolve => { answer = resolve; });
      return server.rpc(name, args);
    };
    const starting = host.start();
    host.close();
    answer();
    await starting;
    await seconds(1);
    expect(states.map(s => s.phase)).toEqual(["ended"]);
    expect(server.ended).toEqual(["computer_stopped"]);
    expect(server.polls()).toBe(0);
  });

  it("autorização do Claude vem do celular e some no fim", async () => {
    server.assistAvailable = true;
    await live();
    expect(now()).toMatchObject({ assistAvailable: true, assist: null });
    server.assistUrl = "https://ponte.exemplo.test";
    await seconds(4);
    const access = now().assist;
    expect(access).toEqual({ url: "https://ponte.exemplo.test", session: "sessao" });
    await seconds(8);
    expect(now().assist).toBe(access);
    server.assistUrl = undefined;
    await seconds(4);
    expect(now()).toMatchObject({ assistAvailable: true, assist: null });
    server.assistUrl = "https://ponte.exemplo.test";
    await seconds(4);
    host.close();
    expect(now().assist).toBeNull();
  });
});
