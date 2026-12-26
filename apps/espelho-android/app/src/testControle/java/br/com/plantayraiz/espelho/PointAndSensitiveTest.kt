package br.com.plantayraiz.espelho

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class PointAndSensitiveTest {
    private val phones = listOf(Size(1080, 2340), Size(1080, 2400), Size(720, 1600), Size(1440, 3120), Size(800, 1280), Size(720, 1440))

    /** Onde o Android desenha, no vídeo, um ponto da tela: escala única e imagem centralizada. */
    private fun onVideo(px: Double, py: Double, video: Size, display: Size): Pair<Double, Double> {
        val scale = minOf(video.width.toDouble() / display.width, video.height.toDouble() / display.height)
        val x = (video.width - display.width * scale) / 2 + px * scale
        val y = (video.height - display.height * scale) / 2 + py * scale
        return x / video.width to y / video.height
    }

    @Test fun `o toque cai onde a pessoa viu, em pe e deitado`() {
        for (upright in phones) for (display in listOf(upright, Size(upright.height, upright.width))) {
            val video = videoSize(display)
            for (px in listOf(0.0, 10.0, display.width / 2.0, display.width - 1.0)) for (py in listOf(0.0, display.height / 3.0, display.height - 1.0)) {
                val (x, y) = onVideo(px, py, video, display)
                val (tx, ty) = pointOnDisplay(x, y, video, display)
                assertEquals("$display x", px, tx.toDouble(), 0.6)
                assertEquals("$display y", py, ty.toDouble(), 0.6)
            }
        }
    }

    @Test fun `a borda do video nunca vira um ponto fora da tela`() {
        for (upright in phones) for (display in listOf(upright, Size(upright.height, upright.width))) {
            val (left, top) = pointOnDisplay(0.0, 0.0, videoSize(display), display)
            val (right, bottom) = pointOnDisplay(1.0, 1.0, videoSize(display), display)
            assertTrue("$display", left >= 0 && top >= 0 && right <= display.width - 1 && bottom <= display.height - 1)
            // E alcança as quatro bordas.
            listOf(left to 0, top to 0, right to display.width - 1, bottom to display.height - 1)
                .forEach { (at, edge) -> assertEquals("$display", edge.toFloat(), at, 0.6f) }
        }
    }

    @Test fun `aplicativos e acoes sensiveis ficam para o dedo da pessoa`() {
        val own = "br.com.plantayraiz.espelho.controle"
        listOf(own, "com.android.settings", "com.android.systemui", "com.google.android.permissioncontroller", "com.android.vending",
            "com.nu.production", "com.itau", "br.com.gabba.Caixa", "br.gov.meugovbr", "com.google.android.apps.authenticator2")
            .forEach { assertTrue(it, Sensitive.app(it, own)) }
        listOf("com.android.chrome", "com.google.android.deskclock", "br.com.plantayraiz.espelho.alvo").forEach { assertFalse(it, Sensitive.app(it, own)) }
        listOf("Pagar agora", "Confirmar", "EXCLUIR conta", "Enviar", "Assinar prescrição", "Transferência via Pix", "Delete", "Send message", "Finalizar pedido", "Conclusão: apagar tudo")
            .forEach { assertTrue(it, Sensitive.action(it)) }
        listOf("Somar", "Próximo", "Voltar", "Abrir", "Configurar letra", "Página 2", "Alarme").forEach { assertFalse(it, Sensitive.action(it)) }
        listOf("Senha", "Código recebido por SMS", "CVV", "Password").forEach { assertTrue(it, Sensitive.field(it)) }
        listOf("Campo comum", "Pesquisar", "Observação").forEach { assertFalse(it, Sensitive.field(it)) }
    }
}
