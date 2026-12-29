package br.com.plantayraiz.espelho

import java.util.TreeMap

/**
 * Passos e andares subidos em cada dia, contados neste celular.
 *
 * O sensor de passos do Android só informa o total desde que o aparelho ligou. O andar vem do barômetro, que nem todo
 * celular tem: subir uma escada baixa a pressão do ar depressa, com a pessoa andando. Elevador e mudança de tempo não contam.
 */
class Walk {
    class Day(var steps: Int = 0, var floors: Int = 0)

    val days = TreeMap<String, Day>()

    /** Só depois da primeira medida do barômetro há andares a informar. */
    var climbs = false
        private set

    private var total: Long? = null
    private var steppedAt = Long.MIN_VALUE / 2
    private var pressure: Float? = null
    private var bottom = 0f
    private var bottomAt = 0L

    /** [now] em milissegundos, no mesmo relógio de [pressed]. */
    fun stepped(newTotal: Long, now: Long, day: String) {
        val before = total
        total = newTotal
        // A primeira leitura só marca de onde começar.
        if (before == null || newTotal == before) return
        steppedAt = now
        // Depois de reiniciar, o celular volta a contar do zero.
        of(day).steps += (if (newTotal > before) newTotal - before else newTotal).toInt()
    }

    fun pressed(hPa: Float, now: Long, day: String) {
        climbs = true
        val smooth = pressure?.let { it + (hPa - it) * SMOOTHING } ?: hPa
        pressure = smooth
        val walking = now - steppedAt <= WALKING_MS
        // Parado, descendo ou subindo devagar demais para ser escada: a conta recomeça daqui.
        if (bottomAt == 0L || !walking || smooth > bottom || now - bottomAt > FLOOR_MS) {
            bottom = smooth
            bottomAt = now
        } else if (bottom - smooth >= FLOOR_HPA) {
            of(day).floors++
            bottom -= FLOOR_HPA
            bottomAt = now
        }
    }

    /** Dias que o servidor já não aceita. */
    fun forgetBefore(day: String) = days.headMap(day).clear()

    private fun of(day: String) = days.getOrPut(day, ::Day)

    private companion object {
        /** Uns três metros. */
        const val FLOOR_HPA = 0.35f
        const val FLOOR_MS = 90_000L
        /** O sensor de passos demora até uns dez segundos para avisar. */
        const val WALKING_MS = 20_000L
        const val SMOOTHING = 0.3f
    }
}
