package br.com.plantayraiz.espelho

import android.content.Context
import android.view.ViewGroup
import org.json.JSONObject

/**
 * Encaixe dos comandos vindos do computador, sempre chamado da thread principal. O aplicativo distribuído não tem
 * nenhum (src/espelho); só a versão instalada por cabo tem (src/controle).
 */
interface Remote {
    /** Falta a pessoa ligar uma chave do Android para o mouse funcionar. Nulo: ou já ligou, ou este aplicativo não tem mouse. */
    val missing: Missing? get() = null

    /** Leva a pessoa até essa chave. Quando ela ligar, o aplicativo volta sozinho. */
    fun turnOn(context: Context) = Unit

    /** Com os comandos já ligados no Android, a pessoa autoriza a tela e o mouse num toque só. Nulo: só há a tela. */
    val together: Together? get() = null

    /** Ela tocou nesse botão. Vale para esta sessão e para nenhuma outra. */
    fun allow(session: String) = Unit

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

/** Textos que explicam essa chave: como ligar, o que ela permite, e os botões de ir até ela e de seguir só com a tela. */
class Missing(val title: Int, val text: Int, val warning: Int, val button: Int, val skip: Int)

/** Textos da autorização conjunta: o botão e o aviso que diz o que ele permite, sem e com a Enfª Brisa. */
class Together(val button: Int, val warning: Int, val brisaWarning: Int)
