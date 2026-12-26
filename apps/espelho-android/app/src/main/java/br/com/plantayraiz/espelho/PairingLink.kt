package br.com.plantayraiz.espelho

import java.net.URI

/** Endereços do espelhamento: os que trazem um código de pareamento e o que abre o leitor. Qualquer outro é ignorado. */
object PairingLink {
    /** Abre o leitor de QR Code. Usado pela entrada do aplicativo e pela página do espelhamento aberta no celular. */
    const val SCAN = "plantayraizespelho://escanear"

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
