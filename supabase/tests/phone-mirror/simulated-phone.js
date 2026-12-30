// Celular simulado para o teste no navegador: o mesmo protocolo do aplicativo Android, com um desenho no lugar da tela.
// Serve para testar a página e o servidor. Não substitui a homologação em aparelho físico.
// Com relay, usa os servidores que o banco indicou e só aceita o caminho pelo TURN (turn.test.mjs).
window.startPhone = async (api, code, relay = false) => {
  const call = (name, args) => fetch(`${api}/rest/v1/rpc/phone_mirror_${name}`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(args),
  }).then(response => response.json());
  const claimed = await call("claim", { p_code: code });
  if (claimed.error) return claimed;
  const key = { p_session: claimed.session, p_secret: claimed.secret };

  // Um quadrante de cada cor denuncia corte, espelhamento, giro errado ou deformação.
  const canvas = document.body.appendChild(document.createElement("canvas"));
  const paint = canvas.getContext("2d");
  const COLORS = ["#d02020", "#20a020", "#2040d0", "#e0c020"];
  const turn = (width, height) => { canvas.width = width; canvas.height = height; };
  turn(576, 1280);
  let frame = 0;
  setInterval(() => {
    if (phone.frozen) return;
    const [w, h] = [canvas.width / 2, canvas.height / 2];
    COLORS.forEach((color, i) => { paint.fillStyle = color; paint.fillRect((i % 2) * w, Math.floor(i / 2) * h, w, h); });
    paint.fillStyle = frame++ % 2 ? "#fff" : "#000";
    paint.fillRect(w - 8, h - 8, 16, 16);
    // Uma conversa que chegou.
    if (phone.message) paint.fillRect(0, h * 0.9, w * 2, h * 0.2);
  }, 66);

  const phone = window.phone = { verifyCode: claimed.verify_code, owner: claimed.owner, ended: null, state: "", turn, frozen: false, orders: [], answer: "done", asks: null, ticket: 0, finger: false, held: null, looks: 0, sight: "done", cover: [], message: false, alarm: false, night: false, apps: ["WhatsApp Business", "Instagram"] };
  const pc = new RTCPeerConnection(relay ? { iceServers: claimed.ice, iceTransportPolicy: "relay" } : { iceServers: [] });
  const channel = pc.createDataChannel("espelho");
  const stop = reason => { phone.ended ??= reason; clearInterval(polling); pc.close(); };
  const say = message => channel.send(JSON.stringify(message));
  /** Com uma lista em held, as respostas ficam guardadas nela até o teste soltar com phone.free(). */
  const reply = message => phone.held ? phone.held.push(message) : say(message);
  phone.free = () => { const kept = phone.held; phone.held = null; kept.forEach(say); };
  channel.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (message.t === "bye") stop(message.reason);
    if (message.t !== "cmd") return;
    // Conferir a tela para a Brisa, chamar a pessoa e o modo noite não mexem em nada: não contam como comando.
    if (message.do === "look") return void (phone.looks++, reply({ t: "ack", seq: message.seq, result: phone.sight, ...(phone.sight === "done" && { cover: phone.cover }) }));
    if (message.do === "alarm" || message.do === "night") {
      phone[message.do] = message.on;
      return void reply({ t: "ack", seq: message.seq, result: "done" });
    }
    phone.orders.push(message);
    // Com uma pergunta em asks, o toque caiu num botão que envia ou confirma: só vale com a resposta dela, dada na página,
    // ou, com finger, com o dedo no próprio celular. Cada resposta serve uma vez (QuestionTest).
    const ask = phone.asks && message.do === "tap" && (phone.finger || message.sure !== `bilhete-${phone.ticket}`);
    if (phone.asks && message.do === "tap") phone.ticket++;
    reply({ t: "ack", seq: message.seq, ...(ask ? { ...phone.asks, result: phone.finger ? "finger" : "ask", sure: `bilhete-${phone.ticket}` } : { result: message.do === "open" && !phone.apps.includes(message.app) ? "noapp" : phone.answer }) });
  };
  /** O que o aplicativo conta sobre o campo selecionado: o texto, "secret" em campo de senha, ou nada. */
  phone.field = field => say({ t: "field", on: Boolean(field), ...field });
  /** No modo noite, a pessoa tocou na tela com o dedo. */
  phone.touch = () => say({ t: "person" });
  /** A chave de comandos do aplicativo instalado por cabo. Desligada, só diz que ele os aceita. */
  phone.control = on => say(on
    ? { t: "control", on, session: claimed.session, epoch: "e", tick: 1, geometry: 1, width: canvas.width, height: canvas.height }
    : { t: "control", on });
  channel.onclose = () => stop("channel_closed");
  pc.onconnectionstatechange = () => { phone.state = pc.connectionState; };
  const [track] = canvas.captureStream(15).getVideoTracks();
  track.contentHint = "detail"; // como o aplicativo: com a rede fraca, menos quadros, e não letras borradas
  pc.addTransceiver(track, { direction: "sendonly" });

  let offer = -1;
  const early = [];
  pc.onicecandidate = ({ candidate }) => {
    if (!candidate?.candidate) return;
    const item = { candidate: candidate.candidate, sdpMid: candidate.sdpMid, sdpMLineIndex: candidate.sdpMLineIndex };
    if (offer < 0) early.push(item); else void call("device_send", { ...key, p_kind: "ice", p_payload: { candidates: [item] } });
  };
  let after = 0;
  // Como em muitos Androids, um nome ".local" no lugar do endereço do computador não serve para nada.
  const known = text => text.replace(/^a=candidate:.*\.local .*\r?\n/gm, "");
  const poll = async () => {
    const reply = await call("device_poll", { ...key, p_after: after });
    if (reply.status === "ended") return stop(reply.reason);
    for (const signal of reply.signals ?? []) {
      after = Math.max(after, signal.id);
      if (signal.kind === "answer" && signal.payload.offer === offer) await pc.setRemoteDescription({ type: "answer", sdp: known(signal.payload.sdp) });
      if (signal.kind === "ice") for (const item of signal.payload.candidates) if (!item.candidate.includes(".local ")) await pc.addIceCandidate(item).catch(() => {});
    }
  };
  const polling = setInterval(() => void poll(), 500);

  /** O toque em "transmitir", com o Android já tendo autorizado. */
  phone.transmit = async () => {
    await pc.setLocalDescription();
    offer = (await call("device_send", { ...key, p_kind: "offer", p_payload: { sdp: pc.localDescription.sdp } })).id;
    if (early.length) await call("device_send", { ...key, p_kind: "ice", p_payload: { candidates: early.splice(0) } });
  };
  phone.assist = granted => call("device_assist", { ...key, p_granted: granted });
  phone.brisa = granted => call("device_brisa", { ...key, p_granted: granted });
  phone.end = async reason => {
    if (channel.readyState === "open") say({ t: "bye", reason });
    // Que foi a tela que apagou, só a página fica sabendo.
    await call("device_end", { ...key, p_reason: reason === "screen_off" ? "capture_revoked" : reason });
    stop(reason);
  };
  return { verify_code: claimed.verify_code };
};
