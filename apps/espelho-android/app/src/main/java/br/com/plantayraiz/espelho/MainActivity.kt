package br.com.plantayraiz.espelho

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.view.View
import android.widget.Button

/** Entrada do aplicativo: abrir a plataforma, mostrar este celular no computador ou ligar a localização dele. */
class MainActivity : Activity() {
    private val platform = Platform(this)
    private val render: () -> Unit = { show() }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.inicio)
        findViewById<View>(R.id.abrir_plataforma).setOnClickListener { platform.open() }
        // Durante uma transmissão, abre a tela dela, onde fica o "Encerrar".
        findViewById<View>(R.id.espelhar).setOnClickListener { startActivity(MirrorActivity.toScan(this)) }
        findViewById<View>(R.id.localizar).setOnClickListener { startActivity(Intent(this, LocateActivity::class.java)) }
        if (savedInstanceState == null) openIfAsked(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        openIfAsked(intent)
    }

    private fun openIfAsked(intent: Intent) {
        if (intent.getBooleanExtra(PLATFORM, false)) platform.open()
    }

    override fun onStart() {
        super.onStart()
        Mirror.listen(render)
        LocateService.resume(this)
        show()
    }

    override fun onStop() {
        Mirror.ignore(render)
        super.onStop()
    }

    override fun onDestroy() {
        platform.release()
        super.onDestroy()
    }

    private fun show() {
        findViewById<Button>(R.id.espelhar).setText(if (Mirror.transmitting) R.string.ver_transmissao else R.string.escanear)
        findViewById<Button>(R.id.localizar).setText(LocateActivity.label(this))
    }

    companion object {
        private const val PLATFORM = "plataforma"

        /** Direto para a plataforma. Se ela já estiver aberta, volta como estava: a pessoa pode estar no meio de uma consulta. */
        fun toPlatform(context: Context): Intent = Intent(context, MainActivity::class.java)
            .setAction(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            .putExtra(PLATFORM, true)
    }
}
