package br.com.plantayraiz.espelho

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.projection.MediaProjectionConfig
import android.media.projection.MediaProjectionManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.CheckBox
import android.widget.Switch
import android.widget.TextView

/**
 * Tela do espelhamento: escanear o QR Code → conferir o número → autorizar no Android → transmitindo → encerrada.
 * Nada é transmitido sem os toques da pessoa. Um endereço aberto por fora do aplicativo nem conecta: pergunta antes.
 */
class MirrorActivity : Activity() {
    private val render: () -> Unit = { show() }

    /** Toque duplo abriria dois pedidos, e recusar o segundo derrubaria a transmissão autorizada no primeiro. */
    private var asking = false

    /** Ia escanear e parou para ligar o mouse: quando ele ligar, o leitor abre sozinho. */
    private var scanning = false

    /** Preferiu seguir só com a tela. */
    private var withoutMouse = false

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.tela)
        // Com o celular deitado, os botões fixos não deixariam lugar para o texto: rolam junto com ele.
        if (resources.configuration.screenHeightDp < MIN_FIXED_DP) {
            val buttons = find<ViewGroup>(R.id.acoes)
            (buttons.parent as ViewGroup).removeView(buttons)
            find<ViewGroup>(R.id.conteudo).addView(buttons.apply { setPadding(0, 0, 0, 0) })
        }
        find<CheckBox>(R.id.manter_acesa).setOnCheckedChangeListener { _, checked -> Mirror.keepAwake = checked }
        if (savedInstanceState == null) return readLink(intent)
        scanning = savedInstanceState.getBoolean(SCANNING)
        withoutMouse = savedInstanceState.getBoolean(WITHOUT_MOUSE)
    }

    /** Girar o celular refaz a tela. Sem isto, a pergunta do mouse voltaria, e o leitor não abriria sozinho. */
    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        outState.putBoolean(SCANNING, scanning)
        outState.putBoolean(WITHOUT_MOUSE, withoutMouse)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        readLink(intent)
    }

    override fun onStart() {
        super.onStart()
        Mirror.listen(render)
        show()
    }

    override fun onStop() {
        Mirror.ignore(render)
        super.onStop()
    }

    private fun readLink(intent: Intent) {
        // Reabrir pela lista de recentes repete o endereço antigo: aquele QR Code já foi usado.
        if (intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0) return
        val link = intent.dataString
        intent.data = null
        if (link == PairingLink.SCAN) return scan()
        val code = PairingLink.codeFrom(link) ?: return
        scanning = false
        Mirror.pendingCode = code
    }

    /** Transmitindo, a tela já mostra a transmissão: para ler outro QR Code, primeiro é preciso encerrar. */
    private fun scan() {
        if (Mirror.transmitting) return
        scanning = Control.missing != null && !withoutMouse
        // Também redesenha a tela, que passa a explicar como ligar o mouse.
        Mirror.pendingCode = null
        if (!scanning) @Suppress("DEPRECATION") startActivityForResult(Intent(this, ScanActivity::class.java), SCAN)
    }

    private fun show() {
        val state = Mirror.state
        val missing = Control.missing.takeIf { (scanning || Mirror.pendingCode != null) && !withoutMouse && !Mirror.transmitting }
        if (scanning && missing == null) return scan()
        when {
            missing != null -> screen(
                title = missing.title,
                text = getString(missing.text),
                warning = missing.warning,
                primary = missing.button to { Control.turnOn(this) },
                other = missing.skip to {
                    withoutMouse = true
                    show()
                },
                secondary = R.string.cancelar to {
                    scanning = false
                    Mirror.pendingCode = null
                },
            )
            Mirror.pendingCode != null -> screen(
                title = R.string.conectar_titulo,
                text = getString(if (Mirror.transmitting) R.string.conectar_substitui else R.string.conectar_texto),
                primary = R.string.continuar to { Mirror.connect() },
                secondary = R.string.cancelar to { Mirror.pendingCode = null },
            )
            state == null -> screen(
                R.string.inicio_titulo, getString(R.string.inicio_texto),
                primary = R.string.escanear to ::scan,
            )
            else -> when (state.phase) {
                Phase.CLAIMING -> screen(
                    R.string.conectando_titulo, getString(R.string.conectando_texto),
                    secondary = R.string.cancelar to { Mirror.stop("permission_denied") },
                )
                Phase.CONFIRM -> {
                    val mouse = Control.together
                    val brisa = state.pairing?.offered.orEmpty().contains(Consent.BRISA)
                    screen(
                        title = R.string.conferir_titulo,
                        text = getString(R.string.conferir_texto, state.pairing?.owner),
                        code = state.pairing?.verifyCode,
                        warning = if (brisa) mouse?.brisaWarning ?: R.string.brisa_aviso else mouse?.warning ?: R.string.aviso_tela,
                        // Um toque só para o pacote inteiro, que o aviso logo acima diz qual é.
                        primary = (if (brisa) R.string.aceito_tudo else mouse?.button ?: R.string.transmitir) to { allow(everything = true) },
                        other = if (brisa || mouse != null) R.string.so_tela to { allow(everything = false) } else null,
                        secondary = R.string.nao_e_este to { Mirror.stop("permission_denied") },
                    )
                }
                Phase.CONNECTING -> screen(
                    R.string.conectando_titulo, getString(R.string.autorizado_texto),
                    stop = true,
                )
                Phase.LIVE -> screen(
                    R.string.ao_vivo_titulo, getString(R.string.ao_vivo_texto, state.pairing?.owner),
                    other = LocateActivity.label(this) to { startActivity(Intent(this, LocateActivity::class.java)) },
                    stop = true, consents = state.pairing?.offered.orEmpty(),
                )
                Phase.RECONNECTING -> screen(
                    R.string.reconectando_titulo, getString(R.string.reconectando_texto),
                    stop = true,
                )
                Phase.ENDED -> screen(
                    endTitle(state.endReason), getString(R.string.de_novo, getString(endText(state.endReason))),
                    primary = R.string.escanear to ::scan,
                )
            }
        }
        Control.render(find(R.id.comandos_lugar), live = Mirror.pendingCode == null && state?.phase == Phase.LIVE)
    }

    private fun screen(
        title: Int,
        text: String,
        code: String? = null,
        warning: Int? = null,
        primary: Pair<Int, () -> Unit>? = null,
        other: Pair<Int, () -> Unit>? = null,
        secondary: Pair<Int, () -> Unit>? = null,
        stop: Boolean = false,
        consents: Set<Consent> = emptySet(),
    ) {
        // Com o número na tela, o desenho dá lugar ao botão de autorizar, que precisa aparecer sem rolar.
        find<View>(R.id.icone).visibility = visibleIf(code == null)
        find<TextView>(R.id.titulo).setText(title)
        find<TextView>(R.id.texto).text = text
        find<TextView>(R.id.numero).run {
            visibility = visibleIf(code != null)
            this.text = code
            // Lido número por número pelo leitor de tela.
            contentDescription = code?.toList()?.joinToString(" ")
        }
        find<TextView>(R.id.aviso).run {
            visibility = visibleIf(warning != null)
            warning?.let(::setText)
        }
        find<CheckBox>(R.id.manter_acesa).run {
            visibility = visibleIf(code != null)
            isChecked = Mirror.keepAwake
        }
        CONSENTS.forEach { (to, block, key) ->
            find<View>(block).visibility = visibleIf(to in consents)
            find<Switch>(key).run {
                setOnCheckedChangeListener(null)
                showConsent(Mirror.state?.allowed.orEmpty().contains(to))
                setOnCheckedChangeListener { _, wanted -> Mirror.consent(to, wanted) }
            }
        }
        button(R.id.principal, primary)
        button(R.id.outro, other)
        button(R.id.encerrar, if (stop) R.string.encerrar to { Mirror.stop("phone_stopped") } else null)
        button(R.id.secundario, secondary)
    }

    private fun button(id: Int, action: Pair<Int, () -> Unit>?) = find<Button>(id).run {
        visibility = visibleIf(action != null)
        if (action != null) {
            setText(action.first)
            setOnClickListener { action.second() }
        }
    }

    private fun endTitle(reason: String) = when (reason) {
        "qr_invalid" -> R.string.fim_qr_titulo
        "offline", "unavailable" -> R.string.fim_nao_conectou_titulo
        else -> R.string.fim_titulo
    }

    private fun endText(reason: String) = when (reason) {
        "phone_stopped" -> R.string.fim_celular
        "computer_stopped" -> R.string.fim_computador
        "replaced" -> R.string.fim_outro_qr
        "signed_out" -> R.string.fim_saiu_da_conta
        "permission_denied" -> R.string.fim_nao_autorizado
        "capture_revoked" -> R.string.fim_android
        "screen_off" -> R.string.fim_tela_apagada
        "time_limit" -> R.string.fim_limite
        "qr_invalid" -> R.string.fim_qr
        "no_route" -> R.string.fim_sem_caminho
        "offline" -> R.string.fim_sem_internet
        "unavailable" -> R.string.fim_indisponivel
        "phone_error" -> R.string.fim_erro
        else -> R.string.fim_conexao
    }

    /** [everything]: tudo que o aviso diz, e não só mostrar a tela. */
    private fun allow(everything: Boolean) {
        if (asking) return
        asking = true
        val pairing = Mirror.state?.pairing
        if (everything && pairing != null && Control.together != null) Control.allow(pairing.session)
        Mirror.withBrisa = everything && pairing?.offered.orEmpty().contains(Consent.BRISA)
        askNotifications()
    }

    /** A notificação é o jeito mais rápido de encerrar; recusar não impede de transmitir, e não se pergunta de novo. */
    private fun askNotifications() {
        val permission = Manifest.permission.POST_NOTIFICATIONS
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(permission) != PackageManager.PERMISSION_GRANTED &&
            !shouldShowRequestPermissionRationale(permission)
        ) {
            requestPermissions(arrayOf(permission), ASK_NOTIFICATIONS)
        } else {
            askCapture()
        }
    }

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == ASK_NOTIFICATIONS) askCapture()
    }

    /** Quem autoriza é o Android, na janela dele, e a cada transmissão. */
    private fun askCapture() {
        if (Mirror.state?.phase != Phase.CONFIRM) {
            asking = false
            return
        }
        val manager = getSystemService(MediaProjectionManager::class.java)
        val request = if (Build.VERSION.SDK_INT >= 34) {
            // Tela inteira: sem isto, o Android 14+ oferece também "um único aplicativo".
            manager.createScreenCaptureIntent(MediaProjectionConfig.createConfigForDefaultDisplay())
        } else {
            manager.createScreenCaptureIntent()
        }
        @Suppress("DEPRECATION") startActivityForResult(request, ASK_CAPTURE)
    }

    @Deprecated("Usado para não depender do AndroidX só por esta chamada.")
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        if (requestCode == SCAN) {
            Mirror.pendingCode = data?.getStringExtra(ScanActivity.CODE) ?: return
            // A própria pessoa apontou a câmera para o computador: não há o que perguntar antes de conectar.
            return Mirror.connect()
        }
        if (requestCode != ASK_CAPTURE) return
        asking = false
        when {
            resultCode != RESULT_OK || data == null -> Mirror.stop("permission_denied")
            Mirror.state?.phase == Phase.CONFIRM -> MirrorService.start(this, data)
        }
    }

    private fun <T : View> find(id: Int): T = findViewById(id)

    private fun visibleIf(condition: Boolean) = if (condition) View.VISIBLE else View.GONE

    companion object {
        private const val ASK_NOTIFICATIONS = 1
        private const val ASK_CAPTURE = 2
        private const val SCAN = 3
        private const val SCANNING = "escaneando"
        private const val WITHOUT_MOUSE = "sem_mouse"
        private const val MIN_FIXED_DP = 480
        private val CONSENTS = listOf(
            Triple(Consent.BRISA, R.id.brisa_bloco, R.id.brisa),
            Triple(Consent.CLAUDE, R.id.claude_bloco, R.id.claude),
        )

        fun toScan(context: Context): Intent = Intent(context, MirrorActivity::class.java).setData(Uri.parse(PairingLink.SCAN))
    }
}

/** Com outra janela por cima, o toque só vale para retirar: ninguém autoriza sem ver, e nada impede de voltar atrás. */
fun Switch.showConsent(granted: Boolean) {
    isChecked = granted
    filterTouchesWhenObscured = !granted
}
