package br.com.plantayraiz.espelho

import android.Manifest
import android.annotation.SuppressLint
import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.location.LocationRequest
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import java.time.LocalDate

/**
 * Manda a localização enquanto a pessoa a mantém ligada, sempre com o aviso na barra. O Android só entrega a posição a quem
 * começou com o aplicativo aberto: depois de reiniciar o celular, ou se ele parar o aplicativo, a pessoa religa com um toque.
 */
class LocateService : Service(), LocationListener, SensorEventListener {
    private val tracker by lazy { Locate.tracker(this) }
    private val main = Handler(Looper.getMainLooper())
    private val awake by lazy {
        getSystemService(PowerManager::class.java).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "espelho:localizacao").apply { setReferenceCounted(false) }
    }
    private val next = Runnable { beat() }
    private var fast: Boolean? = null
    private var failures = 0

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        running = this
        channel(this)
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        val shown = visible()
        if (!tracker.on || !shown || intent == null) {
            // Sem [intent], foi o Android que religou o serviço sozinho, e assim ele não recebe a posição.
            if (tracker.on) remind(this)
            stopSelf()
            return START_NOT_STICKY
        }
        getSystemService(NotificationManager::class.java).cancel(REMINDER)
        if (fast == null) {
            pace(false)
            val sensors = getSystemService(SensorManager::class.java)
            for (type in listOf(Sensor.TYPE_STEP_COUNTER, Sensor.TYPE_PRESSURE)) {
                sensors.getDefaultSensor(type)?.let { sensors.registerListener(this, it, SAMPLE_US, BATCH_US) }
            }
        }
        beat()
        return START_STICKY
    }

    private fun visible() = try {
        val note = Notification.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_espelho)
            .setContentTitle(getString(R.string.localizacao_ligada_titulo))
            .setContentText(getString(R.string.localizacao_aviso, tracker.owner))
            .setContentIntent(open(this))
            .setOngoing(true)
            .setColor(getColor(R.color.marca))
            .setCategory(Notification.CATEGORY_SERVICE)
            // Quem acha o celular bloqueado não vê o aviso, e para desligar precisa desbloquear.
            .setVisibility(Notification.VISIBILITY_SECRET)
            .build()
        if (Build.VERSION.SDK_INT >= 29) startForeground(NOTIFICATION, note, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION) else startForeground(NOTIFICATION, note)
        true
    } catch (_: RuntimeException) {
        false
    }

    /** Dá notícia agora e marca a próxima. O despertador do Android funciona até com o celular parado há horas. */
    fun beat() {
        val quick = fast == true
        awake.acquire(if (quick) 6 * FAST_MS else SEND_MS)
        main.removeCallbacks(next)
        if (quick) main.postDelayed(next, FAST_MS)
        getSystemService(AlarmManager::class.java)
            .setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, SystemClock.elapsedRealtime() + CALM_BEAT_MS, alarm())
        Locate.send(this) { answer ->
            if (running !== this) return@send
            if (!tracker.on) return@send stopSelf()
            if (answer?.ring == true) CALL.ring(this)
            failures = if (answer == null) failures + 1 else 0
            // Sem internet, insistir a cada 10 segundos só gastaria a bateria.
            val quicker = tracker.watched && failures < 3
            if (quicker != fast) pace(quicker)
            when {
                answer?.more == true -> beat()
                fast == true -> if (!quick) main.postDelayed(next, FAST_MS)
                else -> awake.release()
            }
        }
    }

    /** Com o mapa aberto, o satélite e a cada 10 segundos; sem ninguém olhando, o que gasta menos bateria, a cada 3 minutos. */
    @SuppressLint("MissingPermission") // Conferida em [allowed]; retirada no meio, vira a exceção abaixo.
    private fun pace(quick: Boolean) {
        fast = quick
        val manager = getSystemService(LocationManager::class.java)
        val every = if (quick) FAST_MS else CALM_MS
        try {
            manager.removeUpdates(this)
            if (Build.VERSION.SDK_INT >= 31 && manager.hasProvider(LocationManager.FUSED_PROVIDER)) {
                val quality = if (quick) LocationRequest.QUALITY_HIGH_ACCURACY else LocationRequest.QUALITY_BALANCED_POWER_ACCURACY
                manager.requestLocationUpdates(LocationManager.FUSED_PROVIDER, LocationRequest.Builder(every).setQuality(quality).build(), mainExecutor, this)
            } else {
                val there = manager.allProviders
                val network = LocationManager.NETWORK_PROVIDER.takeIf(there::contains)
                val satellite = LocationManager.GPS_PROVIDER.takeIf(there::contains)
                for (provider in if (quick) listOfNotNull(satellite, network) else listOfNotNull(network ?: satellite)) {
                    manager.requestLocationUpdates(provider, every, 0f, this)
                }
            }
        } catch (_: SecurityException) {
            // A permissão foi retirada: as notícias continuam, sem posição nova, e a tela do aplicativo explica.
        }
    }

    override fun onLocationChanged(location: Location) {
        tracker.add(Place(location.time, location.latitude, location.longitude, if (location.hasAccuracy()) location.accuracy else UNKNOWN_M))
        if (fast == false) beat()
    }

    override fun onSensorChanged(event: SensorEvent) {
        val at = event.timestamp / 1_000_000
        val today = LocalDate.now().toString()
        when (event.sensor.type) {
            Sensor.TYPE_STEP_COUNTER -> tracker.walk.stepped(event.values[0].toLong(), at, today)
            Sensor.TYPE_PRESSURE -> tracker.walk.pressed(event.values[0], at, today)
        }
    }

    override fun onAccuracyChanged(sensor: Sensor?, accuracy: Int) = Unit
    // Até o Android 10, estes três não têm resposta padrão e derrubariam o aplicativo.
    override fun onProviderEnabled(provider: String) = Unit
    override fun onProviderDisabled(provider: String) = Unit
    @Deprecated("Só o Android 9 e anteriores chamam.") override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) = Unit

    override fun onDestroy() {
        running = null
        main.removeCallbacks(next)
        getSystemService(AlarmManager::class.java).cancel(alarm())
        getSystemService(LocationManager::class.java).removeUpdates(this)
        getSystemService(SensorManager::class.java).unregisterListener(this)
        awake.release()
    }

    private fun alarm() = PendingIntent.getBroadcast(this, 4, Intent(this, Wake::class.java), PendingIntent.FLAG_IMMUTABLE)

    /** O despertador das notícias. Também é chamado quando o celular reinicia ou o aplicativo é atualizado: aí falta religar. */
    class Wake : BroadcastReceiver() {
        override fun onReceive(context: Context, intent: Intent) {
            if (!Locate.tracker(context).on) return
            running?.beat() ?: remind(context)
        }
    }

    companion object {
        private const val CHANNEL = "localizacao"
        private const val NOTIFICATION = 4
        private const val REMINDER = 5
        private const val FAST_MS = 10_000L
        private const val CALM_MS = 3 * 60_000L
        private const val CALM_BEAT_MS = 5 * 60_000L
        private const val SEND_MS = 20_000L
        private const val SAMPLE_US = 1_000_000
        private const val BATCH_US = 10_000_000
        /** Posição sem raio de erro: mostrada como aproximada. */
        private const val UNKNOWN_M = 150f
        private val CALL = Siren("procurado", 6, R.string.procurado_canal, R.string.procurado_titulo, R.string.procurado_texto)
        private var running: LocateService? = null

        fun allowed(context: Context) = listOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION)
            .any { context.checkSelfPermission(it) == PackageManager.PERMISSION_GRANTED }

        /** Liga, ou religa se parou. Só com o aplicativo aberto. */
        fun resume(context: Context) {
            if (running == null && Locate.tracker(context).on && allowed(context)) context.startForegroundService(Intent(context, LocateService::class.java))
        }

        fun stop(context: Context) {
            context.stopService(Intent(context, LocateService::class.java))
        }

        private fun remind(context: Context) {
            channel(context)
            context.getSystemService(NotificationManager::class.java).notify(
                REMINDER,
                Notification.Builder(context, CHANNEL)
                    .setSmallIcon(R.drawable.ic_espelho)
                    .setContentTitle(context.getString(R.string.localizacao_parou_titulo))
                    .setContentText(context.getString(R.string.localizacao_parou_texto))
                    .setContentIntent(open(context))
                    .setAutoCancel(true)
                    .setColor(context.getColor(R.color.marca))
                    .build(),
            )
        }

        private fun open(context: Context) = PendingIntent.getActivity(
            context, 5, Intent(context, LocateActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_IMMUTABLE,
        )

        private fun channel(context: Context) = context.getSystemService(NotificationManager::class.java)
            .createNotificationChannel(NotificationChannel(CHANNEL, context.getString(R.string.localizacao), NotificationManager.IMPORTANCE_LOW))
    }
}
