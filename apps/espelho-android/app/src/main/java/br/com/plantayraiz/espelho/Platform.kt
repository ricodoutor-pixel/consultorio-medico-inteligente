package br.com.plantayraiz.espelho

import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.ComponentName
import android.content.Intent
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.widget.Toast
import androidx.browser.customtabs.CustomTabColorSchemeParams
import androidx.browser.customtabs.CustomTabsClient
import androidx.browser.customtabs.CustomTabsIntent
import androidx.browser.customtabs.CustomTabsService
import androidx.browser.customtabs.CustomTabsServiceConnection
import androidx.browser.customtabs.CustomTabsSession
import androidx.browser.trusted.TrustedWebActivityIntentBuilder

/**
 * Abre a plataforma em tela cheia dentro do aplicativo, com o navegador do próprio celular (Trusted Web Activity): é o
 * mesmo site e o mesmo login, e câmera e microfone das consultas continuam pedidos por ele. A barra de endereço só some
 * se o navegador confirmar em plantayraiz.com.br/.well-known/assetlinks.json que o site reconhece este aplicativo.
 */
class Platform(private val activity: Activity) {
    private val main = Handler(Looper.getMainLooper())
    private var session: CustomTabsSession? = null
    private var bound = false
    private var opening = false

    private val connection = object : CustomTabsServiceConnection() {
        override fun onCustomTabsServiceConnected(name: ComponentName, client: CustomTabsClient) {
            client.warmup(0)
            session = client.newSession(null)
            show()
        }

        override fun onServiceDisconnected(name: ComponentName) {
            session = null
        }
    }

    fun open() {
        if (opening) return
        opening = true
        if (session != null) return show()
        if (!bound) bound = browser()?.let { CustomTabsClient.bindCustomTabsService(activity, it, connection) } == true
        // Se o navegador não responder, a plataforma abre assim mesmo, com a barra de endereço.
        main.postDelayed(::show, if (bound) PATIENCE_MS else 0)
    }

    fun release() {
        main.removeCallbacksAndMessages(null)
        opening = false
        if (bound) activity.unbindService(connection)
        bound = false
    }

    private fun show() {
        if (!opening) return
        opening = false
        main.removeCallbacksAndMessages(null)
        val colors = activity.getColor(R.color.fundo).let {
            CustomTabColorSchemeParams.Builder().setToolbarColor(it).setNavigationBarColor(it).build()
        }
        try {
            session?.let { TrustedWebActivityIntentBuilder(HOME).setDefaultColorSchemeParams(colors).build(it).launchTrustedWebActivity(activity) }
                ?: CustomTabsIntent.Builder().setDefaultColorSchemeParams(colors).build().launchUrl(activity, HOME)
        } catch (_: ActivityNotFoundException) {
            Toast.makeText(activity, R.string.sem_navegador, Toast.LENGTH_LONG).show()
        }
    }

    /** Dos navegadores que abrem um site em tela cheia, o preferido da pessoa; se ele não souber, o Chrome ou outro. */
    private fun browser(): String? {
        val packages = activity.packageManager
        val service = Intent(CustomTabsService.ACTION_CUSTOM_TABS_CONNECTION).addCategory(CustomTabsService.TRUSTED_WEB_ACTIVITY_CATEGORY)
        val able = packages.queryIntentServices(service, 0).map { it.serviceInfo.packageName }
        val preferred = packages.resolveActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://")).addCategory(Intent.CATEGORY_BROWSABLE), 0)
        return listOfNotNull(preferred?.activityInfo?.packageName, "com.android.chrome").firstOrNull(able::contains) ?: able.firstOrNull()
    }

    private companion object {
        val HOME: Uri = Uri.parse("https://plantayraiz.com.br/?source=android_app")
        const val PATIENCE_MS = 3_000L
    }
}
