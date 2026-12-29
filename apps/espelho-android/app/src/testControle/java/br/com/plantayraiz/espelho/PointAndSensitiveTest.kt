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

    @Test fun `o que se cobre na imagem e o mesmo pedaco da tela`() {
        for (upright in phones) for (display in listOf(upright, Size(upright.height, upright.width))) {
            val video = videoSize(display)
            val part = partOfPicture(100, 200, 500, 260, video, display)!!
            listOf(part.x to part.y to (100.0 to 200.0), part.x + part.width to part.y + part.height to (500.0 to 260.0)).forEach { (at, pixel) ->
                val (x, y) = pointOnDisplay(at.first, at.second, video, display)
                assertEquals("$display x", pixel.first, x.toDouble(), 0.6)
                assertEquals("$display y", pixel.second, y.toDouble(), 0.6)
            }
            val whole = partOfPicture(-50, -50, display.width + 50, display.height + 50, video, display)!!
            assertTrue("$display", whole.x >= 0 && whole.y >= 0 && whole.x + whole.width < 1.000001 && whole.y + whole.height < 1.000001)
            assertEquals("fora da tela", null, partOfPicture(display.width + 5, 0, display.width + 90, 40, video, display))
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
    private fun ask(label: String, kind: Question.Kind = Question.Kind.CHANGE) = Refusal(Ack.ASK, label, kind)

    @Test fun `aplicativos e campos sensiveis ficam para o dedo da pessoa`() {
        val own = "br.com.plantayraiz.espelho"
        listOf(own, "com.android.settings", "com.android.systemui", "com.google.android.permissioncontroller", "com.android.vending",
            "com.nu.production", "com.itau", "br.com.gabba.Caixa", "br.gov.meugovbr", "com.google.android.apps.authenticator2",
            "com.miui.securitycenter", "com.lbe.security.miui", "com.xiaomi.mipicks", "com.miui.packageinstaller",
            "com.mercadopago.wallet", "io.cloudwalk.infinitepaydash", "br.com.cora.bank", "com.binance.dev", "com.itau.empresas", "com.picpay",
            "br.com.bb.android", "com.bradesco", "com.santander.app", "br.com.intermedium", "com.c6bank.app", "br.com.uol.ps.myaccount",
            "br.com.stone.ton", "br.com.neon", "com.recarga.recarga", "com.revolut.revolut", "com.transferwise.android",
            "com.paypal.android.p2pmobile", "com.google.android.apps.walletnfcrel", "com.coinbase.android", "br.com.xp.carteira")
            .forEach { assertTrue(it, Sensitive.app(it, own)) }
        listOf("com.android.chrome", "com.whatsapp", "com.whatsapp.w4b", "com.instagram.android", "com.facebook.orca", "org.telegram.messenger",
            "com.miui.home", "com.miui.gallery", "com.miui.calculator", "com.google.android.youtube", "com.google.android.gm", "com.mercadolibre",
            "com.kwai.video", "com.zhiliaoapp.musically", "com.google.android.contacts", "com.google.android.apps.photos", "br.com.brainweb.ifood", "br.com.plantayraiz.espelho.alvo").forEach { assertFalse(it, Sensitive.app(it, own)) }
        // Desconhecido pelo pacote, reconhecido pelo nome.
        listOf("Will Bank", "RecargaPay", "Carteira do Google", "Meu Banco", "Autenticador").forEach { assertTrue(it, Sensitive.app("com.exemplo", own, it)) }
        listOf("WhatsApp Business", "Display", "Calculadora", "Banca de jornal", "Pixel Art").forEach { assertFalse(it, Sensitive.app("com.exemplo", own, it)) }
        listOf("Senha", "Código recebido por SMS", "CVV", "Password").forEach { assertTrue(it, Sensitive.field(it)) }
        listOf("Campo comum", "Pesquisar", "Observação").forEach { assertFalse(it, Sensitive.field(it)) }
    }

    @Test fun `a Brisa nao recebe imagem de banco, senha, configuracoes nem prontuario`() {
        mapOf("com.nu.production" to "Nubank", "com.android.settings" to "Configurações", "com.google.android.gms" to "Google Play Services",
            "br.gov.meugovbr" to "gov.br", "com.x8bit.bitwarden" to "Bitwarden", "com.exemplo.a" to "Will Bank", "com.exemplo.b" to "iClinic",
            "br.com.memed.app" to "Memed", "com.exemplo.c" to "Meu Prontuário").forEach { (app, label) -> assertTrue(label, Sensitive.hides(app, label)) }
        mapOf("com.whatsapp.w4b" to "WhatsApp Business", "com.instagram.android" to "Instagram", "com.kwai.video" to "Kwai",
            "com.google.android.gm" to "Gmail", Sensitive.SYSTEM_UI to "Interface do sistema", "com.android.vending" to "Google Play Store",
            "com.google.android.permissioncontroller" to "Controlador de permissões", "com.google.android.inputmethod.latin" to "Gboard",
            "br.com.plantayraiz.espelho" to "Planta y Raiz").forEach { (app, label) -> assertFalse(label, Sensitive.hides(app, label)) }
        listOf("Prontuário de Maria", "Ficha do paciente", "Laudo - ressonância.pdf", "Resultado de exames").forEach { assertTrue(it, Sensitive.hidesScreen(it)) }
        listOf("Conversas", "Maria", "Caixa de entrada", "Nova publicação").forEach { assertFalse(it, Sensitive.hidesScreen(it)) }
    }

    @Test fun `codigo de verificacao e coberto, e o resto da tela continua a vista`() {
        fun covered(vararg texts: String) = Sensitive.codes(texts.toList(), typing = false).map(texts::get)
        listOf("Seu código de verificação é 482913. Não passe a ninguém", "482-913 é o seu código do WhatsApp", "G-482913 é seu código de verificação do Google.",
            "Nubank: seu token é 4829", "Código: 482913", "Sua senha é 4829", "Use 482913 para entrar. Não compartilhe", "Your code is 482 913",
            "482913 is your Microsoft security code", "PIN 4829")
            .forEach { assertEquals(it, listOf(it), covered("Maria", it, "Bom dia, doutor")) }
        assertEquals("o número longe da frase", listOf("482913"), covered("Seu código de verificação", "Olá!", "482913", "Vale por 10 minutos"))
        assertEquals(listOf("4 8 2 9 1 3"), covered("Digite o código de acesso", "4 8 2 9 1 3"))
        listOf("Consulta dia 12/01/2027 às 14:30, R$ 1.500,00", "Meu telefone é 11 99999-8888", "Código de Ética Médica, 2019", "Resolução 2336/2023",
            "Digite o código de verificação", "CEP 01310-100", "12345", "3 mensagens não lidas", "Código de rastreio BR123456789BR")
            .forEach { assertEquals(it, emptyList<String>(), covered("Maria", it)) }
        fun suggested(vararg texts: String) = Sensitive.codes(texts.toList(), typing = true).map(texts::get)
        assertEquals("a sugestão do teclado", listOf("482913"), suggested("q", "1", "482913", "Enviar"))
    }

    @Test fun `aplicativo aberto pelo nome que a pessoa conhece`() {
        val names = listOf("WhatsApp", "WA Business", "Instagram", "YouTube Music", "YouTube", "Fotos", "TikTok", "Gmail", "X", "Google", "Xbox", "Câmera", "Facebook", "Kwai Lite", "Outlook")
        fun picked(wanted: String) = Sensitive.pick(wanted, names)?.let(names::get)
        mapOf("whatsapp" to "WhatsApp", "WhatsApp Business" to "WA Business", "youtube" to "YouTube", "Google Fotos" to "Fotos", "Tik Tok" to "TikTok",
            "insta" to "Instagram", "x" to "X", "google" to "Google", "camera" to "Câmera", "Kwai" to "Kwai Lite", "Microsoft Outlook" to "Outlook", "book" to "Facebook")
            .forEach { (wanted, name) -> assertEquals(wanted, name, picked(wanted)) }
        listOf("Telegram", "ab", "ube", "", "!!!", "Google Agenda").forEach { assertEquals(it, null, picked(it)) }
        assertEquals("só há o Business", 0, Sensitive.pick("WhatsApp", listOf("WhatsApp Business")))
    }

    @Test fun `dinheiro, contrato e ato medico, so com o dedo`() {
        listOf("Pagar agora", "PAGAR R$ 50", "Transferência via Pix", "Finalizar pedido", "Fazer pedido", "Confirmar compra", "Assinar prescrição",
            "Emitir receita", "Gerar o atestado", "Buy now", "Autorizar")
            .forEach { assertEquals(it, never, Sensitive.tap(listOf(it))) }
        // Nem com o preço e a quantidade dentro do mesmo botão.
        assertEquals(never, Sensitive.tap(listOf("Pagar", "R$ 50,90", "3 itens")))
    }

    @Test fun `codigo de verificacao e desinstalar, so com o dedo, tambem na tela inicial e no meio de uma conversa`() {
        listOf("Desinstalar", "Uninstall", "Copiar código", "Copiar “482 913”, código de verificação", "Copy code").forEach {
            assertEquals(it, never, Sensitive.tap(listOf(it)))
            assertEquals(it, never, Sensitive.tap(listOf(it), Sensitive.Where.HOME))
        }
        assertEquals(never, Sensitive.tap(listOf("Banco Tal", "Ontem", "Seu código de verificação é 482913. Não passe a ninguém", "2 mensagens não lidas")))
        listOf("Código de barras", "Meu código").forEach { assertEquals(it, null, Sensitive.tap(listOf(it))) }
    }

    @Test fun `segurar o microfone gravaria e enviaria, e um toque so mostra a dica`() {
        listOf("Mensagem de voz", "Gravar áudio", "Voice message, button").forEach {
            assertEquals(it, never, Sensitive.tap(listOf(it), hold = true))
            assertEquals(it, null, Sensitive.tap(listOf(it)))
        }
        assertEquals("segurar uma mensagem abre o menu dela", null, Sensitive.tap(listOf("Bom dia"), hold = true))
    }

    @Test fun `enviar, ligar, excluir, bloquear e sair pedem a confirmacao daquele botao`() {
        mapOf(
            Question.Kind.SEND to listOf("Enviar", "Send message", "Compartilhar", "Postar"),
            Question.Kind.CALL to listOf("Ligar", "Chamada de vídeo", "Ligação de voz", "Video call"),
            Question.Kind.CHANGE to listOf("Confirmar", "EXCLUIR conta", "Delete", "Conclusão: apagar tudo", "Permitir cookies", "Excluir conversa",
                "Bloquear Maria", "Bloquear contato", "Sair do grupo", "Sair", "Denunciar", "Block", "Leave group"),
        ).forEach { (kind, labels) -> labels.forEach { assertEquals(it, ask(it, kind), Sensitive.tap(listOf(it))) } }
        assertEquals("o nome vai numa linha só", ask("Enviar mensagem", Question.Kind.SEND), Sensitive.tap(listOf("", "  Enviar\n mensagem ")))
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
        listOf("Google Pay", "PicPay", "Nubank, 2 notificações").forEach { assertTrue(it, Sensitive.named(it)) }
        assertTrue(Sensitive.isIcon(listOf("Itaú"), "Itaú"))
        assertTrue("com o número de avisos junto", Sensitive.isIcon(listOf("Inter, 3 notificações"), "Inter"))
        listOf("Internet", "Pasta: Inter").forEach { assertFalse(it, Sensitive.isIcon(listOf(it), "Inter")) }
        listOf("Excluir", "pagar", "a", "Concluir").forEach { assertEquals(it, null, Sensitive.tap(listOf(it), Sensitive.Where.KEYBOARD)) }
        assertEquals(ask("Enviar", Question.Kind.SEND), Sensitive.tap(listOf("Enviar"), Sensitive.Where.KEYBOARD))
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
