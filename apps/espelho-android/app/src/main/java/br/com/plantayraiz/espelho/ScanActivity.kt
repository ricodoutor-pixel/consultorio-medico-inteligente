package br.com.plantayraiz.espelho

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.view.View
import android.widget.TextView
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts.RequestMultiplePermissions
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageAnalysis
import androidx.camera.core.ImageProxy
import androidx.camera.core.Preview
import androidx.camera.core.resolutionselector.ResolutionSelector
import androidx.camera.core.resolutionselector.ResolutionStrategy
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.core.content.ContextCompat
import java.util.concurrent.Executors

/**
 * Lê o QR Code do computador com a câmera e devolve o código em [CODE]. A imagem não é gravada nem enviada, e a câmera
 * desliga assim que o código é lido ou a tela é fechada.
 */
class ScanActivity : ComponentActivity() {
    private val reading = Executors.newSingleThreadExecutor()
    private val reader = QrReader()
    private var light = ByteArray(0)
    private var started = false
    private var said = 0

    private val permissions = registerForActivityResult(RequestMultiplePermissions()) { show() }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContentView(R.layout.escanear)
        findViewById<View>(R.id.cancelar).setOnClickListener { finish() }
        findViewById<View>(R.id.permitir).setOnClickListener { askAgain() }
        if (savedInstanceState == null && !allowed()) ask()
    }

    override fun onStart() {
        super.onStart()
        show()
    }

    override fun onDestroy() {
        super.onDestroy()
        reading.shutdown()
    }

    private fun allowed() = checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED

    /** As duas autorizações que valem para sempre, de uma vez: a câmera e o aviso que tem o "Encerrar". */
    private fun ask() = permissions.launch(
        listOfNotNull(Manifest.permission.CAMERA, Manifest.permission.POST_NOTIFICATIONS.takeIf { Build.VERSION.SDK_INT >= 33 }).toTypedArray(),
    )

    /** Depois de duas recusas o Android não pergunta mais: só nas configurações. */
    private fun askAgain() {
        if (shouldShowRequestPermissionRationale(Manifest.permission.CAMERA)) return ask()
        startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", packageName, null)))
    }

    private fun show() {
        val allowed = allowed()
        findViewById<View>(R.id.permitir).visibility = if (allowed) View.GONE else View.VISIBLE
        findViewById<View>(R.id.moldura).visibility = if (allowed) View.VISIBLE else View.INVISIBLE
        say(if (allowed) R.string.escanear_texto else R.string.camera_negada)
        if (allowed) start()
    }

    /** Só quando muda: o mesmo aviso, repetido a cada imagem da câmera, faria o leitor de tela falar sem parar. */
    private fun say(text: Int) {
        if (text == said) return
        said = text
        findViewById<TextView>(R.id.instrucao).setText(text)
    }

    private fun start() {
        if (started) return
        started = true
        val provider = ProcessCameraProvider.getInstance(this)
        provider.addListener({
            try {
                open(provider.get())
            } catch (_: Exception) {
                say(R.string.camera_indisponivel) // aparelho sem câmera, ou com ela bloqueada
            }
        }, ContextCompat.getMainExecutor(this))
    }

    private fun open(cameras: ProcessCameraProvider) {
        val preview = Preview.Builder().build().apply { surfaceProvider = findViewById<PreviewView>(R.id.camera).surfaceProvider }
        val hd = ResolutionStrategy(android.util.Size(1280, 720), ResolutionStrategy.FALLBACK_RULE_CLOSEST_HIGHER_THEN_LOWER)
        val frames = ImageAnalysis.Builder().setResolutionSelector(ResolutionSelector.Builder().setResolutionStrategy(hd).build()).build()
        frames.setAnalyzer(reading, ::look)
        val lens = if (cameras.hasCamera(CameraSelector.DEFAULT_BACK_CAMERA)) CameraSelector.DEFAULT_BACK_CAMERA else CameraSelector.DEFAULT_FRONT_CAMERA
        cameras.bindToLifecycle(this, lens, preview, frames).cameraInfo.cameraState.observe(this) { state ->
            // Em uso por outro aplicativo ou desligada nas configurações. Se voltar sozinha, a instrução volta também.
            say(if (state.error == null) R.string.escanear_texto else R.string.camera_indisponivel)
        }
    }

    /** Uma imagem por vez, fora da thread principal; as que chegam enquanto isso são descartadas. */
    private fun look(image: ImageProxy) {
        val text = image.use {
            val bright = it.planes[0]
            if (light.size != bright.buffer.remaining()) light = ByteArray(bright.buffer.remaining())
            bright.buffer.get(light)
            reader.read(light, bright.rowStride, it.width, it.height)
        } ?: return
        runOnUiThread { found(text) }
    }

    private fun found(text: String) {
        if (isFinishing) return
        val code = PairingLink.codeFrom(text) ?: return say(R.string.outro_qr)
        setResult(RESULT_OK, Intent().putExtra(CODE, code))
        finish()
    }

    companion object {
        const val CODE = "codigo"
    }
}
