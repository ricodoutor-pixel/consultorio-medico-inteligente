package br.com.plantayraiz.espelho

import java.text.Normalizer

/** Por que um toque não acontece agora. [label] é o nome do botão e [kind], o que ele faz: só acompanham [Ack.ASK]. */
data class Refusal(val ack: Ack, val label: String = "", val kind: Question.Kind = Question.Kind.CHANGE)

/** O que há num ponto da tela: a janela, de que tipo ela é, o que está escrito ali e se é algo que se aperta. */
data class Spot(val window: Int, val where: Sensitive.Where, val labels: List<String>, val button: Boolean)

/**
 * No computador as coisas se abrem com dois cliques, e o primeiro já é um toque inteiro: abriu. O segundo só vale se ali
 * ainda estiver a mesma coisa ([now]), e nunca na tela inicial, onde cairia dentro do aplicativo que está abrindo.
 * [before] é nulo quando o primeiro não aconteceu: o segundo então recebe a mesma resposta que ele.
 */
fun isEcho(before: Spot?, now: Spot?) = before != null && (before.where == Sensitive.Where.HOME || before != now)

/**
 * O que não se executa à distância com um clique só. Dinheiro, contrato, permissão, senha, código de verificação, ato médico
 * e desinstalação ficam para o dedo da pessoa, no celular. Enviar, ligar, excluir, bloquear e sair de grupo pedem que ela
 * confirme, no computador ou, se preferir, com o dedo.
 * É uma lista, não uma garantia: um aplicativo pode desenhar um botão sem dizer ao Android o que ele faz.
 */
object Sensitive {
    enum class Where { APP, HOME, KEYBOARD }

    /**
     * Trechos do nome do pacote: sistema, instalação, permissões, lojas, governo, senhas e autenticação; depois, bancos,
     * carteiras, maquininhas, corretoras e criptomoedas, conferidos com os mais baixados no Brasil (27/12/2026).
     */
    private val APPS = listOf(
        "com.android.settings", SYSTEM_UI, "packageinstaller", "permissioncontroller", "securitycenter",
        "com.lbe.security", "com.android.vending", "mipicks", "samsungapps", "com.google.android.gms",
        "br.gov.", "authenticator", "authy", "bitwarden", "onepassword", "lastpass", "keepass",
        "bank", "banco", "banri", "itau", "bradesco", "santander", "caixa", "sicredi", "sicoob", "cresol", "votorantim", "mercantil",
        "bb.android", "com.nu.", "nubank", "intermedium", "br.com.inter.", "neon", "digio", "agipag", "jeitto", "midway", "bmg",
        "pay", "mercadopago", "pagseguro", "uol.ps", "meupag", "meutudo", "com.recarga", "revolut", "transferwise", "nomadfintech",
        "wallet", "carteira", "contadigital", "cartao", "cartoes", "credit", "credito", "alelo", "valecard", "com.caju.",
        ".stone.", "cielo", "userede", "maquininha", "kaching", "zippi", "facio", "klarna",
        "binance", "bitcoin", "coin", "crypto", "kraken", "bybit", "okinc", "bipa.app", "avenue",
        "invest", "warren", "com.btg.", "br.com.xp", "rico.mobile", "trademap", "homebroker", "metatrader", "iqoption",
    )

    /** O mesmo pelo nome que aparece debaixo do ícone, para os que a lista de cima não conhece. */
    private val NAMES = words(
        "\\w*(bank|banco|pay|pag)|carteira|wallet|pix|conta digital|cripto\\w*|crypto\\w*|bitcoin|invest\\w*|corretora|maquininha|" +
            "autenticador|authenticator|senhas|passwords",
    )

    /** Nem com confirmação, nem na tela inicial: códigos de verificação e desinstalar. */
    private val NEVER = words(
        "desinstalar|uninstall|(copiar|usar|ver|mostrar) (o )?codigo|codigo de (verificacao|seguranca|acesso|autenticacao|confirmacao|ativacao|login)|" +
            "(verification|security|login|confirmation|one-time) code|copy code|otp|2fa",
    )
    private val GRAVE = words(
        "pag(ar?|ue|amento)|pix|transfer(ir|encia)|compr(ar|e)|(confirmar|concluir|fechar) (a )?compra|finalizar|" +
            "(fazer|fechar) (o )?pedido|assin(ar|e)|contratar|autorizar|redefinir|restaurar|prescrev(er|a)|" +
            "(emitir|gerar|criar|salvar|renovar|validar) (a |o |um |uma )?(receita|prescricao|laudo|atestado|prontuario)|" +
            "pay|purchase|buy|checkout|place order|sign|authorize|reset",
    )
    private val CALL = words("ligar|videochamada|(chamada|ligacao)( de (voz|video))?|call")
    /** O que chega a outra pessoa. */
    private val SEND = words("enviar?|publicar|postar|compartilhar|send|submit|share|post")
    private val CHANGE = words(
        "aceit(ar|o)|permitir|confirmar?|concluir|exclu(ir|sao)|apagar|delet(ar|e)|remov(er|e)|limpar|bloque(ar|ie)|denunci(ar|e)|sair|" +
            "agree|accept|allow|confirm|erase|clear|block|report|leave|exit",
    )
    /** Segurar o botão do microfone grava, e soltar envia. */
    private val RECORD = words("mensagem de voz|gravar|audio|microfone|voice message|record|microphone")
    /** Teclas que concluem um formulário. */
    private val FINISH = words("enter|ir|ok|avancar|proximo|concluido|concluir|go|next|done")
    /** Botões que essas teclas acionam. Compartilhar e ligar não são de formulário. */
    private val SUBMIT = words("enviar?|publicar|postar|send|submit|post|confirmar?|confirm")
    private val SLIDER = words("desliz(ar|e)|arrast(ar|e)|slide|swipe")
    private val SECRETS = words("senha|codigo|pin|token|cvv|cvc|cartao|cpf|password|passcode|code|otp|card")

    const val MAX_LABEL = 60
    const val SYSTEM_UI = "com.android.systemui"

    /** [label] é o nome do aplicativo para a pessoa, quando se sabe. */
    fun app(name: String, own: String, label: String = "") =
        name == own || APPS.any { it in name.lowercase() } || named(label)

    /** Banco, carteira ou guardador de senhas, pelo nome. */
    fun named(label: String) = NAMES.containsMatchIn(plain(label))

    fun field(label: String) = SECRETS.containsMatchIn(plain(label))

    /** Por que não tocar em cima destes textos com um clique só, ou nulo. */
    fun tap(labels: List<String>, where: Where = Where.APP, hold: Boolean = false): Refusal? {
        val texts = labels.map { it.trim().replace(Regex("\\s+"), " ") }.filter(String::isNotEmpty).distinct()
        fun first(kind: Regex) = texts.firstOrNull { kind.containsMatchIn(plain(it)) }
        fun ask(label: String, kind: Question.Kind) = Refusal(Ack.ASK, label.take(MAX_LABEL), kind)
        // No teclado, só a tecla de enviar importa: o resto é escrever, e as sugestões são apenas palavras.
        if (where == Where.KEYBOARD) return first(SEND)?.let { ask(it, Question.Kind.SEND) }
        val button = isShort(texts)
        if (first(NEVER) != null || (hold && button && first(RECORD) != null)) return Refusal(Ack.SENSITIVE)
        first(GRAVE)?.let { return if (button && where == Where.APP) Refusal(Ack.SENSITIVE) else ask(it, Question.Kind.CHANGE) }
        if (!button) return null
        return first(CALL)?.let { ask(it, Question.Kind.CALL) }
            ?: first(SEND)?.let { ask(it, Question.Kind.SEND) }
            ?: first(CHANGE)?.let { ask(it, Question.Kind.CHANGE) }
    }

    /** O ícone, com estes textos, é o do aplicativo chamado [app]? Pode vir com o número de avisos junto. */
    fun isIcon(labels: List<String>, app: String): Boolean {
        val name = plain(app.trim())
        return name.isNotEmpty() && labels.any { plain(it.trim()).run { this == name || startsWith("$name,") || startsWith("$name ") } }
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

    fun plain(text: String) =
        Normalizer.normalize(text, Normalizer.Form.NFD).replace(Regex("\\p{Mn}+"), "").lowercase()
}
