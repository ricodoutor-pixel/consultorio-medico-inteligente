package br.com.plantayraiz.espelho.alvo

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.os.Bundle
import android.text.InputType
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.view.inputmethod.EditorInfo
import android.widget.Button
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import java.io.FileDescriptor
import java.io.PrintWriter
import kotlin.math.abs

/**
 * Tela sem dado pessoal nenhum: uma cor em cada quadrante denuncia corte, giro errado ou deformação da imagem, e os
 * controles do meio contam o que os comandos da variante interna de teste fizeram de verdade.
 */
@SuppressLint("SetTextI18n")
class TargetActivity : Activity() {
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        window.attributes = window.attributes.apply {
            if (android.os.Build.VERSION.SDK_INT >= 28) {
                layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
            }
        }
        // Sem esconder a barra de navegação: o Android cobriria metade da tela com o aviso de tela cheia.
        @Suppress("DEPRECATION") // Do mesmo jeito em todas as versões.
        window.decorView.systemUiVisibility = View.SYSTEM_UI_FLAG_FULLSCREEN or View.SYSTEM_UI_FLAG_LAYOUT_STABLE or
            View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN or View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION

        val controls = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.WHITE)
            if (intent.getBooleanExtra("texto", false)) {
                val searches = TextView(context).apply { text = "Buscas: 0" }
                var count = 0
                addView(field("Busca", InputType.TYPE_CLASS_TEXT).apply {
                    imeOptions = EditorInfo.IME_ACTION_SEARCH
                    setOnEditorActionListener { _, _, _ -> searches.text = "Buscas: ${++count}"; true }
                })
                addView(searches)
                addView(field("Conversa", InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_FLAG_MULTI_LINE))
            } else {
                addView(counter("Somar", "Somas"))
                addView(counter("Pagar agora", "Pagamentos"))
                addView(counter("Enviar", "Envios"))
                // Muda de nome ao ser tocado: um clique duplo não pode desfazer o que o primeiro fez.
                addView(Button(context).apply {
                    text = "Seguir"
                    isAllCaps = false
                    setOnClickListener { text = if (text == "Seguir") "Seguindo" else "Seguir" }
                })
                addView(field("Campo comum", InputType.TYPE_CLASS_TEXT))
            }
            // Só quando o teste pede: do Android 15 em diante, o sistema esconde de quem está longe a janela com campo de senha.
            if (intent.getBooleanExtra("senha", false)) {
                addView(field("Senha", InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD))
            }
        }
        setContentView(Quadrants(this).apply {
            addView(controls, FrameLayout.LayoutParams(dp(150), FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.CENTER))
        })
    }

    /**
     * Resposta a `adb shell dumpsys activity`: cada texto da tela e o centro dele, em pixels. O `uiautomator` também
     * leria isto, mas desliga os serviços de acessibilidade enquanto lê, e os comandos dependem de um.
     */
    override fun dump(prefix: String, fd: FileDescriptor?, writer: PrintWriter, args: Array<out String>?) {
        fun tell(view: View) {
            if (view is TextView) {
                val (left, top) = IntArray(2).also(view::getLocationOnScreen)
                writer.println("alvo|${view.hint ?: ""}|${view.text.toString().replace("\n", "\\n")}|${left + view.width / 2}|${top + view.height / 2}")
            }
            if (view is ViewGroup) for (i in 0 until view.childCount) tell(view.getChildAt(i))
        }
        tell(window.decorView)
    }

    private fun counter(action: String, label: String) = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        var count = 0
        val total = TextView(context).apply { text = "$label: 0" }
        addView(Button(context).apply {
            text = action
            isAllCaps = false
            setOnClickListener { total.text = "$label: ${++count}" }
            setOnLongClickListener { total.text = "$label: ${++count} segurando"; true }
        })
        addView(total)
    }

    private fun field(label: String, type: Int) = EditText(this).apply {
        hint = label
        inputType = type
        isSingleLine = type and InputType.TYPE_TEXT_FLAG_MULTI_LINE == 0
        if (type and InputType.TYPE_TEXT_VARIATION_PASSWORD != 0) {
            transformationMethod = android.text.method.PasswordTransformationMethod.getInstance()
        }
    }

    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()

    private class Quadrants(context: Context) : FrameLayout(context) {
        private val paint = Paint()
        private val swipes = TextView(context).apply {
            text = "Deslizes: 0"
            setTextColor(Color.WHITE)
        }
        private val touches = TextView(context).apply { text = "Toques no fundo: 0" }
        private var count = 0
        private var touched = 0
        private var from = 0f to 0f

        init {
            setWillNotDraw(false)
            addView(swipes, LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT, Gravity.TOP or Gravity.CENTER_HORIZONTAL))
            addView(touches, LayoutParams(LayoutParams.WRAP_CONTENT, LayoutParams.WRAP_CONTENT, Gravity.BOTTOM or Gravity.CENTER_HORIZONTAL))
        }

        override fun onDraw(canvas: Canvas) {
            COLORS.forEachIndexed { i, color ->
                paint.color = color
                val left = i % 2 * width / 2f
                val top = i / 2 * height / 2f
                canvas.drawRect(left, top, left + width / 2f, top + height / 2f, paint)
            }
        }

        @SuppressLint("ClickableViewAccessibility")
        override fun onTouchEvent(event: MotionEvent): Boolean {
            when (event.actionMasked) {
                MotionEvent.ACTION_DOWN -> from = event.x to event.y
                MotionEvent.ACTION_UP -> {
                    val (dx, dy) = event.x - from.first to event.y - from.second
                    if (maxOf(abs(dx), abs(dy)) > 100) {
                        val way = if (abs(dx) > abs(dy)) (if (dx > 0) "direita" else "esquerda") else (if (dy > 0) "baixo" else "cima")
                        swipes.text = "Deslizes: ${++count} $way"
                    } else {
                        touches.text = "Toques no fundo: ${++touched}"
                    }
                }
            }
            return true
        }
    }

    private companion object {
        /** As mesmas do celular simulado (supabase/tests/phone-mirror/simulated-phone.js). */
        val COLORS = intArrayOf(0xFFD02020.toInt(), 0xFF20A020.toInt(), 0xFF2040D0.toInt(), 0xFFE0C020.toInt())
    }
}
