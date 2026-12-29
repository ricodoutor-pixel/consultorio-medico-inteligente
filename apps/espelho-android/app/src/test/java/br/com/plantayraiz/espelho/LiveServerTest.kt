package br.com.plantayraiz.espelho

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Test
import java.net.HttpURLConnection
import java.net.URL

/**
 * O cliente Kotlin real contra as funções SQL reais, no servidor de teste local (supabase/tests/phone-mirror/local-server.mjs).
 * Só roda com MIRROR_TEST_URL definido; nunca aponta para a produção.
 */
class LiveServerTest {
    private val url = System.getenv("MIRROR_TEST_URL").orEmpty()

    @Test fun `contrato completo entre o aplicativo e o servidor`() {
        assumeTrue("defina MIRROR_TEST_URL", url.startsWith("http://127.0.0.1:"))
        val server = SupabaseMirrorServer(Supabase(url, "chave-publica-de-teste"))
        val computer = post("/teste/sessao")
        val code = computer.getString("code")

        val reply = server.claim(code)
        val pairing = Pairing.from(reply)
        assertEquals(computer.getString("verify_code"), pairing.verifyCode)
        assertTrue(pairing.owner, pairing.owner.contains("***@"))
        assertEquals("qr_invalid", server.claim(code).getString("error"))

        val offer = server.send(pairing, "offer", JSONObject().put("sdp", "v=0\r\n")).getLong("id")
        assertTrue(offer > 0)
        assertEquals("invalid_signal", server.send(pairing, "command", JSONObject().put("tap", 1)).getString("error"))
        val poll = server.poll(pairing, 0)
        assertEquals("paired", poll.getString("status"))
        assertEquals(0, poll.getJSONArray("signals").length())

        assertEquals("ended", server.end(pairing, "capture_revoked").getString("status"))
        assertEquals("capture_revoked", server.poll(pairing, 0).getString("reason"))
        assertEquals("not_paired", server.send(pairing, "offer", JSONObject().put("sdp", "v=0\r\n")).getString("error"))
    }

    private fun post(path: String): JSONObject {
        val connection = URL(url + path).openConnection() as HttpURLConnection
        connection.requestMethod = "POST"
        return JSONObject(connection.inputStream.use { it.readBytes().decodeToString() })
    }
}
