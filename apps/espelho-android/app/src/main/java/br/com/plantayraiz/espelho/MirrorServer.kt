package br.com.plantayraiz.espelho

import org.json.JSONArray
import org.json.JSONObject

class IceServerInfo(val urls: List<String>, val username: String?, val credential: String?)

class Candidate(val sdp: String, val mid: String?, val line: Int)

/**
 * O que a pessoa autoriza além da transmissão, uma coisa por vez: uma inteligência artificial ver imagens da tela. O servidor
 * confere a autorização de agora a cada imagem. [key] é o nome dela lá.
 */
enum class Consent(val key: String) { BRISA("brisa"), CLAUDE("assist") }

/** O que o celular recebe ao consumir o QR Code. Fica só na memória do processo, nunca em disco ou log. */
class Pairing(
    val session: String,
    val secret: String,
    val verifyCode: String,
    val owner: String,
    val ice: List<IceServerInfo>,
    /** O que esta conta pode usar. */
    val offered: Set<Consent>,
) {
    companion object {
        fun from(reply: JSONObject) = Pairing(
            session = reply.getString("session"),
            secret = reply.getString("secret"),
            verifyCode = reply.getString("verify_code"),
            owner = reply.getString("owner"),
            ice = reply.getJSONArray("ice").objects().map { server ->
                val urls = server.getJSONArray("urls")
                IceServerInfo(
                    urls = (0 until urls.length()).map(urls::getString),
                    username = server.optString("username").ifEmpty { null },
                    credential = server.optString("credential").ifEmpty { null },
                )
            },
            offered = Consent.entries.filter { reply.optBoolean("${it.key}_available") }.toSet(),
        )
    }
}

fun JSONArray.objects(): List<JSONObject> = (0 until length()).map(::getJSONObject)

/** Funções do servidor que o celular pode chamar (supabase/migrations: phone_mirror e brisa_no_celular). */
interface MirrorServer {
    fun claim(code: String): JSONObject
    fun poll(pairing: Pairing, after: Long): JSONObject
    fun send(pairing: Pairing, kind: String, payload: JSONObject): JSONObject
    fun end(pairing: Pairing, reason: String): JSONObject
    fun consent(pairing: Pairing, to: Consent, granted: Boolean): JSONObject
}

class SupabaseMirrorServer(private val supabase: Supabase) : MirrorServer {
    override fun claim(code: String) = call("claim", JSONObject().put("p_code", code))

    override fun poll(pairing: Pairing, after: Long) = call("device_poll", pairing.key().put("p_after", after))

    override fun send(pairing: Pairing, kind: String, payload: JSONObject) =
        call("device_send", pairing.key().put("p_kind", kind).put("p_payload", payload))

    override fun end(pairing: Pairing, reason: String) = call("device_end", pairing.key().put("p_reason", reason))

    override fun consent(pairing: Pairing, to: Consent, granted: Boolean) =
        call("device_${to.key}", pairing.key().put("p_granted", granted))

    private fun Pairing.key() = JSONObject().put("p_session", session).put("p_secret", secret)

    private fun call(function: String, body: JSONObject) = supabase.call("phone_mirror_$function", body)
}
