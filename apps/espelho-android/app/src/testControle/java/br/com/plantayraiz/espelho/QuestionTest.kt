package br.com.plantayraiz.espelho

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class QuestionTest {
    private var tickets = 0
    private val confirmation = Confirmation { "bilhete-${++tickets}" }
    private val send = Question("Enviar", Question.Kind.SEND, "WhatsApp Business", "Maria", chat = true, text = "Olá")

    @Test fun `uma confirmacao vale para uma mensagem so`() {
        val asked = confirmation.ask(send)
        assertTrue(confirmation.spend(asked.ticket, send))
        assertFalse("a mesma resposta não envia a mensagem seguinte", confirmation.spend(asked.ticket, send))
        val next = confirmation.ask(send)
        assertNotEquals(asked.ticket, next.ticket)
        assertFalse("nem a resposta anterior serve para a pergunta de agora", confirmation.spend(asked.ticket, send))
        assertFalse("e uma resposta errada gasta a pergunta", confirmation.spend(next.ticket, send))
    }

    @Test fun `se o texto, o contato, o aplicativo ou o botao mudou, a confirmacao nao vale`() {
        listOf(
            send.copy(text = "Olá, tudo bem?"), send.copy(text = null), send.copy(title = "João"), send.copy(app = "Telegram"),
            send.copy(label = "Excluir", kind = Question.Kind.CHANGE),
        ).forEach { assertFalse("$it", confirmation.spend(confirmation.ask(send).ticket, it)) }
    }

    @Test fun `sem pergunta, ou depois de desistir dela, nada esta confirmado`() {
        assertFalse(confirmation.spend("bilhete-1", send))
        assertFalse(confirmation.spend(null, send))
        val asked = confirmation.ask(send)
        confirmation.forget()
        assertFalse(confirmation.spend(asked.ticket, send))
    }

    private fun heading(text: String, left: Int, top: Int, id: String = "", described: Boolean = false) = Heading(text, id, described, left, top)
    private val back = heading("Voltar", 0, 60, described = true)
    private val call = heading("Chamada de voz", 500, 60, described = true)

    @Test fun `o nome da conversa sai do alto da tela, em cada aplicativo do jeito dele`() {
        val whatsapp = listOf(back, call, heading("online", 120, 110), heading("Maria Silva", 120, 70, "com.whatsapp.w4b:id/conversation_contact_name"))
        assertEquals("Maria Silva", Chat.title(whatsapp))
        assertTrue(Chat.talking("com.whatsapp.w4b", whatsapp, null))
        // Telegram desenha o alto da tela numa peça só, com nome falado.
        assertEquals("Maria Silva", Chat.title(listOf(back, call, heading("Maria Silva\nvisto por último ontem", 60, 60, described = true))))
        assertEquals("maria.silva", Chat.title(listOf(back, heading("maria.silva", 120, 66), heading("Ativo(a) há 5 min", 120, 100), call)))
        assertEquals("grupo com números", "3 Irmãs", Chat.title(listOf(back, heading("12", 60, 66), heading("3 Irmãs", 120, 66))))
        assertEquals(null, Chat.title(listOf(back, call, heading("online", 120, 110), heading("  ", 0, 0))))
    }

    @Test fun `so diz que o titulo e o contato quando e mesmo uma conversa`() {
        val forward = listOf(back, heading("Encaminhar para…", 120, 70))
        assertFalse("WhatsApp fora de uma conversa", Chat.talking("com.whatsapp", forward, "Olá"))
        assertTrue(Chat.talking("org.telegram.messenger", forward, "Olá"))
        assertFalse("sem nada escrito", Chat.talking("org.telegram.messenger", forward, null))
        assertFalse("e-mail não é conversa", Chat.talking("com.google.android.gm", forward, "Olá"))
    }
}
