package br.com.plantayraiz.espelho

import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit

/** A sessão atual do aplicativo: no máximo uma, e só na memória. Tudo aqui é chamado da thread principal. */
object Mirror {
    private val main = Handler(Looper.getMainLooper())
    private val server by lazy { SupabaseMirrorServer(Supabase.official) }
    private val background = Executors.newSingleThreadExecutor()
    private val loop = object : Loop {
        private val executor = Executors.newSingleThreadScheduledExecutor()
        override fun now() = SystemClock.elapsedRealtime()
        override fun post(delayMs: Long, task: () -> Unit) {
            executor.schedule(task, delayMs, TimeUnit.MILLISECONDS)
        }
    }
    private val listeners = LinkedHashSet<() -> Unit>()
    private var core: MirrorCore? = null

    /** Código lido do QR, ainda sem confirmação da pessoa. */
    var pendingCode: String? = null
        set(value) {
            field = value
            changed()
        }

    /** A pessoa pode desmarcar. Aí a tela apaga normalmente e a transmissão termina, muitas vezes em menos de um minuto. */
    var keepAwake = true

    /** Ela aceitou tudo, e não só mostrar a tela: a Enfª Brisa começa junto com a transmissão. */
    var withBrisa = false

    val state: MirrorState? get() = core?.state

    val transmitting get() = when (state?.phase) {
        Phase.CONNECTING, Phase.LIVE, Phase.RECONNECTING -> true
        else -> false
    }

    /** Consome o código pendente, depois do toque em "Continuar". Uma transmissão anterior é encerrada antes. */
    fun connect() {
        val code = pendingCode ?: return
        stop("phone_stopped")
        val next = MirrorCore(server, loop, { background.execute(it) }) { main.post(::changed) }
        core = next
        withBrisa = false
        pendingCode = null
        next.claim(code)
        watch(next)
    }

    fun start(peer: Peer) {
        val core = core ?: return peer.close("phone_stopped")
        core.start(peer)
        // Só agora: quem recusa a captura do Android não autorizou nada.
        if (withBrisa) core.consent(Consent.BRISA, true)
    }

    fun stop(reason: String) {
        core?.finish(reason)
    }

    fun consent(to: Consent, granted: Boolean) {
        core?.consent(to, granted)
    }

    fun listen(listener: () -> Unit) {
        listeners += listener
    }

    fun ignore(listener: () -> Unit) {
        listeners -= listener
    }

    /** Redesenha a tela do aplicativo e a notificação. */
    fun changed() = listeners.toList().forEach { it() }

    private fun watch(target: MirrorCore) {
        main.postDelayed({
            if (target.state.phase != Phase.ENDED) {
                target.watch()
                watch(target)
            }
        }, 1_000)
    }
}
