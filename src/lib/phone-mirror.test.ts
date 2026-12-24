import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/integrations/supabase/client", () => ({ supabase: {} }));

import {
  MIRROR_APP_ID, MirrorHost, mirrorAppIntent, mirrorCodeFromHash, mirrorCodeOnPhone, mirrorPhoneUrl, type MirrorDeps, type MirrorState,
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

  async function live() {
    await host.start();
    server.status = "paired";
    server.signal("offer", { sdp: "v=0 oferta" });
    await seconds(1);
    peers[0].change("connected");
    expect(now().phase).toBe("live");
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
    const channel: FakeChannel = { readyState: "open", send: vi.fn(), onmessage: null };
    peers[0].ondatachannel({ channel });
    host.close();
    expect(now()).toMatchObject({ phase: "ended", stream: null, endReason: "computer_stopped" });
    expect(peers[0].track.stop).toHaveBeenCalled();
    expect(channel.send).toHaveBeenCalledWith('{"t":"bye"}');
    await seconds(1);
    expect(peers[0].closed).toBe(true);
    expect(server.ended).toEqual(["computer_stopped"]);
    const calls = server.calls.length;
    await seconds(30);
    expect(server.calls.length).toBe(calls);
  });

  it("encerrar no celular chega pelo canal direto, e mensagem estranha é ignorada", async () => {
    await live();
    const channel: FakeChannel = { readyState: "open", send: vi.fn(), onmessage: null };
    peers[0].ondatachannel({ channel });
    for (const data of ["{", "null", '{"t":"tap"}', new ArrayBuffer(8), `{"t":"bye","x":"${"a".repeat(5000)}"}`]) channel.onmessage!({ data });
    expect(now().phase).toBe("live");
    channel.onmessage!({ data: '{"t":"bye"}' });
    expect(now()).toMatchObject({ phase: "ended", stream: null, endReason: "phone_stopped" });
    await seconds(1);
    expect(server.ended).toEqual(["phone_stopped"]);
  });

  it("todo encerramento decidido no servidor apaga a imagem em até 4 segundos", async () => {
    await live();
    server.status = "ended";
    server.reason = "signed_out";
    await seconds(4);
    expect(now()).toMatchObject({ phase: "ended", stream: null, endReason: "signed_out" });
    expect(server.ended).toEqual([]);
  });

  it("servidor sem resposta por 25 segundos encerra, mesmo com uma consulta travada", async () => {
    await live();
    deps.rpc = () => new Promise(() => {});
    await seconds(20);
    expect(now().phase).toBe("live");
    await seconds(10);
    expect(now()).toMatchObject({ phase: "ended", stream: null, endReason: "connection_lost" });
  });

  it("celular que some e não volta encerra em 25 segundos", async () => {
    await live();
    peers[0].change("disconnected");
    peers[0].change("failed");
    await seconds(24);
    expect(now().phase).toBe("reconnecting");
    await seconds(3);
    expect(now().endReason).toBe("connection_lost");
    expect(server.ended).toEqual(["connection_lost"]);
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
