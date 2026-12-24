package br.com.plantayraiz.espelho

import android.view.ViewGroup
import org.json.JSONObject

/**
 * Encaixe dos comandos vindos do computador, sempre chamado da thread principal. O aplicativo distribuído não tem
 * nenhum (src/espelho); só a variante interna de teste tem (src/controle).
 */
interface Remote {
    /** Texto da notificação enquanto os comandos estão ligados. */
    val notice: Int? get() = null

    /** Canal cifrado com a página aberto para esta sessão. [say] envia uma mensagem curta. */
    fun opened(session: String, say: (JSONObject) -> Unit) = Unit

    fun received(message: JSONObject) = Unit

    /** Tamanho da imagem transmitida, tamanho da tela e giro dela, no começo e a cada mudança. */
    fun turned(video: Size, display: Size, rotation: Int) = Unit

    /** A transmissão terminou: nada mais pode ser executado. */
    fun closed() = Unit

    /** Chave de comandos dentro da tela do aplicativo. */
    fun render(place: ViewGroup, live: Boolean) = Unit
}
