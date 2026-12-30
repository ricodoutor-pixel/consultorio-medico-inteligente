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
    /** OFF: em nada desta janela se mexe daqui. */
    enum class Where { APP, HOME, KEYBOARD, OFF }

    /** Trechos do nome do pacote: avisos do sistema, instalação, permissões e lojas. Não se mexe daqui, mas ver não faz mal. */
    private val SYSTEM = listOf(SYSTEM_UI, "packageinstaller", "permissioncontroller", "com.android.vending", "mipicks", "samsungapps")

    /**
     * Nem se mexe daqui nem vira imagem: configurações, segurança, governo, senhas e autenticação; depois, bancos, carteiras,
     * maquininhas, corretoras e criptomoedas, conferidos com os mais baixados no Brasil (27/12/2026).
     */
    private val PRIVATE = listOf(
        "com.android.settings", "securitycenter", "com.lbe.security", "com.google.android.gms",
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

    /** Programas de prontuário e de receita, pelo pacote ou pelo nome: a pessoa pode usá-los daqui, mas a tela é de pacientes. */
    private val RECORDS = Regex("prontuario|iclinic|feegow|amplimed|memed|ninsaude|shosp|hidoctor|doctoralia|clinicorp|receita ?digital|mevo")
    /** O mesmo pelo título da tela, em qualquer aplicativo ou site. */
    private val RECORD_TITLE = words("prontuarios?|ficha (do|da|de) paciente|laudos?|resultados? de exames?|evolucao (clinica|medica)|anamnese|receituario|prescricao")

    /** Como se fala de um código de uso único ao mandá-lo. */
    private val CODE_TALK = words(
        "(codigo|senha) (de|para) (verificacao|seguranca|acesso|acessar|autenticacao|confirmacao|ativacao|login|entrar|validacao|entrega|retirada|uso unico)|" +
            "(seu|sua|your) (codigo|code|senha|pin|token|otp)|senha (temporaria|provisoria)|token|otp|2fa|" +
            "(verification|security|login|confirmation|access|one-time) code|nao (compartilhe|informe|divulgue|repasse)|(do not|don.t|never) share",
    )
    private val CODE_NEXT = Regex("\\b(codigo|code|senha|password|passcode|pin)\\b\\W{0,3}(e|is)?\\W{0,3}(g-)?\\d{3}[- ]?\\d{1,5}\\b")
    private val CODE = Regex("(?<![\\d.,/:])\\d{4,8}(?![\\d/:]|[.,]\\d)|(?<![\\d-])\\d{3}[- ]\\d{3}(?![\\d-])")
    private val CODE_ALONE = Regex("([a-z]-)?\\d{4,8}|\\d{3}[- ]\\d{3}|(\\d ){3,7}\\d")
    private val SUGGESTED = Regex("\\d{5,8}")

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
        name == own || SYSTEM.any { it in name.lowercase() } || isPrivate(name, label)

    private fun isPrivate(name: String, label: String) = PRIVATE.any { it in name.lowercase() } || named(label)

    /** Nenhuma imagem deste aplicativo vai para a Enfª Brisa. */
    fun hides(name: String, label: String) = isPrivate(name, label) || RECORDS.containsMatchIn(plain("$name $label"))

    /** Nem da tela com este título. */
    fun hidesScreen(title: String) = RECORD_TITLE.containsMatchIn(plain(title))

    /**
     * Quais destes textos, todos de uma janela, mostram um código de verificação: quem o lê entra na conta da pessoa. O número
     * pode vir longe da frase que diz o que ele é; na sugestão do teclado, [typing], vem sem frase nenhuma.
     */
    fun codes(texts: List<String>, typing: Boolean): List<Int> {
        val said = texts.map { plain(it).trim() }
        if (typing) return said.indices.filter { SUGGESTED.matches(said[it]) }
        val expected = said.any(CODE_TALK::containsMatchIn)
        return said.indices.filter {
            val text = said[it]
            (expected && CODE_ALONE.matches(text)) || CODE_NEXT.containsMatchIn(text) || (CODE_TALK.containsMatchIn(text) && CODE.containsMatchIn(text))
        }
    }

    /** Qual destes nomes é o do aplicativo pedido: o igual, o que começa assim ou o que tem isso no meio; entre vários, o mais curto. */
    fun pick(wanted: String, names: List<String>): Int? {
        fun key(name: String) = plain(name).filter(Char::isLetterOrDigit).replace(Regex("^wabusiness"), "whatsappbusiness")
        val keys = names.map(::key)
        fun find(want: String) = listOf<(String) -> Boolean>({ it == want }, { want.length > 2 && it.startsWith(want) }, { want.length > 3 && want in it })
            .firstNotNullOfOrNull { fits -> keys.indices.filter { fits(keys[it]) }.minByOrNull { keys[it].length } }
        // Ninguém escreve o fabricante embaixo do ícone: "Google Fotos" é "Fotos".
        return key(wanted).takeIf(String::isNotEmpty)?.let { find(it) ?: find(it.replace(Regex("^(google|microsoft)(?=.)"), "")) }
    }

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
