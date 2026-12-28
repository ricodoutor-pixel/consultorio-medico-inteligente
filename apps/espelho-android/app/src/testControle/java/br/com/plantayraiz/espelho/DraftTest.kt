package br.com.plantayraiz.espelho

import org.junit.Assert.assertEquals
import org.junit.Test

class DraftTest {
    private val cursor = Command.Into.CURSOR
    private val end = Command.Into.END
    private val all = Command.Into.ALL

    /** Como o serviço lê um campo comum do Android e escreve nele. */
    private fun field(text: String?, hint: String?, showingHint: Boolean = false, selectable: Boolean = true) = Draft(written(text, hint, showingHint, selectable))

    @Test fun `campo vazio com dica recebe so o texto novo, seja qual for o jeito de o aplicativo mostrar a dica`() {
        listOf(
            field("Mensagem", "Mensagem", showingHint = true),
            // WhatsApp Business: a dica vem como se fosse texto, e o Android não avisa.
            field("Mensagem", "Mensagem"),
            field("Mensagem", null, selectable = false),
            field("", "Mensagem"),
            field(null, null),
        ).forEachIndexed { i, empty ->
            listOf(cursor, end, all).forEach { assertEquals("caso $i, $it", Draft("Olá"), empty.type("Olá", it)) }
        }
    }

    @Test fun `campo com texto acrescenta no fim, no cursor ou troca tudo`() {
        val written = field("Bom dia", "Mensagem")
        assertEquals(Draft("Bom dia, Maria"), written.type(", Maria", end))
        assertEquals(Draft("Olá"), written.type("Olá", all))
        val middle = written.copy(start = 3, end = 3)
        assertEquals(Draft("Bom ótimo dia", 9), middle.type(" ótimo", cursor))
        assertEquals("o cursor no meio não muda o que é acrescentar", Draft("Bom dia!"), middle.type("!", end))
        assertEquals("o que estiver selecionado é trocado", Draft("Boa dia", 3), Draft("Bom dia", 0, 3).type("Boa", cursor))
        assertEquals("texto que por acaso contém a dica", Draft("Mensagem para você."), field("Mensagem para você", "Mensagem").type(".", end))
    }

    @Test fun `emoji e acento sao preservados e valem uma letra ao apagar`() {
        val written = field("Olá 😀", "Mensagem")
        assertEquals(Draft("Olá 😀 ação"), written.type(" ação", end))
        assertEquals(Draft("Olá "), written.eraseLetter())
        assertEquals(Draft("Ol"), Draft("Olá").eraseLetter())
        assertEquals("acento separado da letra", Draft("Ol"), Draft("Ola\u0301").eraseLetter())
        assertEquals(Draft("😀b", 2), Draft("😀ab", 3).eraseLetter())
    }

    @Test fun `apagar a ultima palavra leva os espacos depois dela, e nao a linha de cima`() {
        mapOf(
            "Bom dia, Maria" to "Bom dia, ", "Bom dia, Maria  " to "Bom dia, ", "Olá" to "", "   " to "", "" to "",
            "linha 1\n" to "linha 1", "linha 1\npalavra" to "linha 1\n", "linha 1\n  " to "linha 1\n", "Olá 😀😀" to "Olá ",
        ).forEach { (before, after) -> assertEquals(before, after, Draft(before).eraseWord().text) }
        assertEquals(Draft("Bom Maria", 4), Draft("Bom dia Maria", 8).eraseWord())
    }

    @Test fun `apagar com algo selecionado apaga a selecao, e sem nada antes do cursor nao faz nada`() {
        val selected = Draft("Bom dia, Maria", 4, 9)
        assertEquals(Draft("Bom Maria", 4), selected.eraseLetter())
        assertEquals(Draft("Bom Maria", 4), selected.eraseWord())
        assertEquals(Draft("Olá", 0), Draft("Olá", 0).eraseLetter())
        assertEquals(Draft("Olá", 0), Draft("Olá", 0).eraseWord())
    }

    @Test fun `a troca enviada ao campo e a menor possivel e nunca corta um emoji`() {
        fun change(before: String, after: String) = Draft(before).changeTo(Draft(after))
        assertEquals(Triple(3, 3, ", Maria"), change("Olá", "Olá, Maria"))
        assertEquals(Triple(3, 7, ""), change("Bom dia", "Bom"))
        assertEquals("os dois começam com a mesma metade", Triple(0, 2, "😁"), change("😀", "😁"))
        assertEquals("letra repetida", Triple(2, 2, "a"), change("aa", "aaa"))
        assertEquals(Triple(0, 3, ""), change("Olá", ""))
        for (before in listOf("", "Olá", "a😀b", "aaa", "linha 1\nlinha 2")) for (after in listOf("", "Olá!", "a😁b", "aa", "linha 2")) {
            val (from, to, added) = change(before, after)
            assertEquals("$before → $after", after, before.replaceRange(from, to, added))
        }
    }
}
