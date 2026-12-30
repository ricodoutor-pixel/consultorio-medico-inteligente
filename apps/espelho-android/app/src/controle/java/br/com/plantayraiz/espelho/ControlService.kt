package br.com.plantayraiz.espelho

import android.accessibilityservice.AccessibilityButtonController
import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.accessibilityservice.InputMethod
import android.app.ActivityManager
import android.app.KeyguardManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ResolveInfo
import android.graphics.Path
import android.graphics.PixelFormat
import android.graphics.Rect
import android.graphics.Region
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.provider.Settings
import android.text.InputType
import android.view.ContextThemeWrapper
import android.view.Gravity
import android.view.LayoutInflater
import android.view.MotionEvent
import android.view.View
import android.view.ViewConfiguration
import android.view.WindowManager
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo
import android.view.accessibility.AccessibilityWindowInfo
import android.view.inputmethod.EditorInfo
import android.widget.Button
import android.widget.TextView
import androidx.annotation.RequiresApi
import java.util.UUID
import kotlin.math.hypot

/**
 * Executa no Android os comandos que o CommandGate aprovou. Só existe na versão instalada por cabo.
 * Não acompanha o que a pessoa faz: não recebe eventos. Lê a janela no instante de conferir um comando ou uma imagem para a
 * Enfª Brisa e, com a chave de comandos ligada, uma vez por segundo, o campo selecionado, que a página mostra para ela
 * conferir o que escreve.
 */
class ControlService : AccessibilityService() {
    private val main = Handler(Looper.getMainLooper())
    private val screens get() = getSystemService(WindowManager::class.java)

    /** O aplicativo da tela inicial: ali, tocar num ícone só abre o aplicativo dele. */
    private val home
        get() = packageManager.resolveActivity(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME), 0)?.activityInfo?.packageName

    /** O que o último toque acertou. */
    private var touched: Spot? = null

    /** O que ainda espera o efeito do toque anterior: um segundo clique ou um texto. */
    private var pending: Runnable? = null

    /** Pergunta que a página está mostrando, à espera da pessoa no computador. */
    private val confirmation = Confirmation { UUID.randomUUID().toString() }

    /** Pergunta aberta na tela do celular, à espera do dedo da pessoa. */
    private var question: View? = null
    private val giveUp = Runnable { drop() }

    /** Até quando um toque na tela pode ser de um gesto do computador. */
    private var ours = 0L

    /** Janela invisível de um ponto só, e o que ela faz agora. */
    private var lamp: View? = null
    private var lampFlags = 0
    private val followMirror: () -> Unit = {
        light(
            when {
                !Mirror.transmitting -> 0
                Control.night -> KEEP_ON or WindowManager.LayoutParams.FLAG_WATCH_OUTSIDE_TOUCH
                Mirror.keepAwake -> KEEP_ON
                else -> 0
            },
        )
    }

    /** O ícone que o Android deixa sobre a tela para este serviço. Sem isto, tocar nele só desligaria os comandos. */
    private val icon = object : AccessibilityButtonController.AccessibilityButtonCallback() {
        override fun onClicked(controller: AccessibilityButtonController) {
            freshen()
            val before = rootInActiveWindow?.windowId
            // Com a plataforma já na frente, nada muda, e está certo.
            bring(MainActivity.toPlatform(this@ControlService)) { rootInActiveWindow.let { it?.windowId != before || it?.packageName == onTop } }
        }
    }

    /** O aplicativo da última tela que este abriu: com a plataforma aberta, o navegador dela. */
    private val onTop get() = getSystemService(ActivityManager::class.java).appTasks.firstOrNull()?.taskInfo?.topActivity?.packageName

    /** Um ponto da tela, a janela em que está e o aplicativo dela. */
    private class Sight(val spot: Spot, val root: AccessibilityNodeInfo, val app: String)

    override fun onServiceConnected() {
        freshen()
        accessibilityButtonController.registerAccessibilityButtonCallback(icon)
        current = this
        Mirror.listen(followMirror)
        Control.serviceChanged()
    }

    override fun onUnbind(intent: Intent?): Boolean {
        current = null
        Mirror.ignore(followMirror)
        light(0)
        forget()
        Control.serviceChanged()
        return false
    }

    /**
     * Traz uma tela deste aplicativo para a frente. O Android aceita isso de um serviço como este, mas há fabricante, como a
     * Xiaomi, que barra sem dizer nada até a pessoa permitir. Se a tela não vier, fica um aviso: tocar nele sempre abre.
     */
    fun bring(screen: Intent, came: () -> Boolean) {
        startActivity(screen)
        val until = SystemClock.uptimeMillis() + ARRIVES_MS
        fun check() {
            freshen()
            if (came()) return
            if (SystemClock.uptimeMillis() > until) offer(screen) else main.postDelayed(::check, 200)
        }
        check()
    }

    private fun offer(screen: Intent) {
        fun door(intent: Intent) = PendingIntent.getActivity(this, OFFER, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val settings = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", packageName, null))
        getSystemService(NotificationManager::class.java).run {
            createNotificationChannel(NotificationChannel("abrir", getString(R.string.abrir_canal), NotificationManager.IMPORTANCE_HIGH))
            notify(
                OFFER,
                Notification.Builder(this@ControlService, "abrir")
                    .setSmallIcon(R.drawable.ic_espelho)
                    .setContentTitle(getString(R.string.abrir_titulo))
                    .setContentText(getString(R.string.abrir_texto))
                    .setStyle(Notification.BigTextStyle())
                    .setColor(getColor(R.color.marca))
                    .setContentIntent(door(screen))
                    .addAction(Notification.Action.Builder(null, getString(R.string.localizacao_ajustes), door(settings)).build())
                    .setAutoCancel(true)
                    .setTimeoutAfter(OFFER_MS)
                    .build(),
            )
        }
    }

    /** Troca a tela deste aplicativo pela inicial. Se a pessoa já abriu outra coisa, não mexe. */
    fun uncover() {
        if (rootInActiveWindow?.packageName == packageName) performGlobalAction(GLOBAL_ACTION_HOME)
    }

    /**
     * Segura a tela acesa durante a transmissão. Há celular que ignora o pedido que um aplicativo comum pode fazer
     * (MirrorService); uma janela na tela, que só este serviço pode ter sem outra permissão, ele respeita.
     * No modo noite, a mesma janela percebe que a pessoa tocou na tela.
     */
    private fun light(flags: Int) {
        if (flags == lampFlags) return
        lampFlags = flags
        lamp?.let(screens::removeView)
        lamp = if (flags == 0) null else Lamp().also { screens.addView(it, overlay(1, 1, flags)) }
    }

    private inner class Lamp : View(this) {
        /**
         * O Android conta que houve um toque fora daqui, e não onde. Os do computador não trazem o número de um aparelho. Se a
         * tela deste celular também não traz o dela, vale não haver gesto do computador em curso.
         */
        override fun onTouchEvent(event: MotionEvent): Boolean {
            if (event.action == MotionEvent.ACTION_OUTSIDE && (event.deviceId > 0 || event.eventTime > ours)) Control.touched()
            return false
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
        freshen()
        val aimed = when (command) {
            is Command.Tap -> place(command.x, command.y)
            is Command.Swipe -> place(command.fromX, command.fromY)
            else -> null
        }
        // A pergunta é para o dedo da pessoa: o computador não a responde, e qualquer outro comando dele a cancela.
        if (aimed != null && question?.covers(aimed) == true) return done(Ack.SENSITIVE)
        drop()
        if (command !is Command.Tap) confirmation.forget()
        when (command) {
            is Command.Go -> done(go(command.place))
            is Command.Open -> open(command.app, done)
            // Não chegam aqui: não mexem na tela (Control.execute).
            is Command.Look, is Command.Alarm, is Command.Night -> done(Ack.FAILED)
            is Command.Type -> onceSelected(done) {
                onField { box -> box.edit { it.type(if (box.lines) command.text else command.text.replace('\n', ' '), command.into) } }
            }
            is Command.Press -> onceSelected(done) { press(command.key) }
            is Command.Tap -> {
                val act = Runnable { tap(place(command.x, command.y), command, done) }
                // Uma conversa leva um instante para abrir: só depois dele se sabe se o segundo clique ainda cai na mesma
                // coisa. Onde não há o que apertar, como numa foto ou num mapa, dois toques seguidos são um gesto só.
                if (command.again && touched?.button == true) main.postDelayed(act.also { pending = it }, SETTLE_MS) else act.run()
            }
            is Command.Swipe -> {
                val from = place(command.fromX, command.fromY)
                val to = place(command.toX, command.toY)
                // Um deslize curto demais é um toque para o Android: passa pela conferência de um toque.
                val short = hypot(to.first - from.first, to.second - from.second) < 3 * ViewConfiguration.get(this).scaledTouchSlop
                val since = SystemClock.uptimeMillis()
                refusal(look(from), since, tapping = short)?.let { return done(it.ack.takeIf { ack -> ack != Ack.ASK } ?: Ack.BUTTON) }
                val path = Path().apply {
                    moveTo(from.first, from.second)
                    lineTo(to.first, to.second)
                }
                gesture(path, command.millis, done)
            }
        }
    }

    /**
     * Sem receber eventos, a cópia que o Android guarda das janelas envelhece, e a conferência valeria para uma tela que já
     * passou. Do Android 13 em diante dá para desligá-la; antes, repetir a configuração do serviço a apaga.
     */
    private fun freshen() {
        if (Build.VERSION.SDK_INT < 33) setServiceInfo(serviceInfo) else setCacheEnabled(false)
    }

    /** O que [survey] encontrou: DONE e o que cobrir na imagem; SENSITIVE, nenhuma imagem; FAILED, não deu para conferir. */
    data class Survey(val ack: Ack, val hidden: List<Rect> = emptyList())

    /**
     * O que, na tela de agora, não pode ir para a Enfª Brisa. Na dúvida, nada vai. É uma ajuda, não uma garantia: só se
     * reconhece o que o aplicativo conta ao Android. Chamado fora da thread principal: um aplicativo travado demora a responder.
     */
    fun survey(display: Size): Survey {
        if (getSystemService(KeyguardManager::class.java).isKeyguardLocked) return Survey(Ack.SENSITIVE)
        freshen()
        val all = windows.filter { it.type != AccessibilityWindowInfo.TYPE_ACCESSIBILITY_OVERLAY }
        // Enquanto um aplicativo abre, a janela dele ainda não existe, e só há as barras do sistema para conferir.
        if (all.none { it.covers(display.width / 2, display.height / 2) }) return Survey(Ack.FAILED)
        // Só durante esta leitura: são muitos textos, e sem a cópia do Android cada um seria uma ida ao aplicativo.
        if (Build.VERSION.SDK_INT >= 33) setCacheEnabled(true)
        try {
            val hidden = ArrayList<Rect>()
            val patience = Patience(MAX_SURVEYED, SURVEY_LIMIT_MS)
            for (window in all) {
                // Só a janela de um aplicativo tem de se deixar ler: há fabricante que põe outras, vazias, nas bordas da tela.
                val root = window.root ?: if (window.type == AccessibilityWindowInfo.TYPE_APPLICATION) return Survey(Ack.FAILED) else continue
                val app = root.packageName?.toString().orEmpty()
                if (Sensitive.hides(app, nameOf(app))) return Survey(Ack.SENSITIVE)
                hidden += survey(root, window.type == AccessibilityWindowInfo.TYPE_INPUT_METHOD, patience) ?: return Survey(Ack.SENSITIVE)
            }
            return if (patience.over || hidden.size > MAX_HIDDEN) Survey(Ack.FAILED) else Survey(Ack.DONE, hidden)
        } finally {
            freshen()
        }
    }

    /** O que cobrir nesta janela, ou nulo se ela inteira não puder ser mostrada. */
    private fun survey(root: AccessibilityNodeInfo, keyboard: Boolean, patience: Patience): List<Rect>? {
        val fields = ArrayList<Rect>()
        val texts = ArrayList<Pair<String, Rect>>()
        val head = headOf(root)
        var record = false
        fun read(node: AccessibilityNodeInfo) {
            if (record || !patience.take() || !node.isVisibleToUser) return
            val box = node.box()
            if (node.isPassword || (node.isEditable && secret(node))) fields += box
            listOfNotNull(node.text, node.contentDescription).forEach {
                texts += it.toString() to box
                record = record || (!keyboard && box.centerY() <= head && Sensitive.hidesScreen(it.toString()))
            }
            for (i in 0 until node.childCount) node.getChild(i)?.let(::read)
        }
        read(root)
        return if (record) null else fields + Sensitive.codes(texts.map { it.first }, keyboard).map { texts[it].second }
    }

    /** Quantas partes da tela ainda se leem, e até quando. */
    private class Patience(private var left: Int, millis: Long) {
        private val until = SystemClock.uptimeMillis() + millis
        var over = false
            private set

        fun take(): Boolean {
            if (left-- <= 0 || SystemClock.uptimeMillis() > until) over = true
            return !over
        }
    }

    private fun go(place: Command.Place): Ack {
        val action = when (place) {
            Command.Place.BACK -> GLOBAL_ACTION_BACK
            Command.Place.HOME -> GLOBAL_ACTION_HOME
            Command.Place.RECENTS -> GLOBAL_ACTION_RECENTS
            Command.Place.NOTIFICATIONS -> GLOBAL_ACTION_NOTIFICATIONS
            // Também encerra a transmissão: a página avisa antes.
            Command.Place.LOCK -> if (Build.VERSION.SDK_INT >= 28) GLOBAL_ACTION_LOCK_SCREEN else return Ack.FAILED
        }
        return result(performGlobalAction(action))
    }

    /**
     * Abre um aplicativo pelo nome. Só responde que abriu quando ele está na frente: há fabricante que barra, sem avisar, o que
     * um serviço tenta abrir, e aí resta tocar no ícone.
     */
    private fun open(name: String, done: Done) {
        touched = null
        val apps = launchers()
        val found = Sensitive.pick(name, apps.map(::labelOf))?.let(apps::get)?.activityInfo ?: return done(Ack.NOAPP)
        if (sensitive(found.packageName)) return done(Ack.SENSITIVE)
        try {
            startActivity(
                Intent(LAUNCH).setClassName(found.packageName, found.name)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED),
            )
        } catch (_: RuntimeException) {
            return done(Ack.FAILED)
        }
        val until = SystemClock.uptimeMillis() + OPENING_MS
        fun check() {
            freshen()
            when {
                rootInActiveWindow?.packageName == found.packageName -> done(Ack.DONE)
                SystemClock.uptimeMillis() > until -> done(Ack.FAILED)
                else -> main.postDelayed(::check, 200)
            }
        }
        check()
    }

    private fun launchers(): List<ResolveInfo> = packageManager.queryIntentActivities(LAUNCH, 0)
    private fun labelOf(app: ResolveInfo) = app.loadLabel(packageManager).toString()

    /** [allowed] é o nome do botão que a pessoa confirmou com o dedo. */
    private fun tap(at: Pair<Float, Float>, command: Command.Tap, done: Done, allowed: String? = null) {
        // Entre o pedido e este instante, a transmissão pode ter terminado.
        if (Mirror.state?.phase != Phase.LIVE) return done(Ack.CANCELLED)
        freshen()
        val since = SystemClock.uptimeMillis()
        val sight = look(at)
        val spot = sight?.spot
        val before = touched.also { touched = null }
        if (command.again && isEcho(before, spot)) return done(Ack.DONE)
        val refusal = refusal(sight, since, tapping = true, hold = command.hold)
        if (refusal != null) {
            if (refusal.ack != Ack.ASK || sight == null) return done(refusal.ack)
            // A confirmação vale só para o que a pessoa leu: se outra coisa tomou o lugar, pergunta de novo.
            val now = question(refusal, sight)
            if (Control.wantsFinger(this)) {
                if (allowed != refusal.label) {
                    askFinger(refusal.label, at, command)
                    return done(Ack.FINGER, now)
                }
            } else if (!confirmation.spend(command.sure, now)) return done(Ack.ASK, confirmation.ask(now))
        }
        touched = spot
        // Confirmado, é um toque só: dois enviariam duas vezes.
        gesture(Path().apply { moveTo(at.first, at.second) }, if (command.hold) HOLD_MS else TAP_MS, done, command.twice && refusal == null)
    }

    /** O que a pessoa precisa ler antes de responder. */
    private fun question(refusal: Refusal, sight: Sight): Question {
        // Com a tecla de enviar do teclado, quem envia é o aplicativo que está atrás dele.
        val root = if (sight.spot.where == Sensitive.Where.KEYBOARD) rootInActiveWindow ?: sight.root else sight.root
        val app = root.packageName?.toString().orEmpty()
        val simple = Question(refusal.label, refusal.kind, nameOf(app))
        if (sight.spot.where == Sensitive.Where.HOME || app == Sensitive.SYSTEM_UI) return simple
        val headings = headings(root)
        val text = if (refusal.kind == Question.Kind.SEND) message(root) else null
        return simple.copy(title = Chat.title(headings), chat = Chat.talking(app, headings, text), text = text)
    }

    /** Pergunta no celular, na metade da tela em que não está o botão, para nem encobri-lo nem ficar no caminho do toque. */
    private fun askFinger(label: String, at: Pair<Float, Float>, command: Command.Tap) {
        val view = LayoutInflater.from(ContextThemeWrapper(this, R.style.Espelho)).inflate(R.layout.confirmar, null)
        view.findViewById<TextView>(R.id.confirmar_texto).text = getString(R.string.confirmar_texto, label)
        view.findViewById<Button>(R.id.confirmar_sim).setOnClickListener {
            drop()
            tap(at, command.copy(again = false), { _, _ -> }, label)
        }
        view.findViewById<Button>(R.id.confirmar_nao).setOnClickListener { drop() }
        val low = at.second > resources.displayMetrics.heightPixels / 2
        screens.addView(
            view,
            overlay(WindowManager.LayoutParams.MATCH_PARENT, WindowManager.LayoutParams.WRAP_CONTENT)
                .apply { gravity = if (low) Gravity.TOP else Gravity.BOTTOM },
        )
        question = view
        main.postDelayed(giveUp, QUESTION_MS)
    }

    /** Desiste do que ainda esperava: o segundo clique e as perguntas, aqui e no computador. Nada daquilo acontece depois. */
    fun forget() {
        confirmation.forget()
        drop()
    }

    private fun drop() {
        pending?.let(main::removeCallbacks)
        pending = null
        main.removeCallbacks(giveUp)
        question?.let(screens::removeView)
        question = null
    }

    private fun gesture(path: Path, millis: Long, done: Done, twice: Boolean = false) {
        val gesture = GestureDescription.Builder().addStroke(GestureDescription.StrokeDescription(path, 0, millis))
        if (twice) gesture.addStroke(GestureDescription.StrokeDescription(path, millis + BETWEEN_MS, millis))
        val ended = { result: Ack ->
            ours = SystemClock.uptimeMillis()
            done(result)
        }
        val callback = object : GestureResultCallback() {
            override fun onCompleted(gesture: GestureDescription?) = ended(Ack.DONE)
            override fun onCancelled(gesture: GestureDescription?) = ended(Ack.FAILED)
        }
        // Se o Android não avisar que o gesto terminou, o próximo toque da pessoa ainda conta.
        ours = SystemClock.uptimeMillis() + 2 * millis + BETWEEN_MS + 1_000
        if (!dispatchGesture(gesture.build(), callback, null)) ended(Ack.FAILED)
    }

    /** O campo que a pessoa (ou um toque anterior) deixou selecionado. */
    private fun focused() = findFocus(AccessibilityNodeInfo.FOCUS_INPUT)?.takeIf { it.refresh() }

    /**
     * Quem comanda toca no campo e já escreve, e o aplicativo leva um instante para selecioná-lo: antes disso, o texto não teria
     * onde entrar ou iria para o campo de antes.
     */
    private fun onceSelected(done: Done, act: () -> Ack) {
        val since = SystemClock.uptimeMillis()
        val attempt = object : Runnable {
            override fun run() {
                // Entre o pedido e este instante, a transmissão pode ter terminado.
                if (Mirror.state?.phase != Phase.LIVE) return done(Ack.CANCELLED)
                if (SystemClock.uptimeMillis() - ours >= SETTLE_MS) {
                    freshen()
                    if (focused() != null) return done(act())
                    // Conferido depois de procurar: um aplicativo travado já gastou a espera.
                    if (SystemClock.uptimeMillis() - since > SELECT_MS) return done(Ack.FAILED)
                }
                pending = this
                main.postDelayed(this, 100)
            }
        }
        attempt.run()
    }

    private fun onField(action: (Box) -> Ack): Ack {
        val field = focused() ?: return Ack.FAILED
        if (secret(field) || sensitive(field.packageName)) return Ack.SENSITIVE
        return if (field.isEditable) action(Box(field)) else Ack.FAILED
    }

    /** O campo selecionado, para a página mostrar. De senha ou código, só diz que existe. */
    fun field(): Field? {
        freshen()
        val field = focused()?.takeIf { it.isEditable && !sensitive(it.packageName) } ?: return null
        val hint = (field.hintText ?: field.contentDescription)?.toString().orEmpty()
        val box = Box(field)
        return Field(hint, if (secret(field)) null else box.read().text, box.lines)
    }

    /** Quem lê e escreve num campo pelo mesmo caminho do teclado. */
    private interface Pen {
        fun read(): Draft?
        fun write(before: Draft, after: Draft): Boolean
    }

    /** Só este caminho dá o texto de verdade: o campo vazio não mistura nele a dica que mostra. Existe do Android 13 em diante. */
    @RequiresApi(33)
    private class Keyboard(private val line: InputMethod.AccessibilityInputConnection) : Pen {
        override fun read(): Draft? {
            val around = line.getSurroundingText(MAX_FIELD, MAX_FIELD, 0) ?: return null
            val start = minOf(around.selectionStart, around.selectionEnd)
            val end = maxOf(around.selectionStart, around.selectionEnd)
            // Num texto maior do que se pediu, faltaria uma ponta.
            val whole = around.offset <= 0 && start in 0 until MAX_FIELD && around.text.length - end < MAX_FIELD
            return if (whole) Draft(around.text.toString(), start, end) else null
        }

        override fun write(before: Draft, after: Draft): Boolean {
            val (from, to, added) = before.changeTo(after)
            if (before.start != from || before.end != to) line.setSelection(from, to)
            line.commitText(added, 1, null)
            if (after.start != from + added.length) line.setSelection(after.start, after.end)
            // O que o teclado do celular ainda sublinha seria trocado pelo texto novo: confere se ficou como devia.
            return read()?.text == after.text
        }
    }

    /** Um campo de texto. [selected]: é nele que se escreve agora. */
    private inner class Box(private val node: AccessibilityNodeInfo, private val selected: Boolean = true) {
        private val pen: Pen? =
            if (Build.VERSION.SDK_INT >= 33 && selected && editor(node) != null) inputMethod?.currentInputConnection?.let(::Keyboard) else null

        val lines get() = node.isMultiLine || (selected && (editor(node)?.inputType ?: 0) and InputType.TYPE_TEXT_FLAG_MULTI_LINE != 0)

        fun read(): Draft {
            pen?.read()?.let { return it }
            // Num campo comum do Android, sem nada escrito não há seleção possível, seja qual for o texto que ele mostre.
            val selectable = node.className != "android.widget.EditText" ||
                AccessibilityNodeInfo.AccessibilityAction.ACTION_SET_SELECTION in node.actionList
            val text = written(node.text, node.hintText, node.isShowingHintText, selectable)
            val start = node.textSelectionStart.takeIf { it in 0..text.length } ?: text.length
            return Draft(text, start, node.textSelectionEnd.takeIf { it in start..text.length } ?: start)
        }

        fun edit(change: (Draft) -> Draft): Ack {
            val before = read()
            val after = change(before)
            return result(after.text == before.text || pen?.write(before, after) == true || put(after))
        }

        /** Troca o texto inteiro. Serve quando o caminho do teclado não existe ou não deu o resultado certo. */
        private fun put(after: Draft): Boolean {
            val whole = Bundle().apply { putCharSequence(AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE, after.text) }
            if (!node.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, whole)) return false
            // O Android leva o cursor para o fim do texto, e a pessoa pode estar escrevendo no meio.
            if (after.start < after.text.length) {
                node.performAction(
                    AccessibilityNodeInfo.ACTION_SET_SELECTION,
                    Bundle().apply {
                        putInt(AccessibilityNodeInfo.ACTION_ARGUMENT_SELECTION_START_INT, after.start)
                        putInt(AccessibilityNodeInfo.ACTION_ARGUMENT_SELECTION_END_INT, after.end)
                    },
                )
            }
            return true
        }

        fun enter() = result(Build.VERSION.SDK_INT >= 30 && node.performAction(AccessibilityNodeInfo.AccessibilityAction.ACTION_IME_ENTER.id))
    }

    /** O que o aplicativo diz ao teclado sobre o campo em que se escreve agora. Antes do Android 13 não se sabe. */
    private fun editor(field: AccessibilityNodeInfo): EditorInfo? =
        if (Build.VERSION.SDK_INT < 33) null
        else inputMethod?.takeIf { it.currentInputStarted }?.currentInputEditorInfo?.takeIf { it.packageName == field.packageName?.toString() }

    private fun press(key: Command.Key): Ack = onField { box ->
        when (key) {
            Command.Key.ERASE -> box.edit(Draft::eraseLetter)
            Command.Key.WORD -> box.edit(Draft::eraseWord)
            Command.Key.CLEAR -> box.edit { it.type("", Command.Into.ALL) }
            Command.Key.LINE -> if (box.lines) box.newLine() else Ack.ONELINE
            Command.Key.ENTER -> when {
                box.lines -> box.newLine()
                submitInSight() -> Ack.BUTTON
                // Antes do Android 11 não há como: resta a tecla do teclado que aparece no celular.
                else -> box.enter()
            }
        }
    }

    private fun Box.newLine() = edit { it.type("\n", Command.Into.CURSOR) }

    /** Num formulário, Enter aciona o botão sem que ninguém toque nele: com um de pagar ou enviar à vista, não vale. */
    private fun submitInSight() =
        rootInActiveWindow?.let { root -> texts(root) { true }.any(Sensitive::submits) } ?: true

    /** O que está naquele ponto. Nulo enquanto não há janela para ler: um aplicativo está abrindo ou travou. */
    private fun look(at: Pair<Float, Float>): Sight? {
        val x = at.first.toInt()
        val y = at.second.toInt()
        val window = windows.filter { it.covers(x, y) }.maxByOrNull { it.layer } ?: return null
        val root = window.root ?: return null
        val app = root.packageName?.toString() ?: return null
        // Do sistema, só os avisos da barra de notificações: nem os controles dela, nem as perguntas do Android.
        if (if (app == Sensitive.SYSTEM_UI) !inNotification(root, x, y) else sensitive(app)) {
            return Sight(Spot(window.id, Sensitive.Where.OFF, emptyList(), false), root, app)
        }
        val where = when {
            window.type == AccessibilityWindowInfo.TYPE_INPUT_METHOD -> Sensitive.Where.KEYBOARD
            app == home -> Sensitive.Where.HOME
            else -> Sensitive.Where.APP
        }
        val (loose, buttons) = texts(root) { it.covers(x, y) }.let { it.first() to it.drop(1) }
        return Sight(Spot(window.id, where, loose + buttons.flatten(), buttons.isNotEmpty()), root, app)
    }

    /** Por que não mexer ali, ou nulo. Na dúvida, não. [since]: quando se começou a olhar. */
    private fun refusal(sight: Sight?, since: Long, tapping: Boolean, hold: Boolean = false): Refusal? {
        // Um aplicativo que abre ou travou demora a dizer o que mostra, ou nem diz: o que a pessoa via quando clicou pode já ter mudado.
        fun late() = SystemClock.uptimeMillis() - since > LOOK_LIMIT_MS
        if (sight == null || late()) return Refusal(Ack.EXPIRED)
        val never = Refusal(Ack.SENSITIVE)
        // Com um campo de senha selecionado, nem o teclado pode ser tocado daqui.
        if (sight.spot.where == Sensitive.Where.OFF || focused()?.let(::secret) == true) return never
        if (late()) return Refusal(Ack.EXPIRED)
        val spot = sight.spot
        if (!tapping) return never.takeIf { Sensitive.slider(spot.labels) }
        if (spot.where == Sensitive.Where.KEYBOARD && Sensitive.finishes(spot.labels) && submitInSight()) return Refusal(Ack.BUTTON)
        if (spot.where == Sensitive.Where.HOME && opensSensitive(spot.labels)) return never
        return Sensitive.tap(spot.labels, spot.where, hold)
    }

    /** Ícone de um aplicativo em que não se mexe daqui: abri-lo também fica para a pessoa. */
    private fun opensSensitive(labels: List<String>) =
        labels.any(Sensitive::named) ||
            launchers().any { Sensitive.app(it.activityInfo.packageName, packageName) && Sensitive.isIcon(labels, labelOf(it)) }

    private fun sensitive(app: CharSequence?) = app.toString().let { Sensitive.app(it, packageName, nameOf(it)) }

    /** O nome do aplicativo para a pessoa. */
    private fun nameOf(app: String) = try {
        packageManager.getApplicationLabel(packageManager.getApplicationInfo(app, 0)).toString()
    } catch (_: PackageManager.NameNotFoundException) {
        ""
    }

    /** O que está escrito na parte da janela que [wanted] aceita: primeiro os textos soltos, depois os de cada botão. */
    private fun texts(root: AccessibilityNodeInfo, wanted: (AccessibilityNodeInfo) -> Boolean): List<List<String>> {
        val loose = ArrayList<String>()
        val found = arrayListOf<List<String>>(loose)
        val screen = root.box().area()
        var left = MAX_NODES
        fun read(node: AccessibilityNodeInfo, outer: MutableList<String>?) {
            if (left-- <= 0 || (outer == null && !(node.isVisibleToUser && wanted(node)))) return
            // Um fundo tocável do tamanho da tela não é um botão com tudo que há nela.
            val button = outer ?: if (node.isClickable && node.box().area() < screen / 3) ArrayList<String>().also(found::add) else null
            // O que a pessoa escreveu num campo não é nome de botão.
            listOfNotNull(node.text.takeUnless { node.isEditable }, node.contentDescription).mapTo(button ?: loose) { it.toString() }
            for (i in 0 until node.childCount) node.getChild(i)?.let { read(it, button) }
        }
        read(root, null)
        return found
    }

    /** Percorre a janela de fora para dentro. [enter] diz se vale olhar também o que há dentro daquela parte. */
    private fun walk(root: AccessibilityNodeInfo, enter: (AccessibilityNodeInfo) -> Boolean) {
        var left = MAX_NODES
        fun visit(node: AccessibilityNodeInfo) {
            if (left-- <= 0 || !enter(node)) return
            for (i in 0 until node.childCount) node.getChild(i)?.let(::visit)
        }
        visit(root)
    }

    private fun inNotification(root: AccessibilityNodeInfo, x: Int, y: Int): Boolean {
        var found = false
        walk(root) { node ->
            if (!found && node.isVisibleToUser && node.covers(x, y)) found = node.viewIdResourceName?.substringAfter("id/") == NOTIFICATION_ROW
            !found && node.covers(x, y)
        }
        return found
    }

    /** O que está escrito no alto da janela, onde os aplicativos põem o nome da conversa ou da tela. */
    private fun headings(root: AccessibilityNodeInfo): List<Heading> {
        val limit = headOf(root)
        val found = ArrayList<Heading>()
        walk(root) { node ->
            val box = node.box()
            val near = node.isVisibleToUser && box.top <= limit
            val text = node.text.takeUnless { node.isEditable }
            val said = text ?: node.contentDescription
            if (near && box.centerY() <= limit && !said.isNullOrBlank()) {
                found += Heading(said.toString(), node.viewIdResourceName.orEmpty(), text == null, box.left, box.top)
            }
            near
        }
        return found
    }

    private fun headOf(root: AccessibilityNodeInfo) = root.box().top + (HEAD_DP * resources.displayMetrics.density).toInt()

    /** O que está escrito no campo daquela janela, ou nulo se não houver nada. */
    private fun message(root: AccessibilityNodeInfo): String? {
        var field = focused()?.takeIf { it.windowId == root.windowId && it.isEditable }
        val selected = field != null
        if (field == null) walk(root) { node ->
            if (field == null && node.isEditable && node.isVisibleToUser) field = node
            field == null
        }
        return field?.takeUnless(::secret)?.let { Box(it, selected).read().text.ifBlank { null } }
    }

    private fun secret(field: AccessibilityNodeInfo): Boolean {
        val editor = editor(field).takeIf { field.isFocused }
        val said = listOfNotNull(field.hintText, field.contentDescription, field.labeledBy?.text, editor?.hintText, editor?.label)
        return field.isPassword || isSecretType(field.inputType) || isSecretType(editor?.inputType ?: 0) || Sensitive.field(said.joinToString(" "))
    }

    private fun isSecretType(type: Int) = type and (InputType.TYPE_MASK_CLASS or InputType.TYPE_MASK_VARIATION) in SECRET_TYPES

    private fun result(worked: Boolean) = if (worked) Ack.DONE else Ack.FAILED

    /** Uma janela do fabricante só nas bordas tem, pelos limites, o tamanho da tela inteira: quando dá, vale a área exata. */
    private fun AccessibilityWindowInfo.covers(x: Int, y: Int) =
        if (Build.VERSION.SDK_INT >= 33) Region().also(::getRegionInScreen).contains(x, y)
        else Rect().also(::getBoundsInScreen).contains(x, y)

    private fun View.covers(at: Pair<Float, Float>): Boolean {
        val (left, top) = IntArray(2).also(::getLocationOnScreen)
        return Rect(left, top, left + width, top + height).contains(at.first.toInt(), at.second.toInt())
    }

    private fun AccessibilityNodeInfo.box() = Rect().also(::getBoundsInScreen)
    private fun AccessibilityNodeInfo.covers(x: Int, y: Int) = box().contains(x, y)
    private fun Rect.area() = width().toLong() * height()

    companion object {
        /** O serviço ligado pela pessoa nas configurações de acessibilidade, ou nulo. */
        @Volatile
        var current: ControlService? = null
            private set

        private const val KEEP_ON = WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
        private const val TAP_MS = 60L
        private const val BETWEEN_MS = 100L
        private const val HOLD_MS = 800L
        private const val SETTLE_MS = 400L
        private const val SELECT_MS = 1_000L
        private const val QUESTION_MS = 30_000L
        private const val LOOK_LIMIT_MS = 2_000L
        private const val MAX_NODES = 400
        private const val MAX_SURVEYED = 2_000
        /** Menos que o que o porteiro espera por um comando (CommandGate.RUN_LIMIT_MS). */
        private const val SURVEY_LIMIT_MS = 2_500L
        /** Num celular simples, um aplicativo pesado leva segundos. Também menos que o porteiro (CommandGate.OPEN_LIMIT_MS). */
        private const val OPENING_MS = 6_000L
        private const val ARRIVES_MS = 2_500L
        /** O número do aviso, que nenhum outro deste aplicativo usa. */
        private const val OFFER = 7
        private const val OFFER_MS = 2 * 60_000L
        /** Com mais do que isto a cobrir, sobraria pouco para ver. */
        private const val MAX_HIDDEN = 40
        private val LAUNCH = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        private const val MAX_FIELD = 20_000
        /** A barra de status e a do aplicativo, com folga. */
        private const val HEAD_DP = 100
        private const val NOTIFICATION_ROW = "expandableNotificationRow"
        private val SECRET_TYPES = setOf(
            InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD,
            InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_VISIBLE_PASSWORD,
            InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_WEB_PASSWORD,
            InputType.TYPE_CLASS_NUMBER or InputType.TYPE_NUMBER_VARIATION_PASSWORD,
        )
    }
}
