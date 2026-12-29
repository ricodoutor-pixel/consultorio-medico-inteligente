package br.com.plantayraiz.espelho

import org.json.JSONArray
import org.json.JSONObject

/** Funções do servidor para a localização (supabase/migrations: phone_locate). */
interface LocateServer {
    fun link(pairing: Pairing, name: String, key: String?): JSONObject
    fun report(key: String, report: JSONObject): JSONObject
}

class SupabaseLocateServer(private val supabase: Supabase) : LocateServer {
    override fun link(pairing: Pairing, name: String, key: String?) = supabase.call(
        "phone_locate_link",
        JSONObject().put("p_session", pairing.session).put("p_secret", pairing.secret).put("p_name", name).put("p_key", key ?: JSONObject.NULL),
    )

    override fun report(key: String, report: JSONObject) =
        supabase.call("phone_locate_report", JSONObject().put("p_key", key).put("p_report", report))
}

/** Uma posição: hora em milissegundos e raio de erro em metros. */
class Place(val at: Long, val lat: Double, val lon: Double, val accuracy: Float)

/** Como procurar a posição: de quanto em quanto tempo, e com o satélite ou do jeito que gasta menos bateria. */
data class Pace(val every: Long, val satellite: Boolean)

/**
 * A localização deste celular: se a pessoa ligou, para qual conta, e o que ainda não chegou lá. Sem internet, o trajeto espera.
 * Tudo cabe num texto guardado no aplicativo, para continuar de onde parou. Só a thread principal mexe aqui.
 */
class Tracker(saved: String?, private val save: (String) -> Unit) {
    /** Chave deste celular no servidor. Nula: nunca foi ligada, ou o dono tirou este celular da conta. */
    var key: String? = null
        private set

    /** A conta que vê, mascarada. */
    var owner = ""
        private set
    var on = false
        private set

    /** Hora da última notícia que chegou ao servidor. */
    var sentAt = 0L
        private set

    /** O dono está com o mapa aberto: a posição vai mais vezes. */
    var watched = false
        private set

    val walk = Walk()
    private val places = ArrayDeque<Place>()
    private var sending = emptyList<Place>()
    private var last: Place? = null

    init {
        // Um arquivo cortado no meio não pode impedir o aplicativo de abrir: a pessoa liga de novo.
        try {
            saved?.let { load(JSONObject(it)) }
        } catch (_: Exception) {
            key = null
            on = false
        }
    }

    /** [same]: é a mesma conta de antes. Outra não recebe o que ainda esperava por ela. */
    fun linked(newKey: String, account: String, same: Boolean) {
        if (!same) forgetWay()
        key = newKey
        owner = account
        turn(true)
    }

    fun turn(wanted: Boolean) {
        on = wanted && key != null
        watched = false
        store()
    }

    fun add(place: Place) {
        // A posição do Wi-Fi logo depois da do satélite só borraria o trajeto.
        val better = last
        if (better != null && place.at - better.at < BLUR_MS && place.accuracy > 3 * better.accuracy) return
        last = place
        places += place
        if (places.size > MAX_WAITING) places.removeFirst()
        store()
    }

    /**
     * Com o mapa aberto, o satélite, e a cada 10 segundos. Sem ninguém olhando, basta a rede; o satélite só entra quando ela
     * não diz onde o celular está, como num aparelho sem a localização do Google.
     * [fresh]: acabou de ser ligada, e a pessoa vai conferir no computador. O celular só saberia do mapa na notícia seguinte.
     * [failures]: quantas notícias seguidas não chegaram. Sem internet, insistir só gastaria a bateria.
     */
    fun pace(now: Long, fresh: Boolean, failures: Int): Pace {
        val quick = (watched || fresh) && failures < 3
        val found = last?.let { now - it.at in 0..LOST_MS } ?: false
        return Pace(if (quick) FAST_MS else CALM_MS, quick || !found)
    }

    /** O próximo envio: o que esperava há mais tempo vai primeiro. */
    fun report(now: Long, today: String, battery: Int?): JSONObject {
        walk.forgetBefore(dayBefore(today))
        store()
        sending = places.take(BATCH)
        return JSONObject()
            .put("now", now)
            .put("battery", battery)
            .put("points", JSONArray(sending.map {
                JSONObject().put("at", it.at).put("lat", it.lat).put("lon", it.lon).put("accuracy", it.accuracy.toDouble())
            }))
            .put("days", JSONObject().apply {
                walk.days.forEach { (day, count) -> put(day, JSONObject().put("steps", count.steps).put("floors", if (walk.climbs) count.floors else null)) }
            })
    }

    fun answered(reply: JSONObject, now: Long): Answer {
        when (reply.optString("error")) {
            // O dono tirou este celular da conta.
            "removed" -> {
                forgetWay()
                key = null
                turn(false)
                return Answer(ring = false, more = false)
            }
            "" -> {
                sentAt = now
                watched = reply.optBoolean("watched")
            }
            // O servidor recusou este pedaço, e recusaria de novo: o trajeto segue sem ele.
        }
        places.removeAll(sending)
        store()
        return Answer(reply.optBoolean("ring"), places.isNotEmpty())
    }

    /** Pedido do dono para o celular tocar, e se ainda há trajeto esperando. */
    class Answer(val ring: Boolean, val more: Boolean)

    private fun forgetWay() {
        last = null
        places.clear()
        walk.days.clear()
    }

    private fun load(saved: JSONObject) {
        key = saved.optString("key").ifEmpty { null }
        owner = saved.optString("owner")
        on = key != null && saved.optBoolean("on")
        sentAt = saved.optLong("sent")
        val waiting = saved.getJSONArray("places")
        for (i in 0 until waiting.length()) waiting.getJSONArray(i).run { places += Place(getLong(0), getDouble(1), getDouble(2), getDouble(3).toFloat()) }
        val days = saved.getJSONObject("days")
        for (day in days.keys()) days.getJSONArray(day).run { walk.days[day] = Walk.Day(getInt(0), getInt(1)) }
    }

    private fun store() = save(
        JSONObject().put("key", key).put("owner", owner).put("on", on).put("sent", sentAt)
            .put("places", JSONArray(places.map { JSONArray().put(it.at).put(it.lat).put(it.lon).put(it.accuracy.toDouble()) }))
            .put("days", JSONObject().apply { walk.days.forEach { (day, count) -> put(day, JSONArray().put(count.steps).put(count.floors)) } })
            .toString(),
    )

    private fun dayBefore(today: String) = java.time.LocalDate.parse(today).minusDays(1).toString()

    companion object {
        const val FAST_MS = 10_000L
        private const val CALM_MS = 3 * 60_000L
        private const val LOST_MS = 15 * 60_000L
        private const val BLUR_MS = 30_000L
        private const val BATCH = 300
        /** Uns quatro dias sem internet. */
        private const val MAX_WAITING = 2_000
    }
}
