package br.com.plantayraiz.espelho

import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

data class Size(val width: Int, val height: Int)

/** Lado maior do vídeo: texto legível na janela do computador sem exigir demais do 4G nem do codificador. */
const val MAX_VIDEO_SIDE = 1280

/**
 * Tamanho do vídeo para a tela atual, sempre na orientação dela. Os dois lados são múltiplos de 16, exigência dos
 * codificadores de vídeo; a sobra de poucos pixels vira uma borda fina, nunca uma imagem esticada.
 */
fun videoSize(display: Size): Size {
    val scale = min(1.0, MAX_VIDEO_SIDE.toDouble() / max(display.width, display.height))
    fun side(pixels: Int) = max(16, (pixels * scale / 16).roundToInt() * 16)
    return Size(side(display.width), side(display.height))
}
