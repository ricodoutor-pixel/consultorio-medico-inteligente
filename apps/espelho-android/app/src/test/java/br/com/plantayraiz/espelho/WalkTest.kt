package br.com.plantayraiz.espelho

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.sin

class WalkTest {
    private val walk = Walk()
    private var now = 1_000_000L
    private var steps = 5_000L
    private val today = "2026-12-29"
    private fun count() = walk.days[today] ?: Walk.Day()

    /** Um segundo por medida, como o sensor. [rise] em metros por segundo; ruído como o de um barômetro de celular. */
    private fun climb(seconds: Int, rise: Double, walking: Boolean, start: Double = 0.0): Double {
        var height = start
        repeat(seconds) { i ->
            now += 1_000
            height += rise
            if (walking && i % 2 == 0) walk.stepped(++steps, now, today)
            walk.pressed((1013.0 - height * 0.12 + 0.03 * sin(i * 1.7)).toFloat(), now, today)
        }
        return height
    }

    @Test fun `os passos de antes de ligar não contam, e reiniciar o celular não apaga os do dia`() {
        walk.stepped(8_000, now, today)
        assertTrue(walk.days.isEmpty())
        walk.stepped(8_150, now, today)
        walk.stepped(8_150, now, today)
        assertEquals(150, count().steps)
        walk.stepped(20, now, today)
        assertEquals(170, count().steps)
    }

    @Test fun `cada dia tem a sua conta`() {
        walk.stepped(100, now, today)
        walk.stepped(110, now, today)
        walk.stepped(115, now, "2026-12-30")
        assertEquals(listOf(10, 5), walk.days.values.map { it.steps })
        walk.forgetBefore("2026-12-30")
        assertEquals(setOf("2026-12-30"), walk.days.keys)
    }

    @Test fun `subir quatro andares de escada conta quatro`() {
        walk.stepped(steps, now, today)
        val low = climb(30, 0.0, walking = true)
        val high = climb(48, 0.25, walking = true, start = low)
        climb(30, 0.0, walking = true, start = high)
        assertEquals(4, count().floors)
    }

    @Test fun `descer, andar no plano e pegar o elevador não contam`() {
        walk.stepped(steps, now, today)
        val high = climb(60, 0.0, walking = true, start = 30.0)
        val low = climb(60, -0.25, walking = true, start = high)
        climb(120, 0.0, walking = true, start = low)
        now += 60_000
        climb(20, 1.5, walking = false, start = low)
        assertEquals(0, count().floors)
    }

    @Test fun `ladeira suave e mudança de tempo não são escada`() {
        walk.stepped(steps, now, today)
        climb(900, 0.02, walking = true)
        now += 60_000
        climb(3_600, 0.004, walking = false)
        assertEquals(0, count().floors)
    }

    @Test fun `sem barômetro não há andares a informar`() {
        assertFalse(walk.climbs)
        walk.pressed(1000f, now, today)
        assertTrue(walk.climbs)
    }
}
