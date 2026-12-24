package br.com.plantayraiz.espelho

import java.net.URI

/** Lê o código de pareamento do endereço que abriu o aplicativo. Qualquer outro formato é ignorado. */
object PairingLink {
    private val CODE = Regex("^[a-f0-9]{32}$")

    fun codeFrom(link: String?): String? {
        val uri = try { URI(link ?: return null) } catch (_: Exception) { return null }
        val parameters = when {
            // O que está no QR Code. O código vem depois do #, que não é enviado a servidor nenhum.
            uri.scheme == "https" && uri.rawAuthority == "plantayraiz.com.br" &&
                uri.path.trimEnd('/') == "/espelhamento/celular" -> uri.rawFragment
            // Botão "Abrir no aplicativo" da página, depois de instalar.
            uri.scheme == "plantayraizespelho" && uri.rawAuthority == "parear" -> uri.rawQuery
            else -> null
        } ?: return null
        return parameters.split('&').firstOrNull { it.startsWith("s=") }?.drop(2)?.takeIf(CODE::matches)
    }
}
