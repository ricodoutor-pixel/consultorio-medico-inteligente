package br.com.plantayraiz.espelho.alvo

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.location.Criteria
import android.location.Location
import android.location.LocationManager
import android.location.LocationManager.GPS_PROVIDER
import android.os.SystemClock

/**
 * Faz o Android acreditar que está em outro lugar, porque nem todo emulador tem um GPS que funcione:
 *   appops set br.com.plantayraiz.espelho.alvo android:mock_location allow
 *   am broadcast --include-stopped-packages -n br.com.plantayraiz.espelho.alvo/.PlaceReceiver --es lat -23.5614 --es lon -46.6559
 */
class PlaceReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val manager = context.getSystemService(LocationManager::class.java)
        val place = Location(GPS_PROVIDER).apply {
            latitude = intent.getStringExtra("lat")!!.toDouble()
            longitude = intent.getStringExtra("lon")!!.toDouble()
            accuracy = 8f
            time = System.currentTimeMillis()
            elapsedRealtimeNanos = SystemClock.elapsedRealtimeNanos()
        }
        try {
            manager.setTestProviderLocation(GPS_PROVIDER, place)
        } catch (_: IllegalArgumentException) {
            // Ainda é o GPS de verdade.
            @Suppress("DEPRECATION") // O jeito novo só existe do Android 12 em diante.
            manager.addTestProvider(GPS_PROVIDER, false, true, false, false, false, false, false, Criteria.POWER_HIGH, Criteria.ACCURACY_FINE)
            manager.setTestProviderEnabled(GPS_PROVIDER, true)
            manager.setTestProviderLocation(GPS_PROVIDER, place)
        }
    }
}
