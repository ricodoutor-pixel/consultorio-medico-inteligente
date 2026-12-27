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

    @Test fun `dois cliques abrem uma vez so, e valem dois toques no que continua igual`() {
        val icon = Spot(1, Sensitive.Where.HOME, listOf("WhatsApp"), button = true)
        val button = Spot(7, Sensitive.Where.APP, listOf("Somar"), button = true)
        assertTrue("o aplicativo já está abrindo", isEcho(icon, icon))
        assertTrue(isEcho(icon, icon.copy(window = 9, where = Sensitive.Where.APP, labels = listOf("Conversas"))))
        assertTrue("abriu um aplicativo em que não se mexe daqui", isEcho(icon, null))
        assertTrue("a conversa já abriu", isEcho(button, button.copy(window = 8)))
        assertTrue("o botão mudou", isEcho(button, button.copy(labels = listOf("Seguindo"))))
        assertFalse("tocar duas vezes no mesmo botão", isEcho(button, button))
        assertFalse("o primeiro foi recusado: o segundo recebe a mesma resposta", isEcho(null, button))
    }

    private val never = Refusal(Ack.SENSITIVE)
    private fun ask(label: String) = Refusal(Ack.ASK, label)

    @Test fun `aplicativos e campos sensiveis ficam para o dedo da pessoa`() {
        val own = "br.com.plantayraiz.espelho"
        listOf(own, "com.android.settings", "com.android.systemui", "com.google.android.permissioncontroller", "com.android.vending",
            "com.nu.production", "com.itau", "br.com.gabba.Caixa", "br.gov.meugovbr", "com.google.android.apps.authenticator2",
            "com.miui.securitycenter", "com.lbe.security.miui", "com.xiaomi.mipicks")
            .forEach { assertTrue(it, Sensitive.app(it, own)) }
        listOf("com.android.chrome", "com.whatsapp", "com.miui.home", "br.com.plantayraiz.espelho.alvo").forEach { assertFalse(it, Sensitive.app(it, own)) }
        listOf("Senha", "Código recebido por SMS", "CVV", "Password").forEach { assertTrue(it, Sensitive.field(it)) }
        listOf("Campo comum", "Pesquisar", "Observação").forEach { assertFalse(it, Sensitive.field(it)) }
    }

    @Test fun `dinheiro, contrato e ato medico, so com o dedo`() {
        listOf("Pagar agora", "PAGAR R$ 50", "Transferência via Pix", "Finalizar pedido", "Fazer pedido", "Confirmar compra", "Assinar prescrição",
            "Emitir receita", "Gerar o atestado", "Desinstalar", "Buy now", "Autorizar")
            .forEach { assertEquals(it, never, Sensitive.tap(listOf(it))) }
        // Nem com o preço e a quantidade dentro do mesmo botão.
        assertEquals(never, Sensitive.tap(listOf("Pagar", "R$ 50,90", "3 itens")))
    }

    @Test fun `enviar, excluir e confirmar pedem a confirmacao daquele botao`() {
        listOf("Enviar", "Confirmar", "EXCLUIR conta", "Delete", "Send message", "Conclusão: apagar tudo", "Compartilhar", "Permitir cookies",
            "Ligar", "Chamada de vídeo", "Ligação de voz", "Postar")
            .forEach { assertEquals(it, ask(it), Sensitive.tap(listOf(it))) }
        assertEquals("o nome vai numa linha só", ask("Enviar mensagem"), Sensitive.tap(listOf("", "  Enviar\n mensagem ")))
        listOf("Somar", "Próximo", "Voltar", "Abrir", "Configurar letra", "Página 2", "Alarme", "Receita de bolo", "Amazon Compras", "Pagamentos",
            "Chamadas", "Ligações")
            .forEach { assertEquals(it, null, Sensitive.tap(listOf(it))) }
        assertEquals(null, Sensitive.tap(emptyList()))
    }

    @Test fun `uma conversa nao e um botao, ainda que fale de dinheiro`() {
        val chat = listOf("Maria", "Ontem", "2 mensagens não lidas", "Pode enviar o documento quando der")
        assertEquals("abrir a conversa é livre", null, Sensitive.tap(chat))
        assertEquals("na dúvida sobre dinheiro, pergunta", ask("Segue o pix para pagar"), Sensitive.tap(chat + "Segue o pix para pagar"))
    }

    @Test fun `tela inicial so abre aplicativos, e o teclado so escreve`() {
        assertEquals(ask("Google Pay"), Sensitive.tap(listOf("Google Pay"), Sensitive.Where.HOME))
        assertEquals(ask("Desinstalar"), Sensitive.tap(listOf("Desinstalar"), Sensitive.Where.HOME))
        listOf("Excluir", "pagar", "a", "Concluir").forEach { assertEquals(it, null, Sensitive.tap(listOf(it), Sensitive.Where.KEYBOARD)) }
        assertEquals(ask("Enviar"), Sensitive.tap(listOf("Enviar"), Sensitive.Where.KEYBOARD))
        listOf("Ir", "Enter", "Concluído", "Avançar").forEach { assertTrue(it, Sensitive.finishes(listOf(it))) }
        listOf("i", "Espaço", "Pesquisar", "ir embora").forEach { assertFalse(it, Sensitive.finishes(listOf(it))) }
    }

    @Test fun `enter nao aciona no lugar da pessoa o botao que ela teria de confirmar`() {
        listOf("Enviar", "Publicar", "Confirmar", "Pagar agora", "Send").forEach { assertTrue(it, Sensitive.submits(listOf(it))) }
        // Botões que convivem com um campo de busca, e uma conversa que só fala do assunto.
        listOf("Compartilhar", "Ligar", "Limpar", "Pesquisar").forEach { assertFalse(it, Sensitive.submits(listOf(it))) }
        assertFalse(Sensitive.submits(listOf("Maria", "Ontem", "Pode enviar o documento quando der", "2 mensagens não lidas")))
    }

    @Test fun `deslizar rola a tela, menos quando o deslize paga`() {
        assertTrue(Sensitive.slider(listOf("Deslize para pagar")))
        assertTrue(Sensitive.slider(listOf("Total", "Slide to pay")))
        listOf("Pagar agora", "Deslize para ver mais", "Enviar").forEach { assertFalse(it, Sensitive.slider(listOf(it))) }
    }
}
