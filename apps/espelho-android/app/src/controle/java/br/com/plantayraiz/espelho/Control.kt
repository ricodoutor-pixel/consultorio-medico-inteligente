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

    /** Modo noite da página: a pessoa descansa e a Enfª Brisa confere as mensagens. */
    var night = false
        private set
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

    override val missing
        get() = if (ControlService.current != null) null
        else Missing(R.string.mouse_titulo, R.string.mouse_texto, R.string.mouse_aviso, R.string.mouse_ligar, R.string.mouse_pular)

    override fun turnOn(context: Context) {
        away = true
        openSettings(context)
    }

    private fun openSettings(context: Context) = context.startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))

    override val together
        get() = if (ControlService.current == null) null
        else Together(R.string.comandos_juntos, R.string.comandos_juntos_aviso, R.string.comandos_brisa_aviso)

    override fun allow(session: String) {
        allowed = session
    }

    override val notice
        get() = when {
            gate?.isOpen != true -> null
            night -> R.string.notificacao_noite
            else -> R.string.notificacao_comandos
        }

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
        night = false
        ControlService.current?.forget()
        gate?.close()
    }

    /** A pessoa tocou na tela durante a noite: a página para a Enfª Brisa, que espera ela terminar. */
    fun touched() {
        if (night) gate?.touched()
    }

    override fun render(place: ViewGroup, live: Boolean) {
        away = false
        place.visibility = if (live && gate != null) View.VISIBLE else View.GONE
        if (place.visibility != View.VISIBLE) return
        if (place.childCount == 0) LayoutInflater.from(place.context).inflate(R.layout.comandos, place)
        val ready = ControlService.current != null
        // Serve para ligar o serviço e também para retirá-lo.
        place.findViewById<Button>(R.id.comandos_ativar)
            .setOnClickListener { if (ready) openSettings(it.context) else turnOn(it.context) }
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
        if (service == null) close()
        else if (away) service.bring(Intent(service, MirrorActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) { !away }
        Mirror.changed()
    }

    private fun execute(command: Command, done: Done) {
        val service = ControlService.current
        // A transmissão pode ter terminado em outra thread entre a aprovação e este instante.
        if (service == null || Mirror.state?.phase != Phase.LIVE) return done(Ack.CANCELLED)
        when (command) {
            // Estes três não mexem na tela: a pergunta que estiver aberta continua valendo.
            is Command.Alarm -> done(if (!command.on) Ack.DONE.also { CALL.quiet(service) } else if (CALL.ring(service)) Ack.DONE else Ack.FAILED)
            is Command.Night -> {
                night = command.on
                Mirror.changed()
                done(Ack.DONE)
            }
            is Command.Look -> reader.post {
                val (ack, hidden) = service.survey(display)
                val parts = hidden.mapNotNull { partOfPicture(it.left, it.top, it.right, it.bottom, video, display) }
                main.post { done(ack, Cover(parts).takeIf { ack == Ack.DONE }) }
            }
            else -> act(service, command, done)
        }
    }

    private fun act(service: ControlService, command: Command, done: Done) =
        service.execute(command, { x, y -> pointOnDisplay(x, y, video, display) }) { ack, detail ->
            done(ack, detail)
            // Escrever aparece na hora; um toque leva um instante para selecionar o campo.
            main.removeCallbacks(tell)
            main.postDelayed(tell, if (command is Command.Type || command is Command.Press) 0 else TOUCHED_MS)
        }

    /** A Enfª Brisa chama quem cuida da conversa. */
    private val CALL = Siren("chamado", 2, R.string.chamado_canal, R.string.chamado_titulo, R.string.chamado_texto)
    private const val FINGER = "dedo"
    private const val UNCOVER_MS = 1_500L
    private const val TOUCHED_MS = 400L
}
