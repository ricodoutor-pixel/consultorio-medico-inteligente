package br.com.plantayraiz.espelho.alvo

import android.annotation.SuppressLint
import android.app.Activity
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.text.InputType
import android.view.GestureDetector
import android.view.Gravity
import android.view.MotionEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsets
import android.view.WindowManager
import android.view.accessibility.AccessibilityNodeInfo
import android.view.inputmethod.EditorInfo
import android.widget.ArrayAdapter
import android.widget.Button
import android.widget.EditText
import android.widget.FrameLayout
import android.widget.ImageButton
import android.widget.LinearLayout
import android.widget.ListView
import android.widget.TextView
import java.io.FileDescriptor
import java.io.PrintWriter
import kotlin.math.abs

/**
 * Tela sem dado pessoal nenhum: uma cor em cada quadrante denuncia corte, giro errado ou deformação da imagem, e os
 * controles do meio contam o que os comandos da variante interna de teste fizeram de verdade. Com "conversa", ela imita
 * um aplicativo de mensagens.
 */
@SuppressLint("SetTextI18n")
class TargetActivity : Activity() {
    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        if (intent.component?.shortClassName == ".SlowActivity") SystemClock.sleep(intent.getIntExtra("demora", 2_000).toLong())
        setContentView(if (asked("conversa")) chat() else quadrants())
    }

    private fun asked(option: String) = intent.getBooleanExtra(option, false)

    private fun quadrants(): View {
        window.attributes = window.attributes.apply {
            if (Build.VERSION.SDK_INT >= 28) {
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
            if (asked("texto")) {
                val searches = Total(context, "Buscas")
                addView(field("Busca", InputType.TYPE_CLASS_TEXT).apply {
                    imeOptions = EditorInfo.IME_ACTION_SEARCH
                    setOnEditorActionListener { _, _, _ -> searches.add(); true }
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
            if (asked("senha")) {
                addView(field("Senha", InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD))
            }
            // Também a pedido: um aplicativo que para de responder por alguns segundos.
            if (asked("trava")) addView(Button(context).apply {
                text = "Travar"
                isAllCaps = false
                setOnClickListener { postDelayed({ SystemClock.sleep(4_500) }, 300) }
            })
        }
        return Quadrants(this).apply {
            addView(controls, FrameLayout.LayoutParams(dp(150), FrameLayout.LayoutParams.WRAP_CONTENT, Gravity.CENTER))
        }
    }

    /** O contato no alto, uma lista longa, o campo e os botões de ligar e de enviar, que só têm desenho e nome falado. */
    private fun chat(): View {
        @Suppress("DEPRECATION") // Do mesmo jeito em todas as versões.
        window.setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE)
        val sent = Total(this, "Enviadas")
        val calls = Total(this, "Ligações")
        val messages = Messages(this)
        val field = ChatField(this)
        return LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.WHITE)
            addView(row(
                icon("Voltar", android.R.drawable.ic_menu_revert) { finish() },
                TextView(context).apply { text = "Maria de Teste" },
                icon("Ligação de voz", android.R.drawable.ic_menu_call) { calls.add() },
            ))
            addView(ListView(context).apply {
                adapter = messages
                transcriptMode = ListView.TRANSCRIPT_MODE_NORMAL // a mensagem nova aparece
                setSelection(messages.count - 1)
            }, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f))
            addView(row(sent, calls))
            addView(row(field, icon("Enviar", android.R.drawable.ic_menu_send) {
                messages.add(field.text.toString())
                field.text.clear()
                sent.add()
            }))
            // Do Android 15 em diante, a tela vai até as bordas, e cabe ao aplicativo desviar das barras e do teclado.
            setOnApplyWindowInsetsListener { view, insets ->
                if (Build.VERSION.SDK_INT >= 30) {
                    insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout() or WindowInsets.Type.ime())
                        .run { view.setPadding(left, top, right, bottom) }
                }
                insets
            }
        }
    }

    /**
     * Resposta a `adb shell dumpsys activity`: cada texto ou nome falado da tela e o centro dele, em pixels. O `uiautomator`
     * também leria isto, mas desliga os serviços de acessibilidade enquanto lê, e os comandos dependem de um.
     */
    override fun dump(prefix: String, fd: FileDescriptor?, writer: PrintWriter, args: Array<out String>?) {
        fun tell(view: View) {
            val said = if (view is TextView) view.text else view.contentDescription
            if (said != null) {
                val (left, top) = IntArray(2).also(view::getLocationOnScreen)
                val hint = (view as? TextView)?.hint ?: ""
                writer.println("alvo|$hint|${said.toString().replace("\n", "\\n")}|${left + view.width / 2}|${top + view.height / 2}")
            }
            if (view is ViewGroup) for (i in 0 until view.childCount) tell(view.getChildAt(i))
        }
        tell(window.decorView)
    }

    private fun counter(action: String, label: String) = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        val total = Total(context, label)
        addView(Button(context).apply {
            text = action
            isAllCaps = false
            setOnClickListener { total.add() }
            setOnLongClickListener { total.add(" segurando"); true }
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

    private fun icon(name: String, drawing: Int, action: () -> Unit) = ImageButton(this).apply {
        contentDescription = name
        setImageResource(drawing)
        setOnClickListener { action() }
    }

    /** Os desenhos têm o próprio tamanho, e o resto divide a largura que sobra. */
    private fun row(vararg views: View) = LinearLayout(this).apply {
        views.forEach {
            val fixed = it is ImageButton
            addView(it, LinearLayout.LayoutParams(if (fixed) dp(56) else 0, LinearLayout.LayoutParams.WRAP_CONTENT, if (fixed) 0f else 1f))
        }
    }

    private fun dp(value: Int) = (value * resources.displayMetrics.density).toInt()

    /** "Somas: 0", e mais um a cada vez. */
    private class Total(context: Context, private val label: String) : TextView(context) {
        private var count = 0

        init {
            text = "$label: 0"
        }

        fun add(how: String = "") {
            text = "$label: ${++count}$how"
        }
    }

    /** Com nada escrito, entrega ao Android a dica como se fosse o texto. Num campo assim, escrever "Olá" dava "MensagemOlá". */
    private class ChatField(context: Context) : EditText(context) {
        init {
            hint = "Mensagem"
            maxLines = 4
        }

        override fun onInitializeAccessibilityNodeInfo(info: AccessibilityNodeInfo) {
            super.onInitializeAccessibilityNodeInfo(info)
            if (text.isNotEmpty()) return
            info.text = hint
            info.hintText = null
            info.isShowingHintText = false
        }
    }

    /** Cada mensagem conta o que fizeram com ela. */
    private class Messages(context: Context) :
        ArrayAdapter<String>(context, android.R.layout.simple_list_item_1, (1..300).mapTo(ArrayList()) { "Mensagem $it de 300" }) {
        // Um só por mensagem: a marca refaz a linha com o dedo ainda nela, e outro não saberia que ele depois saiu.
        private val gestures = HashMap<Int, GestureDetector>()

        @SuppressLint("ClickableViewAccessibility")
        override fun getView(position: Int, old: View?, parent: ViewGroup) = super.getView(position, old, parent).also { view ->
            val detector = gestures.getOrPut(position) { GestureDetector(context, Marker(position)) }
            view.setOnTouchListener { _, event ->
                detector.onTouchEvent(event)
                true
            }
        }

        private inner class Marker(private val position: Int) : GestureDetector.SimpleOnGestureListener() {
            private fun mark(what: String): Boolean {
                val said = getItem(position)
                remove(said)
                insert("$said: $what", position)
                return true
            }

            override fun onSingleTapConfirmed(event: MotionEvent) = mark("um toque")
            override fun onDoubleTap(event: MotionEvent) = mark("dois toques")
            override fun onLongPress(event: MotionEvent) {
                mark("segurada")
            }
        }
    }

    private class Quadrants(context: Context) : FrameLayout(context) {
        private val paint = Paint()
        private val swipes = Total(context, "Deslizes").apply { setTextColor(Color.WHITE) }
        private val touches = Total(context, "Toques no fundo")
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
                        swipes.add(if (abs(dx) > abs(dy)) (if (dx > 0) " direita" else " esquerda") else (if (dy > 0) " baixo" else " cima"))
                    } else {
                        touches.add()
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
