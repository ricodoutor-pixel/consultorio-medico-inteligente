package br.com.plantayraiz.espelho

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class MirrorCoreTest {
    private val loop = FakeLoop()
    private val server = FakeServer()
    private val peer = FakePeer()
    private val pendingBackground = ArrayList<() -> Unit>()
    private var runBackground = true
    private val states = ArrayList<MirrorState>()
    private val core = MirrorCore(server, loop, { if (runBackground) it() else pendingBackground += it }) { states += it }

    /** Tempo passando no aplicativo real: a fila anda e a vigilância roda uma vez por segundo. */
    private fun seconds(count: Int) = repeat(count) {
        loop.advance(1_000)
        core.watch()
    }

    private fun paired() {
        core.claim("codigo")
        seconds(1)
        assertEquals(Phase.CONFIRM, core.state.phase)
    }

    private fun live() {
        paired()
        core.start(peer)
        seconds(1)
        server.answer(server.offerId(0))
        seconds(2)
        peer.events.onConnected()
        assertEquals(Phase.LIVE, core.state.phase)
    }

    private fun assertEnded(reason: String) {
        assertEquals(Phase.ENDED, core.state.phase)
        assertEquals(reason, core.state.endReason)
        assertFalse("a captura precisa estar parada", peer.capturing)
    }

    @Test fun `ler o QR mostra conta e numero, mas nao captura nem envia nada`() {
        paired()
        assertEquals("4821", core.state.pairing?.verifyCode)
        assertEquals("dr***@exemplo.test", core.state.pairing?.owner)
        seconds(20)
        assertEquals(0, peer.starts)
        assertTrue(server.sent.isEmpty())
        assertTrue("continua dando notícia ao servidor", server.polls >= 20)
    }

    @Test fun `QR usado ou vencido e recusado`() {
        server.claimError = "qr_invalid"
        core.claim("codigo")
        seconds(1)
        assertEnded("qr_invalid")
        assertTrue(server.ended.isEmpty())
    }

    @Test fun `servidor sem a migracao e celular sem internet tem mensagens proprias`() {
        server.claimStatus = 404
        core.claim("codigo")
        seconds(1)
        assertEnded("unavailable")
        val offline = MirrorCore(FakeServer().apply { online = false }, loop, { it() }) { }
        offline.claim("codigo")
        loop.advance(1)
        assertEquals("offline", offline.state.endReason)
    }

    @Test fun `cancelar enquanto o QR e consumido encerra a sessao no servidor`() {
        val cancelling = object : MirrorServer by server {
            lateinit var target: MirrorCore
            override fun claim(code: String) = server.claim(code).also { target.finish("permission_denied") }
        }
        val other = MirrorCore(cancelling, loop, { it() }) { }
        cancelling.target = other
        other.claim("codigo")
        loop.advance(5_000)
        assertEquals(Phase.ENDED, other.state.phase)
        assertEquals(listOf("permission_denied"), server.ended)
        assertEquals(0, server.polls)
    }

    @Test fun `oferta, resposta e transmissao ao vivo`() {
        live()
        assertEquals(listOf("v=0 resposta"), peer.answers)
        assertEquals("stun:stun.exemplo.test:3478", peer.ice.single().urls.single())
        val before = server.polls
        seconds(40)
        assertTrue("ao vivo consulta a cada 4 s: ${server.polls - before}", server.polls - before in 9..12)
        assertEquals(Phase.LIVE, core.state.phase)
    }

    @Test fun `resposta a uma oferta antiga e ignorada`() {
        live()
        peer.events.onInterrupted()
        seconds(4)
        assertEquals(1, peer.restarts)
        server.answer(server.offerId(0), "v=0 antiga")
        seconds(1)
        assertEquals(1, peer.answers.size)
        server.answer(server.offerId(1), "v=0 nova")
        seconds(1)
        assertEquals("v=0 nova", peer.answers.last())
    }

    @Test fun `caminhos de rede seguem em lotes de ate 20 e na ordem`() {
        paired()
        core.start(peer)
        repeat(45) { core.onCandidate(Candidate("candidate:$it", "0", 0)) }
        seconds(1)
        assertEquals("offer", server.sent.first().first)
        val batches = server.sent.filter { it.first == "ice" }.map { it.second.getJSONArray("candidates") }
        assertEquals(listOf(20, 20, 5), batches.map(JSONArray::length))
        assertEquals("candidate:44", batches.last().getJSONObject(4).getString("candidate"))
        server.signal("ice", JSONObject().put("candidates", JSONArray().put(JSONObject().put("candidate", "candidate:pc").put("sdpMid", JSONObject.NULL).put("sdpMLineIndex", 1))))
        seconds(1)
        assertEquals("candidate:pc", peer.candidates.single().sdp)
        assertEquals(null, peer.candidates.single().mid)
        assertEquals(1, peer.candidates.single().line)
    }

    @Test fun `sem rede no momento da oferta, ela e enviada quando a rede volta`() {
        paired()
        server.online = false
        core.start(peer)
        seconds(5)
        assertTrue(server.sent.isEmpty())
        server.online = true
        seconds(2)
        assertEquals(listOf("offer"), server.sent.map { it.first })
    }

    @Test fun `encerrar no celular para a captura na hora, mesmo com o servidor travado`() {
        live()
        runBackground = false
        server.online = false
        core.finish("phone_stopped")
        assertEnded("phone_stopped")
        assertEquals("o aviso ao servidor vai depois, fora do caminho", 1, pendingBackground.size)
        server.online = true
        pendingBackground.single()()
        assertEquals(listOf("phone_stopped"), server.ended)
        core.finish("phone_error")
        assertEquals("o primeiro motivo prevalece", "phone_stopped", core.state.endReason)
        assertEquals(1, peer.closes)
    }

    @Test fun `encerrar no computador para a captura pelo canal direto, com o motivo dele`() {
        mapOf(
            "computer_stopped" to "computer_stopped", "signed_out" to "signed_out", "time_limit" to "time_limit",
            "" to "computer_stopped", "texto estranho" to "computer_stopped",
        ).forEach { (said, shown) ->
            val test = MirrorCoreTest()
            test.live()
            test.peer.events.onComputerLeft(said)
            test.assertEnded(shown)
            assertEquals(listOf("connection_lost"), test.server.ended)
        }
    }

    @Test fun `todo encerramento decidido no servidor para a captura em ate 4 segundos`() {
        listOf("computer_stopped", "signed_out", "replaced", "time_limit", "computer_lost").forEach { reason ->
            val test = MirrorCoreTest()
            test.live()
            test.server.endedBy = reason
            test.seconds(4)
            test.assertEnded(reason)
            assertTrue("$reason: o servidor já sabe", test.server.ended.isEmpty())
        }
    }

    @Test fun `depois do fim, nada mais e enviado nem consultado`() {
        live()
        core.finish("phone_stopped")
        val polls = server.polls
        val sent = server.sent.size
        core.onOffer("v=0 tarde demais")
        core.onCandidate(Candidate("candidate:tarde", "0", 0))
        core.consent(Consent.BRISA, true)
        core.onConnected()
        seconds(30)
        assertEquals(polls, server.polls)
        assertEquals(sent, server.sent.size)
        assertEquals(none, server.granted)
        assertEnded("phone_stopped")
    }

    @Test fun `servidor sem resposta por 2 minutos encerra a captura`() {
        live()
        server.online = false
        seconds(115)
        assertTrue(peer.capturing)
        seconds(8)
        assertEnded("connection_lost")
    }

    @Test fun `queda da conexao direta tenta voltar e desiste em 2 minutos, sem encher o servidor`() {
        live()
        peer.events.onInterrupted()
        assertEquals(Phase.RECONNECTING, core.state.phase)
        seconds(24)
        assertTrue("tentativas no começo: ${peer.restarts}", peer.restarts in 3..5)
        seconds(94)
        assertTrue("tentativas: ${peer.restarts}", peer.restarts in 8..11)
        assertTrue(peer.capturing)
        seconds(4)
        assertEnded("connection_lost")
        assertEquals(listOf("connection_lost"), server.ended)
    }

    @Test fun `Wi-Fi que cai por mais de um minuto volta sozinho, com uma oferta so e sem os caminhos de antes`() {
        live()
        val sent = server.sent.size
        server.online = false
        peer.events.onInterrupted()
        seconds(3)
        // A tentativa feita sem internet fica na fila, com os caminhos da rede que caiu.
        core.onOffer("v=0 sem internet")
        core.onCandidate(Candidate("candidate:rede-antiga", "0", 0))
        val tries = peer.restarts
        seconds(80)
        assertEquals("sem a primeira ter saído, não há outra", tries, peer.restarts)
        assertEquals(Phase.RECONNECTING, core.state.phase)
        core.onOffer("v=0 de novo na rede")
        server.online = true
        seconds(2)
        assertEquals(listOf("v=0 de novo na rede"), server.sent.drop(sent).map { it.second.optString("sdp") })
        peer.events.onConnected()
        seconds(60)
        assertEquals(Phase.LIVE, core.state.phase)
        assertTrue(peer.capturing)
    }

    @Test fun `troca de rede que volta a tempo continua ao vivo`() {
        live()
        peer.events.onInterrupted()
        seconds(10)
        peer.events.onConnected()
        assertEquals(Phase.LIVE, core.state.phase)
        val restarts = peer.restarts
        seconds(60)
        assertEquals(Phase.LIVE, core.state.phase)
        assertEquals(restarts, peer.restarts)
    }

    @Test fun `computador inalcancavel desiste em 40 segundos`() {
        paired()
        core.start(peer)
        seconds(39)
        assertEquals(Phase.CONNECTING, core.state.phase)
        seconds(3)
        assertEnded("no_route")
    }

    @Test fun `captura revogada pelo Android encerra tudo`() {
        live()
        peer.events.onCaptureRevoked(screenOff = false)
        assertEnded("capture_revoked")
        assertEquals("capture_revoked", peer.goodbye)
        assertEquals(listOf("capture_revoked"), server.ended)
    }

    @Test fun `tela apagada ou bloqueada chega ao computador como tal, por qualquer dos dois avisos do Android`() {
        listOf<(MirrorCoreTest) -> Unit>({ it.core.finish("screen_off") }, { it.peer.events.onCaptureRevoked(screenOff = true) }).forEach { happen ->
            val test = MirrorCoreTest()
            test.live()
            happen(test)
            test.assertEnded("screen_off")
            assertEquals("screen_off", test.peer.goodbye)
            assertEquals("o servidor só conhece o motivo geral", listOf("capture_revoked"), test.server.ended)
        }
    }

    @Test fun `recusar a autorizacao encerra sem capturar e nao aceita captura depois`() {
        paired()
        core.finish("permission_denied")
        core.start(peer)
        seconds(2)
        assertEnded("permission_denied")
        assertEquals(0, peer.starts)
        assertEquals(1, peer.closes)
        assertEquals(listOf("permission_denied"), server.ended)
    }

    @Test fun `erro ao iniciar a captura nao deixa sessao aberta`() {
        paired()
        val broken = FakePeer(failOnStart = true)
        core.start(broken)
        seconds(1)
        assertEnded("phone_error")
        assertEquals(1, broken.closes)
        assertEquals(listOf("phone_error"), server.ended)
    }

    @Test fun `uma segunda captura na mesma sessao e recusada`() {
        live()
        val second = FakePeer()
        core.start(second)
        seconds(1)
        assertEquals(0, second.starts)
        assertEquals(1, second.closes)
        assertTrue(peer.capturing)
    }

    private val none = emptySet<Consent>()

    /** O que o celular mostra ligado e o que o servidor acredita. */
    private fun assertAllowed(vararg to: Consent) {
        assertEquals(to.toSet(), core.state.allowed)
        assertEquals(to.toSet(), server.granted)
    }

    @Test fun `Brisa e Claude comecam desligados, e cada um so liga por escolha no celular`() {
        live()
        assertEquals("o que o servidor oferece", setOf(Consent.BRISA, Consent.CLAUDE), core.state.pairing?.offered)
        assertAllowed()
        core.consent(Consent.BRISA, true)
        seconds(1)
        assertAllowed(Consent.BRISA)
        core.consent(Consent.CLAUDE, true)
        seconds(1)
        assertAllowed(Consent.BRISA, Consent.CLAUDE)
        core.consent(Consent.BRISA, false)
        seconds(1)
        assertAllowed(Consent.CLAUDE)
    }

    @Test fun `a Brisa aceita junto com a transmissao chega ao servidor quando ela comeca`() {
        paired()
        core.start(peer)
        core.consent(Consent.BRISA, true)
        seconds(2)
        assertAllowed(Consent.BRISA)
    }

    @Test fun `retirar uma autorizacao sem rede e repetido ate chegar ao servidor`() = Consent.entries.forEach { to ->
        val test = MirrorCoreTest()
        test.live()
        test.core.consent(to, true)
        test.seconds(1)
        test.server.online = false
        test.core.consent(to, false)
        test.seconds(3)
        assertEquals("ainda não chegou", setOf(to), test.server.granted)
        test.server.online = true
        test.seconds(4)
        test.assertAllowed()
    }

    @Test fun `recurso desligado no servidor nao fica marcado no celular`() = Consent.entries.forEach { to ->
        val test = MirrorCoreTest()
        test.live()
        test.server.consentAllowed = false
        test.core.consent(to, true)
        test.seconds(1)
        test.assertAllowed()
        test.server.consentAllowed = true
        test.core.consent(to, true)
        test.seconds(1)
        test.assertAllowed(to)
        test.server.granted.clear()
        test.seconds(5)
        assertEquals("acompanha o servidor", none, test.core.state.allowed)
    }
}
