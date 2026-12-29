package br.com.plantayraiz.espelho

/** Um toque que espera a confirmação da pessoa, com o que ela precisa ler antes de responder. */
data class Question(
    /** O nome do botão. */
    val label: String,
    val kind: Kind,
    val app: String = "",
    /** Num aplicativo de mensagens, com quem é a conversa; nos outros, o título da tela. */
    val title: String? = null,
    val chat: Boolean = false,
    /** O que está escrito no campo daquela tela. */
    val text: String? = null,
    /** Vai ao computador e volta na resposta: liga as duas. */
    val ticket: String? = null,
) : Detail {
    enum class Kind { SEND, CALL, CHANGE }
}

/** Uma confirmação dada no computador vale para um toque só, e só se o que a pessoa leu ainda for o que está na tela. */
class Confirmation(private val random: () -> String) {
    private var asked: Question? = null

    /** Faz a pergunta. A anterior deixa de valer. */
    fun ask(question: Question) = question.copy(ticket = random()).also { asked = it }

    /** Confere a resposta com a tela de agora. Sirva ou não, ela está gasta. */
    fun spend(ticket: String?, now: Question): Boolean {
        val valid = ticket != null && asked == now.copy(ticket = ticket)
        asked = null
        return valid
    }

    fun forget() {
        asked = null
    }
}

/** Um texto no alto da tela. [described] é o nome falado de um desenho, como a seta de voltar, e não algo escrito. */
data class Heading(val text: String, val id: String, val described: Boolean, val left: Int, val top: Int)

/** Aplicativos de mensagens: neles, o título da tela é a pessoa ou o grupo da conversa. */
object Chat {
    private val APPS = listOf(
        "com.whatsapp", "com.instagram.android", "com.facebook.orca", "org.telegram.", "org.thunderdog.challegram",
        "com.google.android.apps.messaging", "com.samsung.android.messaging", "com.android.mms", "org.thoughtcrime.securesms",
    ) + listOfNotNull("br.com.plantayraiz.espelho.alvo".takeIf { BuildConfig.DEBUG })
    private val NAMES = setOf("conversation_contact_name", "header_title", "thread_title")
    private val NOISE = Regex(
        "\\W*|\\d+\\+?|voltar|navegar para cima|navigate up|back|fechar|close|menu|mais opcoes|more options|online|" +
            "(digitando|gravando|typing|recording|visto|last seen|ativ[oa]|active|toque|tap|clique|selecione|chamada|ligar|video|" +
            "voice|call|foto|photo|imagem do perfil|profile)\\b.*",
    )

    /**
     * É uma conversa, e o título é o contato? No WhatsApp, o nome do contato tem lugar próprio na tela; nos outros, vale ter
     * algo escrito para enviar.
     */
    fun talking(app: String, headings: List<Heading>, text: String?) =
        APPS.any(app::startsWith) && if (app.startsWith("com.whatsapp")) headings.any(::isName) else text != null

    private fun isName(heading: Heading) = heading.id.substringAfter("id/") in NAMES

    /** O nome da conversa ou da tela, ou nulo se não der para saber. A pessoa sempre confere com a imagem. */
    fun title(headings: List<Heading>): String? {
        val said = headings.filterNot { NOISE.matches(Sensitive.plain(it.text.trim())) }
        val best = said.firstOrNull(::isName)
            ?: said.filterNot(Heading::described).minWithOrNull(compareBy(Heading::top, Heading::left))
            ?: said.minWithOrNull(compareBy(Heading::left, Heading::top))
        return best?.text?.trim()?.lineSequence()?.first()?.take(Sensitive.MAX_LABEL)
    }
}
