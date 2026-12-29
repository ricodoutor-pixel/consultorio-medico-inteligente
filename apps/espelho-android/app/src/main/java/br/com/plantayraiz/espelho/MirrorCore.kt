package br.com.plantayraiz.espelho

import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.util.EnumMap

enum class Phase { CLAIMING, CONFIRM, CONNECTING, LIVE, RECONNECTING, ENDED }

data class MirrorState(
    val phase: Phase,
    val pairing: Pairing? = null,
    val allowed: Set<Consent> = emptySet(),
    val endReason: String = "",
)

/** Fila única: tudo que fala com o servidor roda nela, em ordem e fora da tela. */
interface Loop {
    fun now(): Long
    fun post(delayMs: Long, task: () -> Unit)
}

/** Quem captura e transmite. Só é criado depois da autorização do Android. */
interface Peer {
    interface Events {
        fun onOffer(sdp: String)
        fun onCandidate(candidate: Candidate)
        fun onConnected()
        fun onInterrupted()
        fun onComputerLeft(reason: String)
        /** [screenOff]: foi porque a tela apagou ou foi bloqueada. */
        fun onCaptureRevoked(screenOff: Boolean)
        fun onFailure()
    }

    fun start(ice: List<IceServerInfo>, events: Events)
    fun acceptAnswer(sdp: String)
    fun addCandidates(candidates: List<Candidate>)
    fun restart()

    /** Para a captura na hora e avisa o computador direto, com o motivo. Vale de qualquer thread, repetido e antes de start(). */
    fun close(reason: String)
}

/**
 * Uma sessão de espelhamento, do QR Code ao fim. Não se reutiliza: terminou, só com outro QR.
 * Nunca fica ativa em silêncio: sem resposta do servidor ou sem conexão com o computador, encerra sozinha.
 */
class MirrorCore(
    private val server: MirrorServer,
    private val loop: Loop,
    private val background: (() -> Unit) -> Unit,
    private val onState: (MirrorState) -> Unit,
) : Peer.Events {
    private val lock = Any()
    private var over = false
    private var peer: Peer? = null

    @Volatile var state = MirrorState(Phase.CLAIMING)
        private set
    @Volatile private var lastContact = 0L
    @Volatile private var downSince: Long? = null
    @Volatile private var nextRestart = 0L
    @Volatile private var restarts = 0

    // Daqui até o fim do bloco, só a fila usa.
    private var cursor = 0L
    private var currentOffer = NO_OFFER
    private var tickId = 0
    /** Escolhas da pessoa que o servidor ainda não confirmou. */
    private val wanted = EnumMap<Consent, Boolean>(Consent::class.java)
    private val outbox = ArrayDeque<Pair<String, JSONObject>>()
    private val candidates = ArrayList<Candidate>()

    /** Consome o QR Code. Só chamar depois de um toque da pessoa. */
    fun claim(code: String) = later {
        val reply = try {
            server.claim(code)
        } catch (error: IOException) {
            // 404: a migração do espelhamento ainda não foi aplicada no servidor.
            return@later finish(if ((error as? HttpError)?.status == 404) "unavailable" else "offline", tellServer = false)
        }
        if (reply.has("error")) return@later finish(reply.getString("error"), tellServer = false)
        val pairing = Pairing.from(reply)
        lastContact = loop.now()
        // Cancelou enquanto o servidor respondia: o QR já foi consumido, então a sessão precisa ser encerrada lá.
        if (!update { copy(phase = Phase.CONFIRM, pairing = pairing) }) return@later tell(pairing, "permission_denied")
        scheduleTick(0)
    }

    /** Começa a transmitir. Só chamar depois da autorização do Android e com o serviço em primeiro plano ativo. */
    fun start(newPeer: Peer) {
        val pairing = synchronized(lock) {
            state.pairing?.takeIf { !over && peer == null }?.also { peer = newPeer }
        } ?: return newPeer.close("phone_stopped")
        downSince = loop.now()
        update { copy(phase = Phase.CONNECTING) }
        later { newPeer.start(pairing.ice, this) }
    }

    fun consent(to: Consent, granted: Boolean) = later {
        wanted[to] = granted
        scheduleTick(0)
    }

    /** Chamado uma vez por segundo. Não usa a rede: funciona mesmo com uma consulta travada. */
    fun watch() {
        val current = state
        if (current.pairing == null || current.phase == Phase.ENDED) return
        val now = loop.now()
        if (now - lastContact > SILENCE_LIMIT_MS) return finish("connection_lost")
        val down = downSince ?: return
        if (current.phase == Phase.CONNECTING && now - down > CONNECT_LIMIT_MS) return finish("no_route")
        if (current.phase != Phase.RECONNECTING) return
        if (now - down > RECONNECT_LIMIT_MS) return finish("connection_lost")
        if (now >= nextRestart) {
            nextRestart = now + if (++restarts < QUICK_RESTARTS) RESTART_EVERY_MS else SLOW_RESTART_MS
            later {
                // Sem internet, a oferta anterior ainda nem saiu: outra não ajudaria, e o servidor limita quantas aceita.
                if (outbox.any { it.first == "offer" }) return@later scheduleTick(0)
                // Resposta a uma oferta anterior não serve mais.
                currentOffer = NO_OFFER
                peer?.restart()
            }
        }
    }

    /** Encerra tudo, uma vez só: primeiro a captura, depois a tela do aplicativo e por fim o servidor. */
    fun finish(reason: String, tellServer: Boolean = true) {
        val stopping = synchronized(lock) {
            if (over) return
            over = true
            peer
        }
        // O computador e o servidor recebem o motivo sem os detalhes, que ficam na tela do celular.
        val told = when (reason) {
            "screen_off" -> "capture_revoked"
            "no_route", "computer_stopped", in FROM_COMPUTER -> "connection_lost"
            else -> reason
        }
        // Só o computador fica sabendo que foi a tela, para dizer à pessoa; o servidor não conhece este motivo.
        stopping?.close(if (reason == "screen_off") reason else told)
        val pairing = state.pairing
        val last = synchronized(lock) {
            MirrorState(Phase.ENDED, pairing, endReason = reason).also { state = it }
        }
        onState(last)
        if (tellServer && pairing != null) background { tell(pairing, told) }
    }

    override fun onOffer(sdp: String) = later {
        // O que ainda não saiu é da tentativa anterior, inclusive os caminhos de rede dela.
        outbox.clear()
        outbox.addLast("offer" to JSONObject().put("sdp", sdp))
        drain()
    }

    override fun onCandidate(candidate: Candidate) = later {
        candidates += candidate
        if (candidates.size == 1) later(CANDIDATE_BATCH_MS) {
            candidates.chunked(MAX_CANDIDATES).forEach { batch ->
                val list = JSONArray()
                batch.forEach {
                    list.put(JSONObject().put("candidate", it.sdp).put("sdpMid", it.mid).put("sdpMLineIndex", it.line))
                }
                outbox.addLast("ice" to JSONObject().put("candidates", list))
            }
            candidates.clear()
            drain()
        }
    }

    override fun onConnected() {
        downSince = null
        restarts = 0
        update { if (phase == Phase.CONNECTING || phase == Phase.RECONNECTING) copy(phase = Phase.LIVE) else this }
    }

    override fun onInterrupted() {
        if (state.phase != Phase.LIVE) return
        val now = loop.now()
        downSince = now
        nextRestart = now + FIRST_RESTART_MS
        update { copy(phase = Phase.RECONNECTING) }
        later { scheduleTick(0) }
    }

    override fun onComputerLeft(reason: String) = finish(if (reason in FROM_COMPUTER) reason else "computer_stopped")

    override fun onCaptureRevoked(screenOff: Boolean) = finish(if (screenOff) "screen_off" else "capture_revoked")

    override fun onFailure() = finish("phone_error")

    private fun isOver() = synchronized(lock) { over }

    /** Muda o estado, a menos que a sessão já tenha terminado. Devolve se mudou. */
    private fun update(change: MirrorState.() -> MirrorState): Boolean {
        val next = synchronized(lock) {
            if (over) return false
            state.change().also { state = it }
        }
        onState(next)
        return true
    }

    private fun later(delayMs: Long = 0, task: () -> Unit) = loop.post(delayMs) {
        if (!isOver()) try {
            task()
        } catch (_: Exception) {
            // Um erro inesperado não pode deixar a captura ligada sem ninguém cuidando dela.
            finish("phone_error")
        }
    }

    private fun scheduleTick(delayMs: Long) {
        val id = ++tickId
        later(delayMs) { if (id == tickId) tick() }
    }

    private fun tick() {
        val pairing = state.pairing ?: return
        try {
            for ((to, choice) in wanted.toMap()) {
                val granted = server.consent(pairing, to, choice).optBoolean(to.key)
                wanted -= to
                update { copy(allowed = if (granted) allowed + to else allowed - to) }
            }
            drain()
            if (isOver()) return
            receive(server.poll(pairing, cursor))
        } catch (_: IOException) {
            // Tenta de novo na próxima; watch() encerra se o silêncio passar do limite.
        }
        scheduleTick(if (state.phase == Phase.LIVE) LIVE_POLL_MS else PAIRING_POLL_MS)
    }

    private fun receive(reply: JSONObject) {
        if (reply.optString("status") == "ended") return finish(reply.optString("reason"), tellServer = false)
        if (reply.has("error")) return finish("connection_lost", tellServer = false)
        lastContact = loop.now()
        // O servidor é quem manda: se o recurso for desligado lá, a chave do aplicativo acompanha.
        val granted = Consent.entries.filter { if (it in wanted) it in state.allowed else reply.optBoolean(it.key) }.toSet()
        if (granted != state.allowed) update { copy(allowed = granted) }
        reply.getJSONArray("signals").objects().forEach { signal ->
            cursor = maxOf(cursor, signal.getLong("id"))
            val payload = signal.getJSONObject("payload")
            when (signal.getString("kind")) {
                "answer" -> if (payload.getLong("offer") == currentOffer) peer?.acceptAnswer(payload.getString("sdp"))
                "ice" -> peer?.addCandidates(payload.getJSONArray("candidates").objects().map {
                    Candidate(it.getString("candidate"), if (it.isNull("sdpMid")) null else it.getString("sdpMid"), it.optInt("sdpMLineIndex"))
                })
            }
        }
    }

    /** Envia na ordem. Sem rede, a mensagem fica na fila para a próxima consulta. */
    private fun drain() {
        val pairing = state.pairing ?: return
        while (true) {
            val (kind, payload) = outbox.firstOrNull() ?: return
            val reply = try { server.send(pairing, kind, payload) } catch (_: IOException) { return }
            outbox.removeFirst()
            when (reply.optString("error")) {
                "" -> if (kind == "offer") currentOffer = reply.getLong("id")
                "not_paired" -> return finish(reply.optString("reason"), tellServer = false)
                "not_found" -> return finish("connection_lost", tellServer = false)
                else -> return finish("phone_error")
            }
        }
    }

    private fun tell(pairing: Pairing, reason: String) {
        // Se nada disso chegar, o servidor encerra sozinho depois de um tempo sem notícia do celular.
        repeat(3) { try { server.end(pairing, reason); return } catch (_: IOException) { } }
    }

    companion object {
        const val PAIRING_POLL_MS = 1_000L
        const val LIVE_POLL_MS = 4_000L
        /** Quanto se espera a rede voltar. O servidor também tem o limite dele, e vale o menor. */
        const val SILENCE_LIMIT_MS = 120_000L
        const val CONNECT_LIMIT_MS = 40_000L
        const val RECONNECT_LIMIT_MS = 120_000L
        const val FIRST_RESTART_MS = 2_000L
        const val RESTART_EVERY_MS = 6_000L
        const val SLOW_RESTART_MS = 15_000L
        const val QUICK_RESTARTS = 4
        const val CANDIDATE_BATCH_MS = 200L
        const val MAX_CANDIDATES = 20
        private const val NO_OFFER = -1L

        /** Motivos que a página pode dar ao sair, além de "o computador encerrou". */
        private val FROM_COMPUTER = setOf("signed_out", "replaced", "time_limit", "computer_lost", "phone_lost", "connection_lost")
    }
}
