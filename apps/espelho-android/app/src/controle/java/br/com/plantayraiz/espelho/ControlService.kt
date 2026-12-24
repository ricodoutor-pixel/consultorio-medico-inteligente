package br.com.plantayraiz.espelho

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.content.Intent
import android.graphics.Path
import android.graphics.Rect
import android.os.Bundle
import android.text.InputType
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import android.view.accessibility.AccessibilityWindowInfo

/**
 * Executa no Android os comandos que o CommandGate aprovou. Só existe na variante interna de teste.
 * Não acompanha o que a pessoa faz: não recebe eventos e só lê a janela no instante de conferir um comando.
 */
class ControlService : AccessibilityService() {
    override fun onServiceConnected() {
        current = this
        Control.serviceChanged()
    }

    override fun onUnbind(intent: Intent?): Boolean {
        current = null
        Control.serviceChanged()
        return false
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) = Unit
    override fun onInterrupt() = Unit

    fun execute(command: Command, place: (Double, Double) -> Pair<Float, Float>, done: (Ack) -> Unit) {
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
            is Command.Type -> done(type(command.text))
            is Command.Tap -> {
                val at = place(command.x, command.y)
                if (forbidden(at, tapping = true)) return done(Ack.SENSITIVE)
                gesture(Path().apply { moveTo(at.first, at.second) }, TAP_MS, done)
            }
            is Command.Swipe -> {
                val from = place(command.fromX, command.fromY)
                val to = place(command.toX, command.toY)
                if (forbidden(from, tapping = false)) return done(Ack.SENSITIVE)
                val path = Path().apply {
                    moveTo(from.first, from.second)
                    lineTo(to.first, to.second)
                }
                gesture(path, command.millis, done)
            }
        }
    }

    private fun gesture(path: Path, millis: Long, done: (Ack) -> Unit) {
        val gesture = GestureDescription.Builder().addStroke(GestureDescription.StrokeDescription(path, 0, millis)).build()
        val callback = object : GestureResultCallback() {
            override fun onCompleted(gesture: GestureDescription?) = done(Ack.DONE)
            override fun onCancelled(gesture: GestureDescription?) = done(Ack.FAILED)
        }
        if (!dispatchGesture(gesture, callback, null)) done(Ack.FAILED)
    }

    /** Escreve no campo que a pessoa (ou um toque anterior) deixou selecionado, na posição do cursor. */
    private fun type(text: String): Ack {
        val field = findFocus(AccessibilityNodeInfo.FOCUS_INPUT) ?: return Ack.FAILED
        if (secret(field) || Sensitive.app(field.packageName?.toString().orEmpty(), packageName)) return Ack.SENSITIVE
        if (!field.isEditable) return Ack.FAILED
        val before = if (field.isShowingHintText) "" else field.text?.toString().orEmpty()
        val start = field.textSelectionStart.takeIf { it in 0..before.length } ?: before.length
        val end = field.textSelectionEnd.takeIf { it in start..before.length } ?: start
        val whole = Bundle().apply {
            putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, before.replaceRange(start, end, text))
        }
        return result(field.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, whole))
    }

    /** Na dúvida, não: sem conseguir ler a janela que está naquele ponto, o comando é recusado. */
    private fun forbidden(at: Pair<Float, Float>, tapping: Boolean): Boolean {
        val x = at.first.toInt()
        val y = at.second.toInt()
        val window = windows.filter { it.covers(x, y) }.maxByOrNull { it.layer } ?: return true
        val root = window.root ?: return true
        if (Sensitive.app(root.packageName?.toString() ?: return true, packageName)) return true
        // Com um campo de senha selecionado, nem o teclado pode ser tocado daqui.
        if (findFocus(AccessibilityNodeInfo.FOCUS_INPUT)?.let(::secret) == true) return true
        return tapping && labels(root, x, y).any(Sensitive::action)
    }

    /** Textos do que está debaixo do ponto e, nos botões, também do que há dentro deles. */
    private fun labels(root: AccessibilityNodeInfo, x: Int, y: Int): List<String> {
        val found = ArrayList<String>()
        val screen = root.area()
        var left = MAX_NODES
        fun read(node: AccessibilityNodeInfo) {
            // O que a pessoa escreveu num campo não é nome de botão.
            if (!node.isEditable) node.text?.let { found += it.toString() }
            node.contentDescription?.let { found += it.toString() }
        }
        fun inside(node: AccessibilityNodeInfo) {
            if (left-- <= 0) return
            read(node)
            for (i in 0 until node.childCount) node.getChild(i)?.let(::inside)
        }
        fun under(node: AccessibilityNodeInfo) {
            if (left-- <= 0 || !node.isVisibleToUser || !node.covers(x, y)) return
            // Um fundo tocável do tamanho da tela não é um botão com tudo que há nela.
            if (node.isClickable && node.area() < screen / 3) return inside(node)
            read(node)
            for (i in 0 until node.childCount) node.getChild(i)?.let(::under)
        }
        under(root)
        return found
    }

    private fun secret(field: AccessibilityNodeInfo): Boolean {
        val variation = field.inputType and (InputType.TYPE_MASK_CLASS or InputType.TYPE_MASK_VARIATION)
        return field.isPassword || variation in SECRET_TYPES ||
            Sensitive.field(listOfNotNull(field.hintText, field.contentDescription, field.labeledBy?.text).joinToString(" "))
    }

    private fun result(worked: Boolean) = if (worked) Ack.DONE else Ack.FAILED

    private fun AccessibilityWindowInfo.covers(x: Int, y: Int) = Rect().also(::getBoundsInScreen).contains(x, y)
    private fun AccessibilityNodeInfo.covers(x: Int, y: Int) = Rect().also(::getBoundsInScreen).contains(x, y)
    private fun AccessibilityNodeInfo.area() = Rect().also(::getBoundsInScreen).run { width().toLong() * height() }

    companion object {
        /** O serviço ligado pela pessoa nas configurações de acessibilidade, ou nulo. */
        var current: ControlService? = null
            private set

        private const val TAP_MS = 60L
        private const val MAX_NODES = 400
        private val SECRET_TYPES = setOf(
            InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD,
            InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD,
            InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_WEB_PASSWORD,
            InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD,
        )
    }
}
