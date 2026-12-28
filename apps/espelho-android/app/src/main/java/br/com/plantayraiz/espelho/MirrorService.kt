package br.com.plantayraiz.espelho

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.ServiceInfo
import android.graphics.drawable.Icon
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager

/** Mantém a transmissão enquanto a pessoa usa outros aplicativos, sempre com a notificação e o botão "Encerrar". */
class MirrorService : Service() {
    private val onChange: () -> Unit = { refresh() }
    private val main = Handler(Looper.getMainLooper())
    private var awake: PowerManager.WakeLock? = null

    /**
     * O pedido de tela acesa é repetido durante toda a transmissão. O HyperOS da Xiaomi o solta por conta própria depois
     * de algum tempo sem toques, a tela apaga em seguida e o Android encerra a captura.
     */
    private val insist = object : Runnable {
        override fun run() {
            awake?.acquire(3 * INSIST_MS) ?: return
            main.postDelayed(this, INSIST_MS)
        }
    }

    // Mesma regra em todas as versões: o Android 15 em diante já encerra a captura quando o aparelho bloqueia.
    private val screenOff = object : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) = Mirror.stop("screen_off")
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        val channel = NotificationChannel(CHANNEL, getString(R.string.canal), NotificationManager.IMPORTANCE_LOW)
        getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
        registerReceiver(screenOff, IntentFilter(Intent.ACTION_SCREEN_OFF))
        Mirror.listen(onChange)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_START -> begin(intent)
            ACTION_STOP -> Mirror.stop("phone_stopped")
        }
        if (!Mirror.transmitting) leave()
        return START_NOT_STICKY
    }

    private fun begin(intent: Intent) {
        val permission = if (Build.VERSION.SDK_INT >= 33) {
            intent.getParcelableExtra(EXTRA_PERMISSION, Intent::class.java)
        } else {
            @Suppress("DEPRECATION") intent.getParcelableExtra(EXTRA_PERMISSION)
        }
        try {
            // O Android só entrega a captura com o serviço já em primeiro plano, e exige isto em poucos segundos.
            if (Build.VERSION.SDK_INT >= 29) {
                startForeground(NOTIFICATION, notification(), ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION)
            } else {
                startForeground(NOTIFICATION, notification())
            }
        } catch (_: RuntimeException) {
            return Mirror.stop("phone_error")
        }
        if (permission == null) return Mirror.stop("phone_error")
        if (Mirror.keepAwake) keepScreenOn()
        Mirror.start(ScreenPeer(this, permission))
    }

    @Suppress("DEPRECATION") // Fora da tela do aplicativo não há outro meio de manter a tela acesa.
    private fun keepScreenOn() {
        letScreenSleep()
        awake = getSystemService(PowerManager::class.java)
            .newWakeLock(PowerManager.SCREEN_DIM_WAKE_LOCK, "espelho:tela-acesa")
            .apply { setReferenceCounted(false) }
        insist.run()
    }

    private fun letScreenSleep() {
        main.removeCallbacks(insist)
        awake?.takeIf { it.isHeld }?.release()
        awake = null
    }

    private fun refresh() {
        if (Mirror.transmitting) {
            getSystemService(NotificationManager::class.java).notify(NOTIFICATION, notification())
        } else {
            leave()
        }
    }

    private fun leave() {
        letScreenSleep()
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    private fun notification(): Notification {
        val open = PendingIntent.getActivity(
            this, 1, Intent(this, MirrorActivity::class.java), PendingIntent.FLAG_IMMUTABLE,
        )
        val stop = PendingIntent.getService(
            this, 2, Intent(this, MirrorService::class.java).setAction(ACTION_STOP), PendingIntent.FLAG_IMMUTABLE,
        )
        val text = when (Mirror.state?.phase) {
            Phase.LIVE -> Control.notice ?: R.string.notificacao_ao_vivo
            Phase.RECONNECTING -> R.string.notificacao_reconectando
            else -> R.string.notificacao_conectando
        }
        return Notification.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_espelho)
            .setContentTitle(getString(R.string.notificacao_titulo))
            .setContentText(getString(text))
            .setContentIntent(open)
            .setOngoing(true)
            // O aviso colorido de um serviço em primeiro plano fica acima dos outros, já aberto: “Encerrar” está à mão.
            .setColor(getColor(R.color.marca))
            .setColorized(true)
            .setOnlyAlertOnce(true)
            .setCategory(Notification.CATEGORY_SERVICE)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .addAction(Notification.Action.Builder(Icon.createWithResource(this, R.drawable.ic_espelho), getString(R.string.encerrar), stop).build())
            .apply { if (Build.VERSION.SDK_INT >= 31) setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE) }
            .build()
    }

    /** Fechar o aplicativo na lista de recentes também encerra. */
    override fun onTaskRemoved(rootIntent: Intent?) = Mirror.stop("phone_stopped")

    override fun onDestroy() {
        Mirror.ignore(onChange)
        unregisterReceiver(screenOff)
        letScreenSleep()
        // Se o sistema derrubar o serviço, a captura não pode continuar sem ele.
        if (Mirror.transmitting) Mirror.stop("phone_error")
    }

    companion object {
        private const val CHANNEL = "transmissao"
        private const val NOTIFICATION = 1
        private const val ACTION_START = "br.com.plantayraiz.espelho.INICIAR"
        private const val ACTION_STOP = "br.com.plantayraiz.espelho.ENCERRAR"
        private const val EXTRA_PERMISSION = "permissao"
        private const val INSIST_MS = 10_000L

        /** [permission] é a resposta do Android ao pedido de captura e vale para uma única transmissão. */
        fun start(context: Context, permission: Intent) {
            context.startForegroundService(
                Intent(context, MirrorService::class.java).setAction(ACTION_START).putExtra(EXTRA_PERMISSION, permission),
            )
        }
    }
}
