package br.com.plantayraiz.espelho

import android.content.Context
import android.os.BatteryManager
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.util.AtomicFile
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.time.LocalDate
import java.util.concurrent.Executors

/** A localização deste celular: uma só no aplicativo, sempre chamada da thread principal. */
object Locate {
    private val main = Handler(Looper.getMainLooper())
    private val network = Executors.newSingleThreadExecutor()
    private val disk = Executors.newSingleThreadExecutor()
    private val server: LocateServer by lazy { SupabaseLocateServer(Supabase.official) }
    private val listeners = LinkedHashSet<() -> Unit>()
    private var tracker: Tracker? = null
    private var sending = false

    fun tracker(context: Context): Tracker = tracker ?: run {
        // Fora da cópia de segurança do Android: em outro aparelho, a chave faria um celular se passar pelo outro.
        val file = AtomicFile(File(context.applicationContext.noBackupFilesDir, "localizacao.json"))
        val saved = try { file.readFully().decodeToString() } catch (_: IOException) { null }
        Tracker(saved) { text ->
            disk.execute {
                try {
                    val stream = file.startWrite()
                    stream.write(text.toByteArray())
                    file.finishWrite(stream)
                } catch (_: IOException) {
                    // Sem espaço: a localização segue, e só o que esperava envio se perde se o aplicativo parar.
                }
            }
        }.also { tracker = it }
    }

    /** Liga para a conta que está vendo a tela deste celular. Recebe o motivo quando não dá, ou nulo. */
    fun link(context: Context, pairing: Pairing, done: (String?) -> Unit) {
        val tracker = tracker(context)
        val before = tracker.key
        val name = Settings.Global.getString(context.contentResolver, Settings.Global.DEVICE_NAME).orEmpty().ifBlank { android.os.Build.MODEL }
        ask({ server.link(pairing, name, before) }) { reply ->
            val key = reply?.optString("key").orEmpty()
            if (key.isNotEmpty()) tracker.linked(key, pairing.owner, reply!!.optBoolean("same"))
            done(if (key.isNotEmpty()) null else reply?.optString("error") ?: "offline")
        }
    }

    /** Manda o que houver. Recebe nulo sem internet. Com outro envio em andamento, não faz nada: ele leva a notícia. */
    fun send(context: Context, off: Boolean = false, done: (Tracker.Answer?) -> Unit) {
        val tracker = tracker(context)
        val key = tracker.key ?: return done(null)
        if (sending && !off) return
        val battery = context.getSystemService(BatteryManager::class.java).getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY)
        val report = tracker.report(System.currentTimeMillis(), LocalDate.now().toString(), battery.takeIf { it in 0..100 }).apply { if (off) put("off", true) }
        sending = true
        ask({ server.report(key, report) }) { reply ->
            sending = false
            val answer = reply?.let { tracker.answered(it, System.currentTimeMillis()) }
            done(answer)
            changed()
        }
    }

    fun turnOff(context: Context) {
        tracker(context).turn(false)
        LocateService.stop(context)
        // O dono fica sabendo que foi desligada aqui, e não que o celular sumiu.
        send(context, off = true) {}
        changed()
    }

    fun listen(listener: () -> Unit) {
        listeners += listener
    }

    fun ignore(listener: () -> Unit) {
        listeners -= listener
    }

    fun changed() = listeners.toList().forEach { it() }

    private fun ask(request: () -> JSONObject, done: (JSONObject?) -> Unit) = network.execute {
        val reply = try { request() } catch (_: Exception) { null }
        main.post { done(reply) }
    }
}
