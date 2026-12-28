package br.com.plantayraiz.espelho

import android.app.KeyguardManager
import android.content.Context
import android.content.Intent
import android.graphics.Point
import android.hardware.display.DisplayManager
import android.media.projection.MediaProjection
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.view.Display
import org.json.JSONException
import org.json.JSONObject
import org.webrtc.AddIceObserver
import org.webrtc.CapturerObserver
import org.webrtc.DataChannel
import org.webrtc.DefaultVideoDecoderFactory
import org.webrtc.DefaultVideoEncoderFactory
import org.webrtc.EglBase
import org.webrtc.IceCandidate
import org.webrtc.MediaStream
import org.webrtc.PeerConnection
import org.webrtc.PeerConnectionFactory
import org.webrtc.RtpParameters
import org.webrtc.RtpTransceiver
import org.webrtc.ScreenCapturerAndroid
import org.webrtc.SdpObserver
import org.webrtc.SessionDescription
import org.webrtc.SurfaceTextureHelper
import org.webrtc.VideoFrame
import org.webrtc.VideoSource
import org.webrtc.VideoTrack
import java.nio.ByteBuffer

/**
 * Captura a tela autorizada (MediaProjection) e a envia por WebRTC direto ao navegador do computador.
 * Só existe faixa de vídeo: não há áudio. Janelas protegidas (FLAG_SECURE) saem pretas, como o Android determina.
 *
 * Avisos do WebRTC e da captura chegam em threads deles e seguem sempre para a principal: responder na própria
 * thread travaria, porque close() espera justamente por ela.
 */
class ScreenPeer(private val context: Context, private val permission: Intent) : Peer {
    private val main = Handler(Looper.getMainLooper())
    private val displays = context.getSystemService(DisplayManager::class.java)

    @Volatile private var closed = false
    @Volatile private var events: Peer.Events? = null
    @Volatile private var helper: SurfaceTextureHelper? = null
    @Volatile private var lastFrameAt = 0L
    private var size = Size(0, 0)
    private var egl: EglBase? = null
    private var factory: PeerConnectionFactory? = null
    private var connection: PeerConnection? = null
    private var channel: DataChannel? = null
    private var source: VideoSource? = null
    private var track: VideoTrack? = null
    private var capturer: ScreenCapturerAndroid? = null

    private val rotation = object : DisplayManager.DisplayListener {
        override fun onDisplayAdded(displayId: Int) = Unit
        override fun onDisplayRemoved(displayId: Int) = Unit
        override fun onDisplayChanged(displayId: Int) {
            if (displayId == Display.DEFAULT_DISPLAY) followDisplay()
        }
    }

    /** O Android só entrega quadros quando a tela muda. Repetir o último mantém a imagem nítida e recupera perdas. */
    private val repeatLastFrame = object : Runnable {
        override fun run() {
            val helper = helper ?: return
            if (lastFrameAt > 0 && SystemClock.elapsedRealtime() - lastFrameAt >= STILL_FRAME_MS) helper.forceFrame()
            helper.handler.postDelayed(this, STILL_FRAME_MS / 2)
        }
    }

    /**
     * O Android 14 às vezes cria o monitor da captura e só começa a gravar nele quando algo muda: com a tela parada,
     * nenhum quadro sairia. Enquanto o primeiro não vem, o tamanho muda de leve e volta; se nem assim vier, encerra.
     */
    private val awaitFirstFrame = object : Runnable {
        private var pushes = 0
        override fun run() {
            // Já veio: confere o tamanho, que pode ter ficado no meio de um empurrão.
            if (closed || lastFrameAt > 0) return followDisplay()
            if (pushes == MAX_PUSHES) return report { onFailure() }
            push(away = pushes++ % 2 == 0)
            main.postDelayed(this, PUSH_EVERY_MS)
        }
    }

    @Synchronized
    override fun start(ice: List<IceServerInfo>, events: Peer.Events) {
        if (closed) return
        this.events = events
        initialize(context)
        val egl = EglBase.create().also { egl = it }
        val factory = PeerConnectionFactory.builder()
            .setVideoEncoderFactory(DefaultVideoEncoderFactory(egl.eglBaseContext, true, true))
            .setVideoDecoderFactory(DefaultVideoDecoderFactory(egl.eglBaseContext))
            .createPeerConnectionFactory()
            .also { factory = it }

        val servers = ice.map { server ->
            PeerConnection.IceServer.builder(server.urls)
                .setUsername(server.username.orEmpty())
                .setPassword(server.credential.orEmpty())
                .createIceServer()
        }
        val config = PeerConnection.RTCConfiguration(servers).apply {
            sdpSemantics = PeerConnection.SdpSemantics.UNIFIED_PLAN
            bundlePolicy = PeerConnection.BundlePolicy.MAXBUNDLE
            // Continua procurando caminhos: trocar do Wi-Fi para o 4G não derruba a transmissão.
            continualGatheringPolicy = PeerConnection.ContinualGatheringPolicy.GATHER_CONTINUALLY
        }
        val connection = checkNotNull(factory.createPeerConnection(config, observer)).also { connection = it }
        channel = connection.createDataChannel("espelho", DataChannel.Init()).also { it.registerObserver(messages(it)) }

        val source = factory.createVideoSource(true).also { source = it }
        val track = factory.createVideoTrack("tela", source).also { track = it }
        val sender = connection.addTransceiver(
            track,
            RtpTransceiver.RtpTransceiverInit(RtpTransceiver.RtpTransceiverDirection.SEND_ONLY, listOf("tela")),
        ).sender
        sender.parameters = sender.parameters.apply {
            // Texto legível vale mais que fluidez: com rede ruim, cai a taxa de quadros e não a resolução.
            degradationPreference = RtpParameters.DegradationPreference.MAINTAIN_RESOLUTION
            encodings.forEach {
                it.maxBitrateBps = MAX_BITRATE_BPS
                it.maxFramerate = MAX_FRAMERATE
            }
        }

        displays.registerDisplayListener(rotation, main)
        size = videoSize(displaySize())
        val helper = SurfaceTextureHelper.create("espelho-captura", egl.eglBaseContext).also { helper = it }
        capturer = ScreenCapturerAndroid(permission, revocation).also {
            it.initialize(helper, context, FreshFrames(source.capturerObserver))
            it.startCapture(size.width, size.height, MAX_FRAMERATE)
        }
        helper.handler.postDelayed(repeatLastFrame, STILL_FRAME_MS)
        main.post(::followDisplay)
        main.postDelayed(awaitFirstFrame, FIRST_FRAME_MS)
        offer(connection)
    }

    @Synchronized
    override fun acceptAnswer(sdp: String) {
        if (closed) return
        connection?.setRemoteDescription(
            Described({}, { report { onFailure() } }),
            SessionDescription(SessionDescription.Type.ANSWER, sdp),
        )
    }

    @Synchronized
    override fun addCandidates(candidates: List<Candidate>) {
        if (closed) return
        candidates.forEach { connection?.addIceCandidate(IceCandidate(it.mid, it.line, it.sdp), IgnoredIce) }
    }

    @Synchronized
    override fun restart() {
        if (closed) return
        val connection = connection ?: return
        connection.restartIce()
        offer(connection)
    }

    @Synchronized
    override fun close(reason: String) {
        if (closed) return
        closed = true
        displays.unregisterDisplayListener(rotation)
        helper?.handler?.removeCallbacks(repeatLastFrame)
        // Primeiro a captura: a partir daqui nenhum quadro novo sai do aparelho.
        capturer?.stopCapture()
        main.post(Control::closed)
        say(JSONObject().put("t", "bye").put("reason", reason))
        // Um instante para o aviso sair; depois, tudo é liberado.
        main.postDelayed(::release, GOODBYE_MS)
    }

    private fun say(message: JSONObject) {
        channel?.takeIf { it.state() == DataChannel.State.OPEN }
            ?.send(DataChannel.Buffer(ByteBuffer.wrap(message.toString().toByteArray()), false))
    }

    private fun release() {
        channel?.unregisterObserver()
        channel?.dispose()
        connection?.dispose()
        capturer?.dispose()
        track?.dispose()
        source?.dispose()
        helper?.dispose()
        factory?.dispose()
        egl?.release()
    }

    private fun offer(connection: PeerConnection) = connection.setLocalDescription(
        Described({ connection.localDescription?.let { events?.onOffer(it.description) } }, { report { onFailure() } }),
    )

    private fun report(event: Peer.Events.() -> Unit) = onMain { events?.event() }

    private fun onMain(task: () -> Unit) {
        main.post { if (!closed) task() }
    }

    @Synchronized
    private fun followDisplay() {
        if (closed || capturer == null) return
        val display = displaySize()
        resize(videoSize(display))
        Control.turned(size, display, displays.getDisplay(Display.DEFAULT_DISPLAY).rotation)
    }

    @Synchronized
    private fun push(away: Boolean) {
        if (closed) return
        val right = videoSize(displaySize())
        resize(if (away) Size(right.width, right.height - 16) else right)
    }

    private fun resize(next: Size) {
        if (next == size) return
        size = next
        capturer?.changeCaptureFormat(next.width, next.height, MAX_FRAMERATE)
    }

    @Suppress("DEPRECATION") // Única medida da tela inteira que funciona fora de uma Activity em todas as versões.
    private fun displaySize(): Size {
        val point = Point()
        displays.getDisplay(Display.DEFAULT_DISPLAY).getRealSize(point)
        return Size(point.x, point.y)
    }

    private val observer = object : PeerConnection.Observer {
        override fun onIceCandidate(candidate: IceCandidate) {
            events?.onCandidate(Candidate(candidate.sdp, candidate.sdpMid, candidate.sdpMLineIndex))
        }

        override fun onConnectionChange(state: PeerConnection.PeerConnectionState) = when (state) {
            PeerConnection.PeerConnectionState.CONNECTED -> report { onConnected() }
            PeerConnection.PeerConnectionState.DISCONNECTED,
            PeerConnection.PeerConnectionState.FAILED -> report { onInterrupted() }
            else -> Unit
        }

        override fun onSignalingChange(state: PeerConnection.SignalingState) = Unit
        override fun onIceConnectionChange(state: PeerConnection.IceConnectionState) = Unit
        override fun onIceConnectionReceivingChange(receiving: Boolean) = Unit
        override fun onIceGatheringChange(state: PeerConnection.IceGatheringState) = Unit
        override fun onIceCandidatesRemoved(candidates: Array<out IceCandidate>) = Unit
        override fun onAddStream(stream: MediaStream) = Unit
        override fun onRemoveStream(stream: MediaStream) = Unit
        override fun onDataChannel(channel: DataChannel) = Unit
        override fun onRenegotiationNeeded() = Unit
    }

    /** Canal cifrado direto com a página: avisa o encerramento na hora, sem esperar a consulta ao servidor. */
    private fun messages(channel: DataChannel) = object : DataChannel.Observer {
        override fun onBufferedAmountChange(previous: Long) = Unit

        override fun onStateChange() = when (channel.state()) {
            DataChannel.State.OPEN -> onMain {
                Mirror.state?.pairing?.let { Control.opened(it.session, ::say) }
            }
            // Fecha quando a página é fechada; oscilação de rede não fecha o canal.
            DataChannel.State.CLOSED -> report { onComputerLeft("") }
            else -> Unit
        }

        override fun onMessage(buffer: DataChannel.Buffer) {
            if (buffer.binary || buffer.data.remaining() > MAX_MESSAGE_BYTES) return
            val text = ByteArray(buffer.data.remaining()).also { buffer.data.get(it) }.decodeToString()
            val message = try { JSONObject(text) } catch (_: JSONException) { return }
            if (message.optString("t") == "bye") report { onComputerLeft(message.optString("reason")) } else onMain { Control.received(message) }
        }
    }

    private val revocation = object : MediaProjection.Callback() {
        // O próprio sistema encerrou: aviso da barra de status, tela bloqueada ou outra captura iniciada.
        override fun onStop() {
            val screenOff = !context.getSystemService(PowerManager::class.java).isInteractive ||
                context.getSystemService(KeyguardManager::class.java).isKeyguardLocked
            report { onCaptureRevoked(screenOff) }
        }

        override fun onCapturedContentResize(width: Int, height: Int) {
            main.post(::followDisplay)
        }
    }

    /** Renova a hora do quadro: um quadro repetido com a hora antiga seria descartado pelo codificador. */
    private inner class FreshFrames(private val target: CapturerObserver) : CapturerObserver {
        override fun onCapturerStarted(success: Boolean) = target.onCapturerStarted(success)
        override fun onCapturerStopped() = target.onCapturerStopped()
        override fun onFrameCaptured(frame: VideoFrame) {
            lastFrameAt = SystemClock.elapsedRealtime()
            target.onFrameCaptured(VideoFrame(frame.buffer, frame.rotation, System.nanoTime()))
        }
    }

    private class Described(private val done: () -> Unit, private val failed: () -> Unit) : SdpObserver {
        override fun onCreateSuccess(description: SessionDescription) = Unit
        override fun onSetSuccess() = done()
        override fun onCreateFailure(error: String?) = failed()
        override fun onSetFailure(error: String?) = failed()
    }

    private object IgnoredIce : AddIceObserver {
        override fun onAddSuccess() = Unit
        override fun onAddFailure(error: String?) = Unit
    }

    private companion object {
        const val MAX_BITRATE_BPS = 2_500_000
        const val MAX_FRAMERATE = 20
        const val STILL_FRAME_MS = 1_000L
        const val FIRST_FRAME_MS = 1_000L
        const val PUSH_EVERY_MS = 700L
        const val MAX_PUSHES = 10
        const val GOODBYE_MS = 300L
        const val MAX_MESSAGE_BYTES = 4_096
        var ready = false

        @Synchronized
        fun initialize(context: Context) {
            if (ready) return
            PeerConnectionFactory.initialize(
                PeerConnectionFactory.InitializationOptions.builder(context.applicationContext).createInitializationOptions(),
            )
            ready = true
        }
    }
}
