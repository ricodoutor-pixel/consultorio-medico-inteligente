package br.com.plantayraiz.espelho

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.content.Intent
import android.graphics.Path
import android.graphics.PixelFormat
import android.graphics.Rect
import android.graphics.Region
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.text.InputType
import android.view.ContextThemeWrapper
import android.view.Gravity
import android.view.LayoutInflater
import android.view.View
import android.view.ViewConfiguration
import android.view.WindowManager
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import android.view.accessibility.AccessibilityWindowInfo
import android.widget.Button
import android.widget.TextView
import kotlin.math.hypot

/**
 * Executa no Android os comandos que o CommandGate aprovou. Só existe na versão instalada por cabo.
 * Não acompanha o que a pessoa faz: não recebe eventos e só lê a janela no instante de conferir um comando.
 */
class ControlService : AccessibilityService() {
    private val main = Handler(Looper.getMainLooper())
    private val screens get() = getSystemService(WindowManager::class.java)

    /** O aplicativo da tela inicial: ali, tocar num ícone só abre o aplicativo dele. */
    private val home
        get() = packageManager.resolveActivity(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME), 0)?.activityInfo?.packageName

    /** O que o último toque acertou. */
    private var touched: Spot? = null

    /** Segundo clique à espera do efeito do primeiro. */
    private var second: Runnable? = null

    /** Pergunta aberta na tela do celular, à espera do dedo da pessoa. */
    private var question: View? = null
    private val giveUp = Runnable { forget() }

    /** Janela invisível de um ponto só. */
    private var lamp: View? = null
    private val followMirror: () -> Unit = { holdScreen(Mirror.transmitting && Mirror.keepAwake) }

    override fun onServiceConnected() {
        if (Build.VERSION.SDK_INT >= 33) setCacheEnabled(false)
        current = this
        Mirror.listen(followMirror)
        Control.serviceChanged()
    }

    override fun onUnbind(intent: Intent?): Boolean {
        current = null
        Mirror.ignore(followMirror)
        holdScreen(false)
        forget()
        Control.serviceChanged()
        return false
    }

    /**
     * Segura a tela acesa durante a transmissão. Há celular que ignora o pedido que um aplicativo comum pode fazer
     * (MirrorService); uma janela na tela, que só este serviço pode ter sem outra permissão, ele respeita.
     */
    private fun holdScreen(on: Boolean) {
        if (on == (lamp != null)) return
        if (on) {
            val flags = WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
            lamp = View(this).also { screens.addView(it, overlay(1, 1, flags)) }
        } else {
            lamp?.let(screens::removeView)
            lamp = null
        }
    }

    private fun overlay(width: Int, height: Int, flags: Int = 0) = WindowManager.LayoutParams(
        width, height, WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
        // Sem tirar do aplicativo o campo em que a pessoa está escrevendo.
        flags or WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE, PixelFormat.TRANSLUCENT,
    ).apply { gravity = Gravity.TOP or Gravity.START }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) = Unit
    override fun onInterrupt() = Unit

    fun execute(command: Command, place: (Double, Double) -> Pair<Float, Float>, done: Done) {
        // Sem receber eventos, a cópia que o Android guarda das janelas envelhece, e a conferência valeria para uma tela
        // que já passou. Do Android 13 em diante ela fica desligada; antes, repetir a configuração do serviço a apaga.
        if (Build.VERSION.SDK_INT < 33) setServiceInfo(serviceInfo)
        val aimed = when (command) {
            is Command.Tap -> place(command.x, command.y)
            is Command.Swipe -> place(command.fromX, command.fromY)
            else -> null
        }
        // A pergunta é para o dedo da pessoa: o computador não a responde, e qualquer outro comando dele a cancela.
        if (aimed != null && question?.covers(aimed) == true) return done(Ack.SENSITIVE)
        forget()
        when (command) {
            is Command.Go -> done(
                result(
                    performGlobalAction(
                        when (command.place) {
                            Command.Place.BACK -> GLOBAL_ACTION_BACK
                            Command.Place.HOME -> GLOBAL_ACTION_HOME
                            Command.Place.RECENTS -> GLOBAL_ACTION_RECENTS
                        },
                    ),
                ),
            )
            is Command.Type -> done(edit { text, from, to -> text.replaceRange(from, to, command.text) to from + command.text.length })
            is Command.Press -> done(press(command.key))
            is Command.Tap -> {
                val act = Runnable { tap(place(command.x, command.y), command, command.sure.takeUnless { Control.wantsFinger(this) }, done) }
                // Uma conversa leva um instante para abrir: só depois dele se sabe se o segundo clique ainda cai na mesma
                // coisa. Onde não há o que apertar, como numa foto ou num mapa, dois toques seguidos são um gesto só.
                if (command.again && touched?.button == true) main.postDelayed(act.also { second = it }, SETTLE_MS) else act.run()
            }
            is Command.Swipe -> {
                val from = place(command.fromX, command.fromY)
                val to = place(command.toX, command.toY)
                // Um deslize curto demais é um toque para o Android: passa pela conferência de um toque.
                val short = hypot(to.first - from.first, to.second - from.second) < 3 * ViewConfiguration.get(this).scaledTouchSlop
                refusal(spot(from), tapping = short)?.let { return done(it.ack.takeIf { ack -> ack != Ack.ASK } ?: Ack.SENSITIVE) }
                val path = Path().apply {
                    moveTo(from.first, from.second)
                    lineTo(to.first, to.second)
                }
                gesture(path, command.millis, done)
            }
        }
    }

    /** [sure] é o nome do botão que a pessoa confirmou, no computador ou com o dedo. */
    private fun tap(at: Pair<Float, Float>, command: Command.Tap, sure: String?, done: Done) {
        // Entre o pedido e este instante, a transmissão pode ter terminado.
        if (Mirror.state?.phase != Phase.LIVE) return done(Ack.CANCELLED)
        val spot = spot(at)
        val before = touched.also { touched = null }
        if (command.again && isEcho(before, spot)) return done(Ack.DONE)
        val refusal = refusal(spot, tapping = true)
        // A confirmação vale só para o botão que a pessoa leu: se outro tomou o lugar dele, pergunta de novo.
        if (refusal != null && (refusal.ack != Ack.ASK || refusal.label != sure)) {
            if (refusal.ack != Ack.ASK || !Control.wantsFinger(this)) return done(refusal.ack, refusal.label)
            askFinger(refusal.label.orEmpty(), at, command)
            return done(Ack.FINGER, refusal.label)
        }
        touched = spot
        gesture(Path().apply { moveTo(at.first, at.second) }, if (command.hold) HOLD_MS else TAP_MS, done)
    }

    /** Pergunta no celular, na metade da tela em que não está o botão, para nem encobri-lo nem ficar no caminho do toque. */
    private fun askFinger(label: String, at: Pair<Float, Float>, command: Command.Tap) {
        val view = LayoutInflater.from(ContextThemeWrapper(this, R.style.Espelho)).inflate(R.layout.confirmar, null)
        view.findViewById<TextView>(R.id.confirmar_texto).text = getString(R.string.confirmar_texto, label)
        view.findViewById<Button>(R.id.confirmar_sim).setOnClickListener {
            forget()
            tap(at, command.copy(again = false), label) { _, _ -> }
        }
        view.findViewById<Button>(R.id.confirmar_nao).setOnClickListener { forget() }
        val low = at.second > resources.displayMetrics.heightPixels / 2
        screens.addView(
            view,
            overlay(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.WRAP_CONTENT)
                .apply { gravity = if (low) Gravity.TOP else Gravity.BOTTOM },
        )
        question = view
        main.postDelayed(giveUp, QUESTION_MS)
    }

    /** Desiste do que ainda esperava: o segundo clique e a pergunta na tela. Nada daquilo acontece depois. */
    fun forget() {
        second?.let(main::removeCallbacks)
        second = null
        main.removeCallbacks(giveUp)
        question?.let(screens::removeView)
        question = null
    }

    private fun gesture(path: Path, millis: Long, done: Done) {
        val gesture = GestureDescription.Builder().addStroke(GestureDescription.StrokeDescription(path, 0, millis)).build()
        val callback = object : GestureResultCallback() {
            override fun onCompleted(gesture: GestureDescription?) = done(Ack.DONE)
            override fun onCancelled(gesture: GestureDescription?) = done(Ack.FAILED)
        }
        if (!dispatchGesture(gesture, callback, null)) done(Ack.FAILED)
    }

    /** O campo que a pessoa (ou um toque anterior) deixou selecionado, se dali se puder escrever nele. */
    private fun onField(action: (AccessibilityNodeInfo) -> Ack): Ack {
        val field = findFocus(AccessibilityNodeInfo.FOCUS_INPUT)?.takeIf { it.refresh() } ?: return Ack.FAILED
        if (secret(field) || Sensitive.app(field.packageName?.toString().orEmpty(), packageName)) return Ack.SENSITIVE
        return if (field.isEditable) action(field) else Ack.FAILED
    }

    /** Muda o texto do campo na posição do cursor. [change] recebe o texto e a seleção e devolve o texto novo e o cursor. */
    private fun edit(change: (String, Int, Int) -> Pair<String, Int>): Ack = onField { field ->
        val before = if (field.isShowingHintText) "" else field.text?.toString().orEmpty()
        val start = field.textSelectionStart.takeIf { it in 0..before.length } ?: before.length
        val end = field.textSelectionEnd.takeIf { it in start..before.length } ?: start
        val (after, cursor) = change(before, start, end)
        val whole = Bundle().apply { putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, after) }
        val worked = after == before || field.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, whole)
        // O Android leva o cursor para o fim do texto, e a pessoa pode estar escrevendo no meio.
        if (worked && cursor < after.length) {
            field.performAction(
                AccessibilityNodeInfo.ACTION_SET_SELECTION,
                Bundle().apply {
                    putInt(AccessibilityNodeInfo.ACTION_ARGUMENT_SELECTION_START_INT, cursor)
                    putInt(AccessibilityNodeInfo.ACTION_ARGUMENT_SELECTION_END_INT, cursor)
                },
            )
        }
        result(worked)
    }

    private fun press(key: Command.Key): Ack = when (key) {
        Command.Key.ERASE -> edit { text, from, to ->
            val start = if (from == to && from > 0) text.offsetByCodePoints(from, -1) else from
            text.removeRange(start, to) to start
        }
        Command.Key.ENTER -> onField { field ->
            when {
                field.isMultiLine -> edit { text, from, to -> text.replaceRange(from, to, "\n") to from + 1 }
                submitInSight() -> Ack.SENSITIVE
                // Antes do Android 11 não há como: resta a tecla do teclado que aparece no celular.
                else -> result(Build.VERSION.SDK_INT >= 30 && field.performAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_IME_ENTER.id))
            }
        }
    }

    /** Num formulário, Enter aciona o botão sem que ninguém toque nele: com um de pagar ou enviar à vista, fica para o dedo. */
    private fun submitInSight() =
        rootInActiveWindow?.let { root -> texts(root) { true }.any(Sensitive::submits) } ?: true

    /** O que está naquele ponto. Nulo se não der para ler a janela ou se for de um aplicativo em que não se mexe daqui. */
    private fun spot(at: Pair<Float, Float>): Spot? {
        val x = at.first.toInt()
        val y = at.second.toInt()
        val window = windows.filter { it.covers(x, y) }.maxByOrNull { it.layer } ?: return null
        val root = window.root ?: return null
        val app = root.packageName?.toString() ?: return null
        if (Sensitive.app(app, packageName)) return null
        val where = when {
            window.type == AccessibilityWindowInfo.TYPE_INPUT_METHOD -> Sensitive.Where.KEYBOARD
            app == home -> Sensitive.Where.HOME
            else -> Sensitive.Where.APP
        }
        val (loose, buttons) = texts(root) { it.covers(x, y) }.let { it.first() to it.drop(1) }
        return Spot(window.id, where, loose + buttons.flatten(), buttons.isNotEmpty())
    }

    /** Por que não mexer ali, ou nulo. Na dúvida, não. */
    private fun refusal(spot: Spot?, tapping: Boolean): Refusal? {
        val never = Refusal(Ack.SENSITIVE)
        // Com um campo de senha selecionado, nem o teclado pode ser tocado daqui.
        if (spot == null || findFocus(AccessibilityNodeInfo.FOCUS_INPUT)?.let(::secret) == true) return never
        if (!tapping) return never.takeIf { Sensitive.slider(spot.labels) }
        if (spot.where == Sensitive.Where.KEYBOARD && Sensitive.finishes(spot.labels) && submitInSight()) return never
        return Sensitive.tap(spot.labels, spot.where)
    }

    /** O que está escrito na parte da janela que [wanted] aceita: primeiro os textos soltos, depois os de cada botão. */
    private fun texts(root: AccessibilityNodeInfo, wanted: (AccessibilityNodeInfo) -> Boolean): List<List<String>> {
        val loose = ArrayList<String>()
        val found = arrayListOf<List<String>>(loose)
        val screen = root.area()
        var left = MAX_NODES
        fun read(node: AccessibilityNodeInfo, outer: MutableList<String>?) {
            if (left-- <= 0 || (outer == null && !(node.isVisibleToUser && wanted(node)))) return
            // Um fundo tocável do tamanho da tela não é um botão com tudo que há nela.
            val button = outer ?: if (node.isClickable && node.area() < screen / 3) ArrayList<String>().also(found::add) else null
            // O que a pessoa escreveu num campo não é nome de botão.
            listOfNotNull(node.text.takeUnless { node.isEditable }, node.contentDescription).mapTo(button ?: loose) { it.toString() }
            for (i in 0 until node.childCount) node.getChild(i)?.let { read(it, button) }
        }
        read(root, null)
        return found
    }

    private fun secret(field: AccessibilityNodeInfo): Boolean {
        val variation = field.inputType and (InputType.TYPE_MASK_CLASS or InputType.TYPE_MASK_VARIATION)
        return field.isPassword || variation in SECRET_TYPES ||
            Sensitive.field(listOfNotNull(field.hintText, field.contentDescription, field.labeledBy?.text).joinToString(" "))
    }

    private fun result(worked: Boolean) = if (worked) Ack.DONE else Ack.FAILED

    /** Uma janela do fabricante só nas bordas tem, pelos limites, o tamanho da tela inteira: quando dá, vale a área exata. */
    private fun AccessibilityWindowInfo.covers(x: Int, y: Int) =
        if (Build.VERSION.SDK_INT >= 33) Region().also(::getRegionInScreen).contains(x, y)
        else Rect().also(::getBoundsInScreen).contains(x, y)

    private fun View.covers(at: Pair<Float, Float>): Boolean {
        val (left, top) = IntArray(2).also(::getLocationOnScreen)
        return Rect(left, top, left + width, top + height).contains(at.first.toInt(), at.second.toInt())
    }

    private fun AccessibilityNodeInfo.covers(x: Int, y: Int) = Rect().also(::getBoundsInScreen).contains(x, y)
    private fun AccessibilityNodeInfo.area() = Rect().also(::getBoundsInScreen).run { width().toLong() * height() }

    companion object {
        /** O serviço ligado pela pessoa nas configurações de acessibilidade, ou nulo. */
        var current: ControlService? = null
            private set

        private const val TAP_MS = 60L
        private const val HOLD_MS = 800L
        private const val SETTLE_MS = 400L
        private const val QUESTION_MS = 30_000L
        private const val MAX_NODES = 400
        private val SECRET_TYPES = setOf(
            InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD,
            InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD,
            InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_WEB_PASSWORD,
            InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD,
        )
    }
}
