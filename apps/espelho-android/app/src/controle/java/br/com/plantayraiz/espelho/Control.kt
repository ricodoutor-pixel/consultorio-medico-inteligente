package br.com.plantayraiz.espelho

import android.content.Context
import android.content.Intent
import android.os.Handler
import android.os.HandlerThread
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
 * captura: ligar o serviço nas configurações do Android, uma vez, e permitir o mouse em cada sessão. Isso se faz junto
 * com a transmissão, num botão que diz as duas coisas, ou depois, pela chave dentro do aplicativo.
 * Quem comanda é quem usa a página: a pessoa ou um agente que ela ponha para operar o navegador. Nem daqui nem de lá dá para
 * distinguir os dois com certeza. Enviar, ligar, excluir e confirmar esperam a confirmação dela no computador ou, se ela
 * quiser garantir que nenhum agente confirme, o dedo dela no celular.
 */
object Control : Remote {
    private val main = Handler(Looper.getMainLooper())
    private var gate: CommandGate? = null

    /** Sessão em que a pessoa já permitiu o mouse ao autorizar a transmissão. */
    private var allowed: String? = null

    /** Ela saiu daqui para ligar o serviço: quando ele ligar, o aplicativo volta sozinho. */
    private var away = false
    private var video = Size(0, 0)
    private var display = Size(0, 0)
    private var rotation = 0

    private val beat = object : Runnable {
        override fun run() {
            gate?.beat() ?: return
            tellField()
            main.postDelayed(this, 1_000)
        }
    }

    /**
     * Quem lê o campo selecionado. Um aplicativo que travou ou acabou de fechar segura a resposta por até 5 segundos: na fila
     * principal, os comandos esperariam por ela até perder a validade.
     */
    private val reader by lazy { Handler(HandlerThread("campo").apply { start() }.looper) }
    private val read = Runnable {
        val field = ControlService.current?.field()
        main.post { gate?.field(field) }
    }

    /** A página mostra o que está escrito no campo selecionado, também quando a pessoa escreve pelo celular. */
    private val tell = Runnable { tellField() }
    private fun tellField() {
        if (gate?.isOpen != true) return
        // Enquanto uma leitura demora, só mais uma espera.
        reader.removeCallbacks(read)
        reader.post(read)
    }

    override val together
        get() = if (ControlService.current == null) null
        else Together(R.string.comandos_juntos, R.string.comandos_juntos_aviso, R.string.comandos_so_tela)

    override fun allow(session: String) {
        allowed = session
    }

    override val notice get() = if (gate?.isOpen == true) R.string.notificacao_comandos else null

    override fun opened(session: String, say: (JSONObject) -> Unit) {
        gate = CommandGate(session, SystemClock::elapsedRealtime, { UUID.randomUUID().toString() }, say, ::execute)
            .also { it.turned(video, rotation) }
        if (allowed == session && ControlService.current != null) {
            gate?.open()
            // A nossa tela sai da frente: o computador não pode operá-la, e o primeiro clique dele seria recusado.
            main.postDelayed({ if (gate?.isOpen == true) ControlService.current?.uncover() }, UNCOVER_MS)
        } else {
            // A página fica sabendo que este aplicativo aceita comandos e que falta a pessoa ligar a chave.
            say(JSONObject().put("t", "control").put("on", false))
        }
        allowed = null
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
        main.removeCallbacks(tell)
        close()
        gate = null
        allowed = null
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
        away = false
        // Serve para ligar o serviço e também para retirá-lo.
        place.findViewById<Button>(R.id.comandos_ativar)
            .setOnClickListener {
                away = !ready
                it.context.startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))
            }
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

    /** De fábrica, enviar, ligar, excluir e confirmar se confirmam no computador. Fica guardada a escolha que a pessoa fizer. */
    fun wantsFinger(context: Context) = choices(context).getBoolean(FINGER, false)

    private fun choices(context: Context) = context.getSharedPreferences("comandos", Context.MODE_PRIVATE)

    /** A pessoa pode retirar o serviço nas configurações a qualquer momento: a autorização acaba junto. */
    fun serviceChanged() {
        val service = ControlService.current
        if (service == null) gate?.close()
        else if (away) service.startActivity(Intent(service, MirrorActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        Mirror.changed()
    }

    private fun execute(command: Command, done: Done) {
        val service = ControlService.current
        // A transmissão pode ter terminado em outra thread entre a aprovação e este instante.
        if (service == null || Mirror.state?.phase != Phase.LIVE) return done(Ack.CANCELLED)
        service.execute(command, { x, y -> pointOnDisplay(x, y, video, display) }) { ack, question ->
            done(ack, question)
            // Escrever aparece na hora; um toque leva um instante para selecionar o campo.
            main.removeCallbacks(tell)
            main.postDelayed(tell, if (command is Command.Type || command is Command.Press) 0 else TOUCHED_MS)
        }
    }

    private const val FINGER = "dedo"
    private const val UNCOVER_MS = 1_500L
    private const val TOUCHED_MS = 400L
}
