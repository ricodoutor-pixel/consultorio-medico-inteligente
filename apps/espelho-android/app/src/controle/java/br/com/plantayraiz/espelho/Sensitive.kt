package br.com.plantayraiz.espelho

import java.text.Normalizer

/** Por que um toque não acontece agora. [label] é o nome do botão, e só acompanha [Ack.ASK]. */
data class Refusal(val ack: Ack, val label: String? = null)

/** O que há num ponto da tela: a janela, de que tipo ela é, o que está escrito ali e se é algo que se aperta. */
data class Spot(val window: Int, val where: Sensitive.Where, val labels: List<String>, val button: Boolean)

/**
 * No computador as coisas se abrem com dois cliques, e o primeiro já é um toque inteiro: abriu. O segundo só vale se ali
 * ainda estiver a mesma coisa ([now]), e nunca na tela inicial, onde cairia dentro do aplicativo que está abrindo.
 * [before] é nulo quando o primeiro não aconteceu: o segundo então recebe a mesma resposta que ele.
 */
fun isEcho(before: Spot?, now: Spot?) = before != null && (before.where == Sensitive.Where.HOME || before != now)

/**
 * O que não se executa à distância com um clique só. Dinheiro, contrato, permissão, senha e ato médico ficam para o dedo
 * da pessoa, no celular. Enviar, ligar, excluir e confirmar pedem que ela confirme aquele botão, pelo nome: com o dedo
 * ou, se ela preferir, no computador.
 * É uma lista, não uma garantia: um aplicativo pode desenhar um botão sem dizer ao Android o que ele faz.
 */
object Sensitive {
    enum class Where { APP, HOME, KEYBOARD }

    /** Trechos do nome do pacote: sistema, instalação, permissões, lojas, bancos, governo, senhas e autenticação. */
    private val APPS = listOf(
        "com.android.settings", "com.android.systemui", "packageinstaller", "permissioncontroller", "securitycenter",
        "com.lbe.security", "com.android.vending", "mipicks", "samsungapps", "com.google.android.gms",
        "bank", "banco", "itau", "bradesco", "santander", "caixa", "sicredi", "sicoob", "bb.android", "com.nu.", "intermedium",
        "c6bank", "picpay", "mercadopago", "pagseguro", "uol.ps", "wallet", "br.gov.", "authenticator", "authy", "bitwarden",
        "onepassword", "lastpass", "keepass",
    )

    private val GRAVE = words(
        "pag(ar?|ue|amento)|pix|transfer(ir|encia)|compr(ar|e)|(confirmar|concluir|fechar) (a )?compra|finalizar|" +
            "(fazer|fechar) (o )?pedido|assin(ar|e)|contratar|autorizar|desinstalar|redefinir|restaurar|prescrev(er|a)|" +
            "(emitir|gerar|criar|salvar|renovar|validar) (a |o |um |uma )?(receita|prescricao|laudo|atestado|prontuario)|" +
            "pay|purchase|buy|checkout|place order|sign|authorize|uninstall|reset",
    )
    /** O que chega a outra pessoa, inclusive uma ligação. */
    private val SEND = words(
        "enviar?|publicar|postar|compartilhar|ligar|videochamada|(chamada|ligacao)( de (voz|video))?|" +
            "send|submit|share|post|call",
    )
    private val CHANGE = words(
        "aceit(ar|o)|permitir|confirmar?|concluir|exclu(ir|sao)|apagar|delet(ar|e)|remov(er|e)|limpar|" +
            "agree|accept|allow|confirm|erase|clear",
    )
    /** Teclas que concluem um formulário. */
    private val FINISH = words("enter|ir|ok|avancar|proximo|concluido|concluir|go|next|done")
    /** Botões que essas teclas acionam. Compartilhar e ligar não são de formulário. */
    private val SUBMIT = words("enviar?|publicar|postar|send|submit|post|confirmar?|confirm")
    private val SLIDER = words("desliz(ar|e)|arrast(ar|e)|slide|swipe")
    private val SECRETS = words("senha|codigo|pin|token|cvv|cvc|cartao|cpf|password|passcode|code|otp|card")

    const val MAX_LABEL = 60

    fun app(name: String, own: String) = name == own || APPS.any { it in name.lowercase() }

    fun field(label: String) = SECRETS.containsMatchIn(plain(label))

    /** Por que não tocar em cima destes textos com um clique só, ou nulo. */
    fun tap(labels: List<String>, where: Where = Where.APP): Refusal? {
        val texts = labels.map { it.trim().replace(Regex("\\s+"), " ") }.filter(String::isNotEmpty).distinct()
        fun first(kind: Regex) = texts.firstOrNull { kind.containsMatchIn(plain(it)) }
        fun ask(label: String) = Refusal(Ack.ASK, label.take(MAX_LABEL))
        // No teclado, só a tecla de enviar importa: o resto é escrever, e as sugestões são apenas palavras.
        if (where == Where.KEYBOARD) return first(SEND)?.let(::ask)
        val button = isShort(texts)
        first(GRAVE)?.let { return if (button && where == Where.APP) Refusal(Ack.SENSITIVE) else ask(it) }
        return if (button) (first(SEND) ?: first(CHANGE))?.let(::ask) else null
    }

    /** A tecla do teclado que vale pelo botão da tela. */
    fun finishes(labels: List<String>) = labels.any { FINISH.matches(plain(it.trim())) }

    /** O botão, com estes textos, que uma dessas teclas não pode acionar no lugar da pessoa. */
    fun submits(labels: List<String>) =
        tap(labels)?.ack == Ack.SENSITIVE || (isShort(labels) && labels.any { SUBMIT.containsMatchIn(plain(it)) })

    /** Um botão diz pouco. Uma conversa ou um cartão diz muito, e ali essas palavras costumam ser só assunto. */
    private fun isShort(texts: List<String>) = texts.size <= 3 && texts.sumOf(String::length) <= MAX_LABEL

    /** "Deslize para pagar": o único deslize que faz mais do que rolar a tela. */
    fun slider(labels: List<String>) = labels.map(::plain).any { SLIDER.containsMatchIn(it) && GRAVE.containsMatchIn(it) }

    private fun words(options: String) = Regex("\\b($options)\\b")

    private fun plain(text: String) =
        Normalizer.normalize(text, Normalizer.Form.NFD).replace(Regex("\\p{Mn}+"), "").lowercase()
}
