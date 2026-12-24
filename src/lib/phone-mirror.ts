import { supabase } from "@/integrations/supabase/client";
import { publicChannel } from "@/lib/realtime-channels";

/**
 * Phone → computer mirroring over WebRTC, paired by a one-use QR token.
 * Realtime is used only for the handshake; video goes peer to peer and is never stored,
 * recorded or sent to any agent. Nothing here can control the phone.
 */
export type MirrorSource = "screen" | "camera";
export type MirrorHostState = "preparing" | "waiting" | "connecting" | "live" | "ended" | "error";
export type MirrorPhoneState = "idle" | "connecting" | "live" | "ended" | "denied" | "no-host" | "error";

const TOKEN_RE = /^[a-f0-9]{32}$/;
const ICE_SERVERS: RTCIceServer[] = [{ urls: "stun:stun.l.google.com:19302" }];
const ANSWER_TIMEOUT_MS = 20_000;

export function createMirrorToken(): string {
  const bytes = new Uint8Array(new ArrayBuffer(16));
  crypto.getRandomValues(bytes);
  return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
}

export function isValidMirrorToken(value: unknown): value is string {
  return typeof value === "string" && TOKEN_RE.test(value);
}

/** Token travels in the hash so it never reaches servers or analytics. */
export function mirrorPhoneUrl(origin: string, token: string): string {
  return `${origin}/espelhamento/celular#s=${token}`;
}

export function mirrorTokenFromHash(hash: string): string | null {
  const value = new URLSearchParams(hash.replace(/^#/, "")).get("s");
  return isValidMirrorToken(value) ? value : null;
}

export function mirrorChannelName(token: string): string {
  return publicChannel(`mirror:${token}`);
}

/** One phone per QR: the first valid offer locks the session, every later one is ignored. */
export function shouldAcceptOffer(lockedPeer: string | null, peerId: unknown): peerId is string {
  return lockedPeer === null && isValidMirrorToken(peerId);
}

export function phoneScreenShareSupported(): boolean {
  return typeof navigator !== "undefined" && typeof navigator.mediaDevices?.getDisplayMedia === "function";
}

function waitForIce(pc: RTCPeerConnection, timeoutMs = 2500): Promise<void> {
  if (pc.iceGatheringState === "complete") return Promise.resolve();
  return new Promise(resolve => {
    const done = () => { clearTimeout(timer); pc.removeEventListener("icegatheringstatechange", check); resolve(); };
    const check = () => { if (pc.iceGatheringState === "complete") done(); };
    const timer = setTimeout(done, timeoutMs);
    pc.addEventListener("icegatheringstatechange", check);
  });
}

type Channel = ReturnType<typeof supabase.channel>;

function subscribed(channel: Channel): Promise<void> {
  return new Promise((resolve, reject) => {
    channel.subscribe(status => {
      if (status === "SUBSCRIBED") resolve();
      else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") reject(new Error(status));
    });
  });
}

/** Computer side: waits for one phone and shows what it sends. */
export class MirrorHost {
  private channel: Channel | null = null;
  private pc: RTCPeerConnection | null = null;
  private locked: string | null = null;
  private closed = false;

  constructor(
    private readonly token: string,
    private readonly onState: (state: MirrorHostState) => void,
    private readonly onStream: (stream: MediaStream | null) => void,
  ) {}

  start() {
    const channel = supabase.channel(mirrorChannelName(this.token), { config: { broadcast: { self: false } } });
    this.channel = channel;
    channel
      .on("broadcast", { event: "offer" }, ({ payload }) => { void this.handleOffer(payload); })
      .on("broadcast", { event: "bye" }, ({ payload }) => { if (this.locked && payload?.peer === this.locked) this.finish("ended"); });
    subscribed(channel).then(
      () => { if (!this.closed) this.onState("waiting"); },
      () => { if (!this.closed) this.finish("error"); },
    );
  }

  private async handleOffer(payload: any) {
    if (this.closed || !shouldAcceptOffer(this.locked, payload?.peer) || !payload?.sdp) return;
    this.locked = payload.peer;
    this.onState("connecting");
    try {
      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      this.pc = pc;
      pc.ontrack = event => {
        if (this.closed) return;
        this.onStream(event.streams[0] ?? new MediaStream([event.track]));
        this.onState("live");
      };
      pc.onconnectionstatechange = () => {
        if (["failed", "disconnected", "closed"].includes(pc.connectionState)) this.finish("ended");
      };
      await pc.setRemoteDescription(payload.sdp);
      await pc.setLocalDescription(await pc.createAnswer());
      await waitForIce(pc);
      if (this.closed) return;
      await this.channel?.send({ type: "broadcast", event: "answer", payload: { peer: this.locked, sdp: pc.localDescription } });
    } catch {
      this.finish("error");
    }
  }

  private finish(state: MirrorHostState) {
    if (this.closed) return;
    this.close();
    this.onState(state);
  }

  /** Ends the session; the token cannot be reused afterwards. */
  close() {
    if (this.closed) return;
    this.closed = true;
    if (this.locked) void this.channel?.send({ type: "broadcast", event: "bye", payload: { peer: this.locked } });
    this.pc?.close();
    this.pc = null;
    this.onStream(null);
    const channel = this.channel;
    this.channel = null;
    if (channel) setTimeout(() => { void supabase.removeChannel(channel); }, 300);
  }
}

/** Phone side: transmits only after an explicit tap, and stops on demand. */
export class MirrorPhone {
  private readonly peer = createMirrorToken();
  private channel: Channel | null = null;
  private pc: RTCPeerConnection | null = null;
  private stream: MediaStream | null = null;
  private active = false;

  constructor(private readonly token: string, private readonly onState: (state: MirrorPhoneState) => void) {}

  /** Must be called from a tap: the browser shows its own permission prompt. */
  async start(source: MirrorSource) {
    if (this.active) return;
    this.active = true;
    try {
      this.stream = source === "screen"
        ? await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false })
        : await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" }, audio: false });
    } catch {
      this.active = false;
      this.onState("denied");
      return;
    }
    if (!this.active) { this.stopTracks(); return; }
    this.onState("connecting");
    try {
      const channel = supabase.channel(mirrorChannelName(this.token), { config: { broadcast: { self: false } } });
      this.channel = channel;
      const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
      this.pc = pc;
      const answer = new Promise<RTCSessionDescriptionInit>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("no-host")), ANSWER_TIMEOUT_MS);
        channel.on("broadcast", { event: "answer" }, ({ payload }) => {
          if (payload?.peer === this.peer && payload?.sdp) { clearTimeout(timer); resolve(payload.sdp); }
        });
      });
      channel.on("broadcast", { event: "bye" }, ({ payload }) => { if (payload?.peer === this.peer) this.end("ended", false); });
      await subscribed(channel);
      this.stream.getTracks().forEach(track => {
        pc.addTrack(track, this.stream!);
        track.addEventListener("ended", () => this.end("ended"));
      });
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === "connected") this.onState("live");
        if (["failed", "closed"].includes(pc.connectionState)) this.end("ended");
      };
      await pc.setLocalDescription(await pc.createOffer());
      await waitForIce(pc);
      await channel.send({ type: "broadcast", event: "offer", payload: { peer: this.peer, sdp: pc.localDescription } });
      await pc.setRemoteDescription(await answer);
    } catch (error) {
      this.end((error as Error)?.message === "no-host" ? "no-host" : "error");
    }
  }

  stop() { this.end("ended"); }

  private stopTracks() {
    this.stream?.getTracks().forEach(track => track.stop());
    this.stream = null;
  }

  private end(state: MirrorPhoneState, notify = true) {
    if (!this.active) return;
    this.active = false;
    if (notify) void this.channel?.send({ type: "broadcast", event: "bye", payload: { peer: this.peer } });
    this.stopTracks();
    this.pc?.close();
    this.pc = null;
    const channel = this.channel;
    this.channel = null;
    if (channel) setTimeout(() => { void supabase.removeChannel(channel); }, 300);
    this.onState(state);
  }
}
