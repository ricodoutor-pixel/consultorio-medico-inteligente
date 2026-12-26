package br.com.plantayraiz.espelho

import android.content.Intent
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.provider.Settings
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.Switch
import org.json.JSONObject
import java.util.UUID

/**
 * Comandos do computador, só na variante interna de teste. Duas autorizações da pessoa, ambas no celular e separadas da
 * transmissão: ligar o serviço nas configurações do Android e, a cada sessão, a chave dentro do aplicativo.
 * Quem comanda é a pessoa no computador, clique a clique. O Claude não tem caminho até aqui.
 */
object Control : Remote {
    private val main = Handler(Looper.getMainLooper())
    private var gate: CommandGate? = null
    private var video = Size(0, 0)
    private var display = Size(0, 0)
    private var rotation = 0

    private val beat = object : Runnable {
        override fun run() {
            gate?.beat() ?: return
            main.postDelayed(this, 1_000)
        }
    }

    override val notice get() = if (gate?.isOpen == true) R.string.notificacao_comandos else null

    override fun opened(session: String, say: (JSONObject) -> Unit) {
        gate = CommandGate(session, SystemClock::elapsedRealtime, { UUID.randomUUID().toString() }, say, ::execute)
            .also { it.turned(video, rotation) }
        main.postDelayed(beat, 1_000)
        Mirror.changed()
    }

    override fun received(message: JSONObject) {
        if (message.opt("t") == "cmd") gate?.receive(message)
    }

    override fun turned(video: Size, display: Size, rotation: Int) {
        this.video = video
        this.display = display
        this.rotation = rotation
        gate?.turned(video, rotation)
    }

    override fun closed() {
        main.removeCallbacks(beat)
        gate?.close()
        gate = null
    }

    override fun render(place: ViewGroup, live: Boolean) {
        place.visibility = if (live && gate != null) View.VISIBLE else View.GONE
        if (place.visibility != View.VISIBLE) return
        if (place.childCount == 0) LayoutInflater.from(place.context).inflate(R.layout.comandos, place)
        val ready = ControlService.current != null
        // Serve para ligar o serviço e também para retirá-lo.
        place.findViewById<Button>(R.id.comandos_ativar)
            .setOnClickListener { it.context.startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)) }
        place.findViewById<Switch>(R.id.comandos).run {
            setOnCheckedChangeListener(null)
            isEnabled = ready
            showConsent(gate?.isOpen == true)
            setOnCheckedChangeListener { _, wanted ->
                if (wanted) gate?.open() else gate?.close()
                Mirror.changed()
            }
        }
    }

    /** A pessoa pode retirar o serviço nas configurações a qualquer momento: a autorização acaba junto. */
    fun serviceChanged() {
        if (ControlService.current == null) gate?.close()
        Mirror.changed()
    }

    private fun execute(command: Command, done: (Ack) -> Unit) {
        val service = ControlService.current
        // A transmissão pode ter terminado em outra thread entre a aprovação e este instante.
        if (service == null || Mirror.state?.phase != Phase.LIVE) return done(Ack.CANCELLED)
        service.execute(command, { x, y -> pointOnDisplay(x, y, video, display) }, done)
    }
}
