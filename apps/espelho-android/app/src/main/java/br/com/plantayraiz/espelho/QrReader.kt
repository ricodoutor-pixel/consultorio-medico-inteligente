package br.com.plantayraiz.espelho

import com.google.zxing.BinaryBitmap
import com.google.zxing.DecodeHintType
import com.google.zxing.PlanarYUVLuminanceSource
import com.google.zxing.common.HybridBinarizer
import com.google.zxing.qrcode.QRCodeReader

/** Procura um QR Code, em qualquer posição, na luminosidade de uma imagem. Tudo na memória do celular. */
class QrReader {
    private val decoder = QRCodeReader()

    /**
     * [stride] é o tamanho de cada linha em [light], que na câmera pode passar da largura da imagem.
     *
     * A mesma imagem é tentada em três tamanhos. Reduzida, o granulado e as faixas de um monitor fotografado se
     * anulam, e um QR Code que ocupa quase tudo volta a caber no que a biblioteca espera; a inteira serve ao distante.
     */
    fun read(light: ByteArray, stride: Int, width: Int, height: Int): String? =
        decode(smaller(light, stride, width, height, 2), width / 2, width / 2, height / 2)
            ?: decode(light, stride, width, height)
            ?: decode(smaller(light, stride, width, height, 3), width / 3, width / 3, height / 3)

    private fun decode(light: ByteArray, stride: Int, width: Int, height: Int): String? {
        val picture = PlanarYUVLuminanceSource(light, stride, height, 0, 0, width, height, false)
        return try {
            decoder.decode(BinaryBitmap(HybridBinarizer(picture)), HINTS).text
        } catch (_: Exception) {
            null // sem QR Code ou borrada demais, às vezes com erro da própria biblioteca: a próxima imagem já vem
        }
    }

    /** Cada ponto passa a ser a média de um quadrado de [times] por [times]. */
    private fun smaller(light: ByteArray, stride: Int, width: Int, height: Int, times: Int): ByteArray {
        val columns = width / times
        val small = ByteArray(columns * (height / times))
        for (index in small.indices) {
            val first = index / columns * times * stride + index % columns * times
            var sum = 0
            for (row in 0 until times) for (column in 0 until times) sum += light[first + row * stride + column].toInt() and 0xFF
            small[index] = (sum / (times * times)).toByte()
        }
        return small
    }

    private companion object {
        val HINTS = mapOf(DecodeHintType.TRY_HARDER to true)
    }
}
