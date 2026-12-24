package br.com.plantayraiz.espelho

import java.text.Normalizer

/**
 * O que nunca é executado à distância, nem com a chave ligada: a pessoa faz com o próprio dedo, no celular.
 * É uma lista, não uma garantia: um aplicativo pode desenhar um botão sem dizer ao Android o que ele faz.
 */
object Sensitive {
    /** Trechos do nome do pacote: sistema, instalação, permissões, loja, bancos, governo, senhas e autenticação. */
    private val APPS = listOf(
        "com.android.settings", "com.android.systemui", "packageinstaller", "permissioncontroller", "com.android.vending",
        "com.google.android.gms", "bank", "banco", "itau", "bradesco", "santander", "caixa", "sicredi", "sicoob", "bb.android",
        "com.nu.", "intermedium", "c6bank", "picpay", "mercadopago", "pagseguro", "uol.ps", "wallet", "br.gov.", "authenticator",
        "authy", "bitwarden", "onepassword", "lastpass", "keepass",
    )

    private val ACTIONS = Regex(
        "\\b(pag(ar?|ue|amento)|pix|transfer(ir|encia)|compra(r|s)?|finalizar|assina(r|tura)?|contratar|aceit(ar|o)|autorizar|permitir|" +
            "confirmar?|concluir|exclu(ir|sao)|apagar|delet(ar|e)|remov(er|e)|desinstalar|redefinir|restaurar|limpar|enviar?|publicar|" +
            "compartilhar|prescrev(er|a)|prescricao|receita|laudo|atestado|pay|purchase|buy|checkout|sign|agree|accept|authorize|allow|" +
            "confirm|erase|uninstall|reset|clear|send|submit|share|post)\\b",
    )

    private val SECRETS = Regex("\\b(senha|codigo|pin|token|cvv|cvc|cartao|cpf|password|passcode|code|otp|card)\\b")

    fun app(name: String, own: String) = name == own || APPS.any { it in name.lowercase() }

    fun action(label: String) = ACTIONS.containsMatchIn(plain(label))

    fun field(label: String) = SECRETS.containsMatchIn(plain(label))

    private fun plain(text: String) =
        Normalizer.normalize(text, Normalizer.Form.NFD).replace(Regex("\\p{Mn}+"), "").lowercase()
}
