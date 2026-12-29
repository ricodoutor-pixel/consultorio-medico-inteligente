package br.com.plantayraiz.espelho

import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.io.IOException
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URL

class HttpError(val status: Int) : IOException("HTTP $status")

/** Chama as funções do banco pela porta pública do Supabase, com a chave pública. Quem autoriza é a chave de cada recurso. */
class Supabase(private val baseUrl: String, private val publicKey: String) {
    fun call(function: String, body: JSONObject): JSONObject {
        val connection = URL("$baseUrl/rest/v1/rpc/$function").openConnection() as HttpURLConnection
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

    companion object {
        private const val TIMEOUT_MS = 8_000
        private const val MAX_REPLY_BYTES = 4 * 1024 * 1024

        val official by lazy { Supabase(BuildConfig.SUPABASE_URL, BuildConfig.SUPABASE_KEY) }
    }
}
