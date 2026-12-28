package br.com.plantayraiz.espelho

import java.text.BreakIterator

/**
 * O texto de um campo e a parte selecionada dele, com o cursor no fim quando nada está selecionado. Aqui se decide o que
 * cada comando de escrever faz; quem escreve no aplicativo é o ControlService.
 */
data class Draft(val text: String, val start: Int = text.length, val end: Int = start) {
    fun type(added: String, into: Command.Into) = when (into) {
        Command.Into.CURSOR -> put(added, start, end)
        Command.Into.END -> Draft(text + added)
        Command.Into.ALL -> Draft(added)
    }

    /** A letra antes do cursor, como a pessoa a vê: um emoji ou uma letra com acento é uma só, ainda que feita de várias partes. */
    fun eraseLetter(): Draft {
        if (start != end || start == 0) return put("", start, end)
        return put("", BreakIterator.getCharacterInstance().also { it.setText(text) }.preceding(start), start)
    }

    /** A palavra antes do cursor, com os espaços depois dela. Logo depois de uma quebra de linha, só a quebra. */
    fun eraseWord(): Draft {
        if (start != end || start == 0) return put("", start, end)
        if (text[start - 1] == '\n') return put("", start - 1, start)
        val word = text.substring(0, start).trimEnd { it != '\n' && it.isWhitespace() }
        return put("", if (word.endsWith('\n')) word.length else word.indexOfLast(Char::isWhitespace) + 1, start)
    }

    private fun put(added: String, from: Int, to: Int) = Draft(text.replaceRange(from, to, added), from + added.length)

    /** A menor troca que leva este texto ao de [after]: de onde, até onde e o que entra. Nunca corta um emoji ao meio. */
    fun changeTo(after: Draft): Triple<Int, Int, String> {
        var from = text.commonPrefixWith(after.text).length
        if (from > 0 && text[from - 1].isHighSurrogate()) from--
        var tail = text.commonSuffixWith(after.text).length.coerceAtMost(minOf(text.length, after.text.length) - from)
        if (tail > 0 && text[text.length - tail].isLowSurrogate()) tail--
        return Triple(from, text.length - tail, after.text.substring(from, after.text.length - tail))
    }
}

/**
 * O que está escrito de verdade num campo. Vazio, ele mostra uma dica, como "Mensagem", e há aplicativo que a entrega ao
 * Android como se fosse texto: sem esta conferência, escrever "Olá" resultaria em "MensagemOlá".
 * [selectable] é falso quando o próprio Android diz que não há nada ali para selecionar.
 */
fun written(text: CharSequence?, hint: CharSequence?, showingHint: Boolean, selectable: Boolean): String {
    val shown = text?.toString().orEmpty()
    return if (showingHint || !selectable || shown == hint?.toString()) "" else shown
}
