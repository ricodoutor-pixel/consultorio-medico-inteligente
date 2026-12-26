package br.com.plantayraiz.espelho

import com.google.zxing.BarcodeFormat
import com.google.zxing.EncodeHintType
import com.google.zxing.qrcode.QRCodeWriter
import com.google.zxing.qrcode.decoder.ErrorCorrectionLevel
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Test
import kotlin.math.cos
import kotlin.math.floor
import kotlin.math.sin
import kotlin.random.Random

/** Imagens como as da câmera: o QR Code da página num monitor, visto de longe, de perto, torto, borrado ou com pouca luz. */
class QrReaderTest {
    private val code = "0123456789abcdef0123456789abcdef"
    private val address = "https://plantayraiz.com.br/espelhamento/celular#s=$code"
    private val reader = QrReader()

    private fun picture(
        text: String = address, side: Int = 420, degrees: Int = 0, tilt: Int = 0, blur: Int = 0, noise: Int = 0, stripes: Int = 0,
        dark: Int = 40, bright: Int = 215, room: Int = 90, stride: Int = WIDTH,
    ): ByteArray {
        // Mesmos ajustes do QR Code da página (src/pages/Espelhamento.tsx).
        val hints = mapOf(EncodeHintType.ERROR_CORRECTION to ErrorCorrectionLevel.M, EncodeHintType.MARGIN to 2)
        val matrix = QRCodeWriter().encode(text, BarcodeFormat.QR_CODE, 0, 0, hints)
        val (sine, cosine) = Math.toRadians(degrees.toDouble()).let { sin(it) to cos(it) }
        val (away, across) = Math.toRadians(tilt.toDouble()).let { sin(it) to cos(it) }
        val sharp = Array(HEIGHT) { y ->
            IntArray(WIDTH) { x ->
                val (rayX, rayY) = (x - WIDTH / 2) / (side * DISTANCE) to (y - HEIGHT / 2) / (side * DISTANCE)
                val dx = DISTANCE * rayX / (across - rayX * away)
                val dy = rayY * (DISTANCE + dx * away)
                val column = floor((dx * cosine + dy * sine + 0.5) * matrix.width).toInt()
                val row = floor((dy * cosine - dx * sine + 0.5) * matrix.height).toInt()
                // Em volta, a sala, sempre mais escura que o branco do monitor.
                val seen = if (column !in 0 until matrix.width || row !in 0 until matrix.height) room + (x + y) % 20 else if (matrix[column, row]) dark else bright
                seen + (stripes * (sin(x * 0.9 + y * 0.35) + sin(y * 0.11 + x * 0.013))).toInt()
            }
        }
        val random = Random(7)
        // O que sobra em cada linha não é imagem.
        val light = ByteArray(stride * (HEIGHT - 1) + WIDTH) { 0x55 }
        for (y in 0 until HEIGHT) for (x in 0 until WIDTH) {
            var sum = 0
            var count = 0
            for (j in maxOf(0, y - blur)..minOf(HEIGHT - 1, y + blur)) for (i in maxOf(0, x - blur)..minOf(WIDTH - 1, x + blur)) {
                sum += sharp[j][i]
                count++
            }
            light[y * stride + x] = (sum / count + (if (noise > 0) random.nextInt(-noise, noise + 1) else 0)).coerceIn(0, 255).toByte()
        }
        return light
    }

    private fun assertRead(what: String, light: ByteArray, stride: Int = WIDTH) =
        assertEquals(what, code, PairingLink.codeFrom(reader.read(light, stride, WIDTH, HEIGHT)))

    @Test fun `le em qualquer posicao`() = listOf(0, 8, 30, 45, 90, 135, 180, 270, 300).forEach { assertRead("$it graus", picture(degrees = it)) }

    @Test fun `le de perto e de longe`() = listOf(180, 240, 320, 520, 680).forEach { assertRead("$it pontos", picture(side = it)) }

    @Test fun `le inclinado`() = listOf(-25, -10, 10, 25).forEach { assertRead("$it graus", picture(degrees = 6, tilt = it, blur = 1, noise = 15)) }

    @Test fun `le borrado, com ruido e com pouco contraste`() {
        assertRead("fora de foco", picture(blur = 4))
        assertRead("granulado", picture(noise = 60))
        assertRead("colado no monitor", picture(side = 600, tilt = 10, blur = 3, noise = 15))
        assertRead("faixas do monitor", picture(degrees = 5, tilt = 10, noise = 10, stripes = 45, room = 60))
        assertRead("sala escura e monitor fraco", picture(dark = 30, bright = 75, room = 0))
        assertRead("tudo junto", picture(degrees = 12, tilt = 25, blur = 2, noise = 30, dark = 70, bright = 160, room = 60))
    }

    @Test fun `le quando a camera entrega linhas maiores que a imagem`() = assertRead("linhas de 1344", picture(stride = 1344), stride = 1344)

    @Test fun `sem QR Code nao ha texto, e outro QR Code nao e do espelhamento`() {
        assertNull(reader.read(ByteArray(WIDTH * HEIGHT) { (it % 251).toByte() }, WIDTH, WIDTH, HEIGHT))
        assertNull(reader.read(ByteArray(WIDTH * HEIGHT), WIDTH, WIDTH, HEIGHT))
        val other = reader.read(picture(text = "https://plantayraiz.com.br/download?origem=qrcode&instalar=1"), WIDTH, WIDTH, HEIGHT)
        assertNotNull(other)
        assertNull(PairingLink.codeFrom(other))
    }

    private companion object {
        const val WIDTH = 1280
        const val HEIGHT = 720
        /** Do celular ao monitor, em tamanhos do QR Code. */
        const val DISTANCE = 2.5
    }
}
