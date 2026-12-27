package br.com.plantayraiz.espelho

import android.content.Context
import android.content.Intent
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.provider.Settings
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.CheckBox
import android.widget.Switch
import org.json.JSONObject
import java.util.UUID

/**
 * Comandos do computador, só na versão instalada por cabo. Duas autorizações da pessoa, ambas no celular e separadas da
 * transmissão: ligar o serviço nas configurações do Android e, a cada sessão, a chave dentro do aplicativo.
 * Quem comanda é quem usa a página: a pessoa ou um agente que ela ponha para operar o navegador. Daqui não dá para
 * distinguir os dois, e por isso enviar, ligar, excluir e confirmar esperam o dedo dela, a menos que ela o dispense.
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
        // A página fica sabendo que este aplicativo aceita comandos e que falta a pessoa ligar a chave.
        say(JSONObject().put("t", "control").put("on", false))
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
        ControlService.current?.forget()
        gate?.turned(video, rotation)
    }

    override fun closed() {
        main.removeCallbacks(beat)
        close()
        gate = null
    }

    private fun close() {
        ControlService.current?.forget()
        gate?.close()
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
                if (wanted) gate?.open() else close()
                Mirror.changed()
            }
        }
        place.findViewById<CheckBox>(R.id.comandos_dedo).run {
            setOnCheckedChangeListener(null)
            isChecked = wantsFinger(context)
            setOnCheckedChangeListener { _, wanted -> choices(context).edit().putBoolean(FINGER, wanted).apply() }
        }
    }

    /** Enviar, ligar, excluir e confirmar esperam o dedo da pessoa. É a escolha de fábrica, e fica guardada a que ela fizer. */
    fun wantsFinger(context: Context) = choices(context).getBoolean(FINGER, true)

    private fun choices(context: Context) = context.getSharedPreferences("comandos", Context.MODE_PRIVATE)

    /** A pessoa pode retirar o serviço nas configurações a qualquer momento: a autorização acaba junto. */
    fun serviceChanged() {
        if (ControlService.current == null) gate?.close()
        Mirror.changed()
    }

    private fun execute(command: Command, done: Done) {
        val service = ControlService.current
        // A transmissão pode ter terminado em outra thread entre a aprovação e este instante.
        if (service == null || Mirror.state?.phase != Phase.LIVE) return done(Ack.CANCELLED)
        service.execute(command, { x, y -> pointOnDisplay(x, y, video, display) }, done)
    }

    private const val FINGER = "dedo"
}
