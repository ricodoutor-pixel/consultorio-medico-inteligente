package br.com.plantayraiz.espelho

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.RingtoneManager

/**
 * Chama a pessoa como um despertador: no som e no volume do alarme do celular, que tocam também no silencioso, até ela
 * atender ou por [RING_MS]. O aviso pode aparecer na tela bloqueada: não diz nada de particular.
 */
class Siren(private val channel: String, private val number: Int, private val channelName: Int, private val title: Int, private val text: Int) {
    /** Falso se a pessoa não deixou este aplicativo mostrar avisos: então não há como chamar. */
    fun ring(context: Context): Boolean {
        val manager = context.getSystemService(NotificationManager::class.java)
        if (!manager.areNotificationsEnabled()) return false
        val sound = listOf(RingtoneManager.TYPE_ALARM, RingtoneManager.TYPE_RINGTONE, RingtoneManager.TYPE_NOTIFICATION)
            .firstNotNullOfOrNull { RingtoneManager.getActualDefaultRingtoneUri(context, it) }
        manager.createNotificationChannel(
            NotificationChannel(channel, context.getString(channelName), NotificationManager.IMPORTANCE_HIGH).apply {
                setSound(sound, AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build())
                vibrationPattern = longArrayOf(0, 800, 400, 800, 400, 800)
                enableVibration(true)
            },
        )
        // Tocar no aviso só o fecha: abrir outra coisa cobriria o que está na tela.
        val seen = PendingIntent.getBroadcast(context, 3, Intent("atendido").setPackage(context.packageName), PendingIntent.FLAG_IMMUTABLE)
        val call = Notification.Builder(context, channel)
            .setSmallIcon(R.drawable.ic_espelho)
            .setContentTitle(context.getString(title))
            .setContentText(context.getString(text))
            .setStyle(Notification.BigTextStyle())
            .setCategory(Notification.CATEGORY_ALARM)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .setColor(context.getColor(R.color.marca))
            .setContentIntent(seen)
            .setAutoCancel(true)
            .setTimeoutAfter(RING_MS)
            .build()
        call.flags = call.flags or Notification.FLAG_INSISTENT
        manager.notify(number, call)
        return manager.getNotificationChannel(channel).importance != NotificationManager.IMPORTANCE_NONE
    }

    fun quiet(context: Context) = context.getSystemService(NotificationManager::class.java).cancel(number)

    private companion object {
        const val RING_MS = 5 * 60_000L
    }
}
