package br.com.plantayraiz.espelho

import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException

/** Relógio e fila controlados pelo teste: nada depende do tempo real. */
class FakeLoop : Loop {
    private class Task(val at: Long, val order: Int, val run: () -> Unit)
    private val tasks = ArrayList<Task>()
    private var order = 0
    private var time = 1_000L

    override fun now() = time
    override fun post(delayMs: Long, task: () -> Unit) {
        tasks += Task(time + delayMs, order++, task)
    }

    fun advance(ms: Long) {
        val end = time + ms
        while (true) {
            val next = tasks.filter { it.at <= end }.minWithOrNull(compareBy(Task::at, Task::order)) ?: break
            tasks -= next
            time = maxOf(time, next.at)
            next.run()
        }
        time = end
    }
}

class FakeServer : MirrorServer {
    var online = true
    var claimStatus = 200
    var claimError: String? = null
    var consentAllowed = true
    /** O que o servidor acredita que a pessoa autorizou. */
    val granted = HashSet<Consent>()
    var endedBy: String? = null
    var polls = 0
    val sent = ArrayList<Pair<String, JSONObject>>()
    val ended = ArrayList<String>()
    private val signals = ArrayList<JSONObject>()
    private var nextId = 100L

    fun offerId(index: Int) = sent.filter { it.first == "offer" }[index].second.getLong("id")

    fun signal(kind: String, payload: JSONObject) {
        signals += JSONObject().put("id", nextId++).put("kind", kind).put("payload", payload)
    }

    fun answer(offer: Long, sdp: String = "v=0 resposta") = signal("answer", JSONObject().put("sdp", sdp).put("offer", offer))

    override fun claim(code: String) = reply {
        if (claimStatus != 200) throw HttpError(claimStatus)
        claimError?.let { JSONObject().put("error", it) } ?: JSONObject()
            .put("session", "sessao").put("secret", "chave").put("verify_code", "4821").put("owner", "dr***@exemplo.test")
            .put("assist_available", true).put("brisa_available", true)
            .put("ice", JSONArray().put(JSONObject().put("urls", JSONArray().put("stun:stun.exemplo.test:3478"))))
    }

    override fun poll(pairing: Pairing, after: Long) = reply {
        polls++
        endedBy?.let { JSONObject().put("status", "ended").put("reason", it) } ?: JSONObject()
            .put("status", "paired").apply { Consent.entries.forEach { put(it.key, it in granted) } }
            .put("signals", JSONArray(signals.filter { it.getLong("id") > after }))
    }

    override fun send(pairing: Pairing, kind: String, payload: JSONObject) = reply {
        val id = nextId++
        sent += kind to JSONObject(payload.toString()).put("id", id)
        JSONObject().put("id", id)
    }

    override fun end(pairing: Pairing, reason: String) = reply {
        ended += reason
        JSONObject().put("status", "ended")
    }

    override fun consent(pairing: Pairing, to: Consent, granted: Boolean) = reply {
        if (granted && !consentAllowed) return@reply JSONObject().put("error", "${to.key}_unavailable")
        if (granted) this.granted += to else this.granted -= to
        JSONObject().put(to.key, granted)
    }

    private fun reply(block: () -> JSONObject): JSONObject {
        if (!online) throw IOException("sem rede")
        return block()
    }
}

class FakePeer(private val failOnStart: Boolean = false) : Peer {
    var capturing = false
    var starts = 0
    var closes = 0
    var restarts = 0
    var goodbye = ""
    var ice = emptyList<IceServerInfo>()
    val answers = ArrayList<String>()
    val candidates = ArrayList<Candidate>()
    lateinit var events: Peer.Events

    override fun start(ice: List<IceServerInfo>, events: Peer.Events) {
        if (failOnStart) throw SecurityException("captura negada")
        starts++
        capturing = true
        this.ice = ice
        this.events = events
        events.onOffer("v=0 oferta $restarts")
    }

    override fun acceptAnswer(sdp: String) {
        answers += sdp
    }

    override fun addCandidates(candidates: List<Candidate>) {
        this.candidates += candidates
    }

    override fun restart() {
        restarts++
        events.onOffer("v=0 oferta $restarts")
    }

    override fun close(reason: String) {
        closes++
        goodbye = reason
        capturing = false
    }
}
