package br.com.plantayraiz.espelho

import android.Manifest
import android.app.Activity
import android.app.NotificationManager
import android.content.Context
import android.content.Intent
import android.location.LocationManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.text.format.DateFormat
import android.view.View
import android.widget.Button
import android.widget.TextView
import java.util.Date

/**
 * Liga e desliga a localização deste celular. Quem liga é a pessoa com ele na mão, e só para a conta que está vendo a tela dele,
 * conferida pelo número do espelhamento.
 */
class LocateActivity : Activity() {
    private val render: () -> Unit = { show() }
    private var problem: Int? = null
    private var asking = false

    /** A conta que está vendo a tela agora. */
    private val watching: Pairing? get() = Mirror.state?.takeIf { Mirror.transmitting }?.pairing

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.localizacao)
        findViewById<View>(R.id.desligar).setOnClickListener { Locate.turnOff(this) }
    }

    override fun onStart() {
        super.onStart()
        Locate.listen(render)
        Mirror.listen(render)
        LocateService.resume(this)
        show()
    }

    override fun onStop() {
        Locate.ignore(render)
        Mirror.ignore(render)
        super.onStop()
    }

    private fun show() {
        val tracker = Locate.tracker(this)
        val account = watching?.owner
        if (LocateService.allowed(this) && problem == R.string.localizacao_negada) problem = null
        when {
            asking -> screen(R.string.localizacao_ligando, getString(R.string.localizacao_texto, account ?: tracker.owner))
            tracker.on -> running(tracker)
            account != null || tracker.key != null -> screen(
                R.string.localizacao_titulo, getString(R.string.localizacao_texto, account ?: tracker.owner),
                problem ?: R.string.localizacao_guarda,
                if (problem == R.string.localizacao_negada) R.string.localizacao_ajustes to ::openSettings else R.string.localizacao_ligar to ::ask,
            )
            else -> screen(
                R.string.localizacao_titulo, getString(R.string.localizacao_primeiro), problem ?: R.string.localizacao_guarda,
                R.string.escanear to { startActivity(MirrorActivity.toScan(this)) },
            )
        }
        findViewById<View>(R.id.desligar).visibility = visibleIf(tracker.on)
    }

    private fun running(tracker: Tracker) {
        val news = if (tracker.sentAt == 0L) getString(R.string.localizacao_sem_noticia) else getString(R.string.localizacao_noticia, DateFormat.getTimeFormat(this).format(Date(tracker.sentAt)))
        val text = getString(R.string.localizacao_ligada_texto, tracker.owner, news)
        val title = R.string.localizacao_ligada_titulo
        when {
            !LocateService.allowed(this) -> screen(title, text, R.string.localizacao_negada, R.string.localizacao_ajustes to ::openSettings)
            Build.VERSION.SDK_INT >= 28 && !getSystemService(LocationManager::class.java).isLocationEnabled ->
                screen(title, text, R.string.localizacao_apagada, R.string.localizacao_acender to { startActivity(Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS)) })
            !getSystemService(NotificationManager::class.java).areNotificationsEnabled() ->
                screen(title, text, R.string.localizacao_muda, R.string.localizacao_ajustes to ::openSettings)
            XIAOMI -> screen(title, text, R.string.localizacao_dica_xiaomi, R.string.localizacao_ajustes to ::openSettings)
            else -> screen(title, text, R.string.localizacao_dica)
        }
    }

    private fun screen(title: Int, text: String, note: Int? = null, primary: Pair<Int, () -> Unit>? = null) {
        findViewById<TextView>(R.id.titulo).setText(title)
        findViewById<TextView>(R.id.texto).text = text
        findViewById<TextView>(R.id.aviso).run {
            visibility = visibleIf(note != null)
            note?.let(::setText)
        }
        findViewById<Button>(R.id.principal).run {
            visibility = visibleIf(primary != null)
            primary?.let { (label, action) ->
                setText(label)
                setOnClickListener { action() }
            }
        }
    }

    /** O Android pergunta uma coisa por vez: a localização, os passos e o aviso na barra. Sem as duas últimas, só o mapa. */
    private fun ask() = requestPermissions(
        listOfNotNull(
            Manifest.permission.ACCESS_FINE_LOCATION,
            Manifest.permission.ACCESS_COARSE_LOCATION,
            Manifest.permission.ACTIVITY_RECOGNITION.takeIf { Build.VERSION.SDK_INT >= 29 },
            Manifest.permission.POST_NOTIFICATIONS.takeIf { Build.VERSION.SDK_INT >= 33 },
        ).toTypedArray(),
        ASK,
    )

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        // Vazio: a pergunta foi interrompida, por exemplo ao girar o celular.
        if (requestCode != ASK || permissions.isEmpty()) return
        problem = if (LocateService.allowed(this)) null else R.string.localizacao_negada
        if (problem == null) turnOn() else show()
    }

    private fun turnOn() {
        val pairing = watching
        // Sem ninguém vendo a tela, religa para a conta de antes.
        if (pairing == null) {
            Locate.tracker(this).turn(true)
            return begin()
        }
        asking = true
        show()
        Locate.link(this, pairing) { error ->
            asking = false
            problem = when (error) {
                null -> null
                "too_many" -> R.string.localizacao_cheia
                "not_found", "not_paired" -> R.string.localizacao_sem_espelho
                else -> R.string.localizacao_sem_internet
            }
            begin()
        }
    }

    private fun begin() {
        LocateService.resume(this)
        show()
    }

    private fun openSettings() = startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", packageName, null)))

    private fun visibleIf(condition: Boolean) = if (condition) View.VISIBLE else View.GONE

    companion object {
        private const val ASK = 1
        /** O HyperOS e a MIUI param o serviço de quem não está nestas duas listas. */
        private val XIAOMI = Build.MANUFACTURER.equals("xiaomi", ignoreCase = true)

        fun label(context: Context) = if (Locate.tracker(context).on) R.string.localizacao_ver else R.string.localizacao_abrir
    }
}
