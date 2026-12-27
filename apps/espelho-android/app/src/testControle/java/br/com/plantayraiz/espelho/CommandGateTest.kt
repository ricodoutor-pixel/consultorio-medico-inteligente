package br.com.plantayraiz.espelho

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class CommandGateTest {
    private var clock = 10_000L
    private var authorizations = 0
    private val said = ArrayList<JSONObject>()
    private val executed = ArrayList<Command>()

    /** Com [slow], o "Android" só termina o gesto quando o teste manda. */
    private var slow = false
    private var finish: Done? = null

    /** Botão que o "Android" só toca depois de confirmado pelo nome. */
    private var asks: String? = null

    private val gate = CommandGate("sessao", { clock }, { "autorizacao-${++authorizations}" }, { said += JSONObject(it.toString()) }) { command, done ->
        executed += command
        if (slow) finish = done
        else if (asks != null && (command as? Command.Tap)?.sure != asks) done(Ack.ASK, asks)
        else done(Ack.DONE)
    }.apply { turned(Size(576, 1280), 0) }

    /** Último aviso do celular. Antes do primeiro, nada: é como a página vê um aplicativo que não aceita comandos. */
    private val control get() = said.lastOrNull { it.getString("t") == "control" } ?: JSONObject()
    private val tick get() = said.lastOrNull { it.has("n") || it.has("tick") }?.run { optLong("n", optLong("tick")) } ?: 1L

    private fun second() {
        clock += 1_000
        gate.beat()
    }

    /** O que a página mandaria agora, com o último aviso que recebeu do celular. */
    private fun tap(seq: Int, change: JSONObject.() -> Unit = {}) = JSONObject()
        .put("t", "cmd").put("session", "sessao").put("epoch", control.optString("epoch")).put("seq", seq)
        .put("tick", tick).put("geometry", control.optLong("geometry", 1)).put("do", "tap").put("x", 0.5).put("y", 0.25)
        .apply(change)

    private fun acks(seq: Int) = said.filter { it.getString("t") == "ack" && it.getInt("seq") == seq }.map { it.getString("result") }

    private fun send(message: JSONObject): String {
        gate.receive(message)
        return acks(message.getInt("seq")).last()
    }

    @Test fun `comando valido executa uma vez e tem resposta`() {
        gate.open()
        assertEquals("done", send(tap(1)))
        assertEquals(listOf(Command.Tap(0.5, 0.25)), executed)
        assertEquals("done", send(tap(2) { put("do", "swipe").put("toX", 1).put("toY", 0).put("ms", 300) }))
        assertEquals("done", send(tap(3) { put("do", "type").put("text", "Olá, 1ª consulta") }))
        assertEquals("done", send(tap(4) { put("do", "go").put("to", "back") }))
        assertEquals("done", send(tap(5) { put("hold", true) }))
        assertEquals("done", send(tap(6) { put("do", "key").put("key", "erase") }))
        assertEquals("done", send(tap(7) { put("do", "key").put("key", "enter") }))
        assertEquals("done", send(tap(8) { put("again", true) }))
        assertEquals(
            listOf(
                Command.Swipe(0.5, 0.25, 1.0, 0.0, 300), Command.Type("Olá, 1ª consulta"), Command.Go(Command.Place.BACK),
                Command.Tap(0.5, 0.25, hold = true), Command.Press(Command.Key.ERASE), Command.Press(Command.Key.ENTER),
                Command.Tap(0.5, 0.25, again = true),
            ),
            executed.drop(1),
        )
    }

    @Test fun `botao de enviar volta com o nome, e so passa com o mesmo nome`() {
        asks = "Enviar"
        gate.open()
        assertEquals("ask", send(tap(1)))
        assertEquals("Enviar", said.last().getString("label"))
        assertEquals("ask", send(tap(2) { put("sure", "Excluir") }))
        assertEquals("done", send(tap(3) { put("sure", "Enviar") }))
        assertFalse("só a pergunta leva o nome", said.last().has("label"))
    }

    @Test fun `com a chave desligada nada executa`() {
        assertEquals("off", send(tap(1)))
        gate.open()
        val authorized = tap(1)
        gate.close()
        assertEquals("off", send(authorized))
        assertTrue(executed.isEmpty())
    }

    @Test fun `repetir um comando ja enviado e recusado`() {
        gate.open()
        val first = tap(5)
        assertEquals("done", send(first))
        assertEquals("replay", send(first))
        assertEquals("replay", send(tap(4)))
        assertEquals("replay", send(tap(5) { put("x", 0.9) }))
        assertEquals(1, executed.size)
    }

    @Test fun `numero gasto por comando recusado tambem nao se reaproveita`() {
        gate.open()
        assertEquals("invalid", send(tap(1) { put("x", 2) }))
        assertEquals("replay", send(tap(1)))
        assertTrue(executed.isEmpty())
    }

    @Test fun `comando de outra sessao ou da autorizacao anterior e recusado`() {
        gate.open()
        val before = tap(1)
        assertEquals("off", send(tap(1) { put("session", "outra") }))
        assertEquals("off", send(tap(1) { remove("epoch") }))
        gate.close()
        gate.open()
        assertEquals("ligar de novo não revive comando antigo", "off", send(before))
        assertTrue(executed.isEmpty())
        assertEquals("done", send(tap(1)))
    }

    @Test fun `comando atrasado e descartado, medido so pelo relogio do celular`() {
        gate.open()
        val late = tap(1)
        repeat(4) { second() }
        assertEquals("expired", send(late))
        assertEquals("tique que o celular nunca emitiu", "expired", send(tap(2) { put("tick", 999) }))
        assertTrue(executed.isEmpty())
        val inTime = tap(3)
        repeat(3) { second() }
        assertEquals("done", send(inTime))
    }

    @Test fun `formato fora do combinado e recusado`() {
        gate.open()
        val bad = listOf<JSONObject.() -> Unit>(
            { put("x", 1.2) }, { put("x", -0.1) }, { put("x", "0.5") }, { remove("y") }, { put("y", JSONObject.NULL) },
            { put("do", "shell").put("text", "rm -rf /") }, { remove("do") }, { put("do", 7) },
            { put("do", "swipe") }, { put("do", "swipe").put("toX", 1).put("toY", 1).put("ms", 60_000) },
            { put("do", "type") }, { put("do", "type").put("text", "") }, { put("do", "type").put("text", "a".repeat(201)) },
            { put("do", "type").put("text", "linha\nlinha") }, { put("do", "type").put("text", 1234) },
            { put("do", "go").put("to", "power") }, { put("do", "go").put("to", "BACK") }, { remove("tick") }, { put("geometry", "1") },
            { put("hold", false) }, { put("hold", 1) }, { put("sure", "") }, { put("sure", true) }, { put("sure", "a".repeat(61)) },
            { put("do", "key") }, { put("do", "key").put("key", "power") }, { put("do", "key").put("key", 13) },
        )
        bad.forEachIndexed { i, change -> assertEquals("caso $i", "invalid", send(tap(i + 1, change))) }
        gate.receive(tap(99) { remove("seq") })
        gate.receive(tap(99) { put("seq", "99") })
        assertTrue(executed.isEmpty())
    }

    @Test fun `girar a tela invalida o toque mirado antes, mas nao o botao voltar`() {
        gate.open()
        val aimedBefore = tap(1)
        val back = tap(2) { put("do", "go").put("to", "back") }
        gate.turned(Size(1280, 576), 1)
        assertEquals("turned", send(aimedBefore))
        assertEquals("done", send(back))
        assertEquals("done", send(tap(3)))
        // De um lado para o outro o tamanho é igual, e a posição, não.
        val lying = tap(4)
        gate.turned(Size(1280, 576), 3)
        assertEquals("turned", send(lying))
    }

    @Test fun `revogar cancela o que esta na fila`() {
        slow = true
        gate.open()
        (1..3).forEach { gate.receive(tap(it)) }
        assertEquals("um por vez", 1, executed.size)
        gate.close()
        (1..3).forEach { assertEquals(listOf("cancelled"), acks(it)) }
        assertFalse(control.getBoolean("on"))
        finish!!(Ack.DONE)
        assertEquals("terminar o que já estava em curso não puxa o próximo", 1, executed.size)
        assertEquals(listOf("cancelled"), acks(1))
    }

    @Test fun `fila cheia recusa e fila velha vence`() {
        slow = true
        gate.open()
        (1..5).forEach { gate.receive(tap(it)) }
        assertEquals("busy", send(tap(6)))
        repeat(2) { second() }
        clock += 1_500
        slow = false
        finish!!(Ack.DONE)
        assertEquals(listOf("done"), acks(1))
        (2..5).forEach { assertEquals(listOf("expired"), acks(it)) }
        assertEquals(1, executed.size)
    }

    @Test fun `gesto sem resposta do Android nao trava a fila`() {
        slow = true
        gate.open()
        gate.receive(tap(1))
        repeat(4) { second() }
        assertEquals(listOf("failed"), acks(1))
        slow = false
        assertEquals("done", send(tap(2)))
    }

    @Test fun `girar com comandos na fila descarta os mirados`() {
        slow = true
        gate.open()
        gate.receive(tap(1))
        gate.receive(tap(2))
        gate.turned(Size(1280, 576), 1)
        finish!!(Ack.DONE)
        assertEquals(listOf("turned"), acks(2))
        assertEquals(1, executed.size)
    }
}
