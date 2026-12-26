package br.com.plantayraiz.espelho

import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL

class IceServerInfo(val urls: List<String>, val username: String?, val credential: String?)

class Candidate(val sdp: String, val mid: String?, val line: Int)

/** O que o celular recebe ao consumir o QR Code. Fica só na memória do processo, nunca em disco ou log. */
class Pairing(
    val session: String,
    val secret: String,
    val verifyCode: String,
    val owner: String,
    val ice: List<IceServerInfo>,
    val assistAvailable: Boolean,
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
            assistAvailable = reply.optBoolean("assist_available"),
        )
    }
}

fun JSONArray.objects(): List<JSONObject> = (0 until length()).map(::getJSONObject)

class HttpError(val status: Int) : IOException("HTTP $status")

/** Funções do servidor que o celular pode chamar (supabase/migrations/20261224200000_phone_mirror.sql). */
interface MirrorServer {
    fun claim(code: String): JSONObject
    fun poll(pairing: Pairing, after: Long): JSONObject
    fun send(pairing: Pairing, kind: String, payload: JSONObject): JSONObject
    fun end(pairing: Pairing, reason: String): JSONObject
    fun assist(pairing: Pairing, granted: Boolean): JSONObject
}

class SupabaseMirrorServer(private val baseUrl: String, private val publicKey: String) : MirrorServer {
    override fun claim(code: String) = call("claim", JSONObject().put("p_code", code))

    override fun poll(pairing: Pairing, after: Long) = call("device_poll", pairing.key().put("p_after", after))

    override fun send(pairing: Pairing, kind: String, payload: JSONObject) =
        call("device_send", pairing.key().put("p_kind", kind).put("p_payload", payload))

    override fun end(pairing: Pairing, reason: String) = call("device_end", pairing.key().put("p_reason", reason))

    override fun assist(pairing: Pairing, granted: Boolean) =
        call("device_assist", pairing.key().put("p_granted", granted))

    private fun Pairing.key() = JSONObject().put("p_session", session).put("p_secret", secret)

    private fun call(function: String, body: JSONObject): JSONObject {
        val connection = URL("$baseUrl/rest/v1/rpc/phone_mirror_$function").openConnection() as HttpURLConnection
        connection.requestMethod = "POST"
        connection.connectTimeout = TIMEOUT_MS
        connection.readTimeout = TIMEOUT_MS
        connection.instanceFollowRedirects = false
        connection.useCaches = false
        connection.doOutput = true
        connection.setRequestProperty("Content-Type", "application/json")
        connection.setRequestProperty("apikey", publicKey)
        connection.setRequestProperty("Authorization", "Bearer $publicKey")
        connection.outputStream.use { it.write(body.toString().toByteArray()) }
        val status = connection.responseCode
        // Ler até o fim devolve a conexão para reuso: sem isso, cada consulta refaria o TLS.
        val text = (if (status == 200) connection.inputStream else connection.errorStream)?.use(::readAll).orEmpty()
        if (status != 200) throw HttpError(status)
        return JSONObject(text)
    }

    private fun readAll(stream: InputStream): String {
        val output = ByteArrayOutputStream()
        val buffer = ByteArray(8192)
        while (true) {
            val read = stream.read(buffer)
            if (read < 0) return output.toString("UTF-8")
            output.write(buffer, 0, read)
            if (output.size() > MAX_REPLY_BYTES) throw IOException("resposta grande demais")
        }
    }

    private companion object {
        const val TIMEOUT_MS = 8_000
        const val MAX_REPLY_BYTES = 4 * 1024 * 1024
    }
}
