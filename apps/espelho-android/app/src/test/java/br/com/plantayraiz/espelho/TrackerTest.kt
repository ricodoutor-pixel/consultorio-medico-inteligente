package br.com.plantayraiz.espelho

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class TrackerTest {
    private var saved: String? = null
    private var tracker = Tracker(null) { saved = it }
    private val today = "2026-12-29"
    private var clock = 1_000_000L

    private fun reopen() {
        tracker = Tracker(saved) { saved = it }
    }
    private fun move(lat: Double, accuracy: Float = 10f, after: Long = 60_000) {
        clock += after
        tracker.add(Place(clock, lat, -46.6, accuracy))
    }
    private fun report() = tracker.report(clock, today, 80)
    private fun reply(text: String = """{"watched": false, "ring": false}""") = tracker.answered(JSONObject(text), clock)
    private fun JSONObject.lats() = getJSONArray("points").objects().map { it.getDouble("lat") }
    private fun on() = tracker.linked("chave", "me***@exemplo.test", same = false)

    @Test fun `nasce desligada, e sem chave não liga`() {
        assertFalse(tracker.on)
        tracker.turn(true)
        assertFalse(tracker.on)
    }

    @Test fun `continua ligada depois de o aplicativo parar, com o trajeto que faltava mandar`() {
        on()
        move(1.0)
        tracker.walk.stepped(10, 0, today)
        tracker.walk.stepped(35, 0, today)
        report()
        reopen()
        assertTrue(tracker.on)
        assertEquals("chave", tracker.key)
        assertEquals("me***@exemplo.test", tracker.owner)
        val sent = report()
        assertEquals(listOf(1.0), sent.lats())
        assertEquals(25, sent.getJSONObject("days").getJSONObject(today).getInt("steps"))
        assertFalse("sem barômetro, não inventa andares", sent.getJSONObject("days").getJSONObject(today).has("floors"))
    }

    @Test fun `sem internet guarda e, com internet, manda tudo uma vez, do mais antigo ao mais novo`() {
        on()
        repeat(700) { move(it.toDouble() / 100) }
        assertEquals(300, report().lats().size)
        // Sem resposta: o próximo envio repete os mesmos e nada se perde.
        val first = report().lats()
        assertEquals(0.0, first.first(), 0.0)
        move(50.0)
        assertTrue(reply().more)
        assertEquals(3.0, report().lats().first(), 0.0)
        assertTrue(reply().more)
        assertEquals(listOf(6.99, 50.0), report().lats().takeLast(2))
        assertFalse(reply().more)
        assertTrue(report().lats().isEmpty())
        assertEquals(clock, tracker.sentAt)
    }

    @Test fun `dias sem internet não enchem o celular`() {
        on()
        repeat(2_500) { move(it.toDouble() / 100) }
        assertEquals(5.0, report().lats().first(), 0.0)
    }

    @Test fun `posição borrada logo depois de uma boa não entra`() {
        on()
        move(1.0, accuracy = 8f)
        move(2.0, accuracy = 900f, after = 5_000)
        move(3.0, accuracy = 900f, after = 60_000)
        assertEquals(listOf(1.0, 3.0), report().lats())
    }

    @Test fun `dono olhando o mapa e pedido para tocar`() {
        on()
        report()
        val answer = reply("""{"watched": true, "ring": true}""")
        assertTrue(answer.ring && tracker.watched)
        report()
        assertFalse(reply().ring)
        assertFalse(tracker.watched)
    }

    @Test fun `a cada 10 segundos só ao ligar e com o mapa aberto, e satélite quando a rede não diz onde o celular está`() {
        on()
        fun pace(fresh: Boolean = false, failures: Int = 0) = tracker.pace(clock, fresh, failures).run { every / 1_000 to satellite }
        assertEquals("ao ligar", 10L to true, pace(fresh = true))
        assertEquals(180L to true, pace(fresh = true, failures = 3))
        assertEquals("ainda sem posição", 180L to true, pace())
        move(1.0)
        assertEquals(180L to false, pace())
        reply("""{"watched": true}""")
        assertEquals(10L to true, pace())
        assertEquals("sem internet, não insiste", 180L to false, pace(failures = 3))
        reply()
        clock += 16 * 60_000
        assertEquals("a rede se calou", 180L to true, pace())
        move(1.0)
        assertEquals(180L to false, pace())
    }

    @Test fun `o dono tirou este celular da conta - desliga e esquece tudo`() {
        on()
        move(1.0)
        report()
        reply("""{"error": "removed"}""")
        assertFalse(tracker.on)
        assertNull(tracker.key)
        reopen()
        assertNull(tracker.key)
        assertTrue(report().lats().isEmpty())
    }

    @Test fun `pedaço recusado pelo servidor não trava os seguintes`() {
        on()
        move(1.0)
        report()
        reply("""{"error": "invalid"}""")
        assertTrue(tracker.on)
        move(2.0)
        assertEquals(listOf(2.0), report().lats())
    }

    @Test fun `ligar para outra conta não leva o trajeto da anterior`() {
        on()
        move(1.0)
        tracker.linked("outra", "me***@exemplo.test", same = false)
        assertTrue(report().lats().isEmpty())
        move(2.0)
        tracker.linked("mais uma", "me***@exemplo.test", same = true)
        assertEquals(listOf(2.0), report().lats())
    }

    @Test fun `desligar guarda a chave, para religar sem escanear`() {
        on()
        tracker.turn(false)
        reopen()
        assertFalse(tracker.on)
        tracker.turn(true)
        assertTrue(tracker.on)
    }

    @Test fun `arquivo estragado não impede o aplicativo de abrir`() {
        for (bad in listOf("", "{", """{"key":"x","on":true}""")) {
            saved = bad
            reopen()
            assertFalse(tracker.on)
            assertNull(tracker.key)
        }
    }

    @Test fun `só os passos de ontem e de hoje seguem no aplicativo`() {
        on()
        for ((i, day) in listOf("2026-12-26", "2026-12-28", today).withIndex()) {
            tracker.walk.stepped(100L * i, 0, day)
            tracker.walk.stepped(100L * i + 5, 0, day)
        }
        assertEquals(setOf("2026-12-28", today), report().getJSONObject("days").keys().asSequence().toSet())
    }
}
