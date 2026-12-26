package br.com.plantayraiz.espelho

import android.app.Activity
import android.os.Bundle
import android.view.View
import android.widget.Button

/** Entrada do aplicativo: abrir a plataforma ou mostrar este celular no computador. */
class MainActivity : Activity() {
    private val platform = Platform(this)
    private val render: () -> Unit = { show() }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.inicio)
        findViewById<View>(R.id.abrir_plataforma).setOnClickListener { platform.open() }
        // Durante uma transmissão, abre a tela dela, onde fica o "Encerrar".
        findViewById<View>(R.id.espelhar).setOnClickListener { startActivity(MirrorActivity.toScan(this)) }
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

    override fun onDestroy() {
        platform.release()
        super.onDestroy()
    }

    private fun show() = findViewById<Button>(R.id.espelhar)
        .setText(if (Mirror.transmitting) R.string.ver_transmissao else R.string.escanear)
}
