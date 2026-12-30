package br.com.plantayraiz.espelho

import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject

/** Tudo que o computador pode pedir. Não há outro tipo de comando: nem shell, nem instalação, nem arquivos. */
sealed interface Command {
    /**
     * Posições de 0 a 1 dentro da imagem transmitida. [hold] segura o dedo e [twice] dá dois toques seguidos; [sure] vem de
     * uma pergunta que a pessoa respondeu no computador (Question.ticket); [again] é o segundo clique de um clique duplo.
     */
    data class Tap(
        val x: Double, val y: Double, val hold: Boolean = false, val twice: Boolean = false, val sure: String? = null, val again: Boolean = false,
    ) : Command
    data class Swipe(val fromX: Double, val fromY: Double, val toX: Double, val toY: Double, val millis: Long) : Command
    data class Type(val text: String, val into: Into = Into.CURSOR) : Command
    data class Press(val key: Key) : Command
    data class Go(val place: Place) : Command
    /** Abre o aplicativo com este nome, o que aparece embaixo do ícone. */
    data class Open(val app: String) : Command
    /** Não mexe em nada: pergunta o que, na tela, não pode ir na imagem para a Enfª Brisa. */
    data object Look : Command
    /** Toca como um despertador, para a pessoa vir ver algo urgente, ou para de tocar. */
    data class Alarm(val on: Boolean) : Command
    /** A pessoa foi descansar e a Enfª Brisa confere as mensagens (modo noite da página), ou voltou. */
    data class Night(val on: Boolean) : Command

    /** Onde o texto entra: no cursor, depois de tudo que já está escrito ou no lugar de tudo. */
    enum class Into { CURSOR, END, ALL }
    enum class Key { ERASE, WORD, CLEAR, LINE, ENTER }
    enum class Place { BACK, HOME, RECENTS, NOTIFICATIONS, LOCK }
}

/** Resposta a cada comando. Só DONE quer dizer que ele aconteceu no celular. */
enum class Ack {
    DONE,
    /** O Android não conseguiu executar. */
    FAILED,
    /** Formato, tipo ou valor fora do combinado. */
    INVALID,
    /** Número repetido ou anterior ao último. */
    REPLAY,
    /** Chegou ou esperou tempo demais. */
    EXPIRED,
    /** Mirado numa orientação que a tela já deixou. */
    TURNED,
    /** Senha, pagamento, configurações e afins: só com o dedo da pessoa, no próprio celular. */
    SENSITIVE,
    /** Enter enviaria ou pagaria sem que ninguém tocasse no botão: é nele que se toca. */
    BUTTON,
    /** O campo só aceita uma linha. */
    ONELINE,
    /** Não há aplicativo com esse nome. */
    NOAPP,
    /** Enviar, excluir, confirmar e afins: falta a pessoa confirmar no computador. Vai junto o que ela precisa ler. */
    ASK,
    /** O mesmo, com a confirmação reservada ao dedo dela: o celular já está perguntando. */
    FINGER,
    /** Fila cheia. */
    BUSY,
    /** Estava na fila quando a autorização acabou. */
    CANCELLED,
    /** Sem autorização, ou feito para outra sessão ou para uma autorização anterior. */
    OFF,
}

/** O que vai junto com uma resposta: a pergunta, com ASK e FINGER; o que cobrir, com DONE, depois de um Look. */
sealed interface Detail
data class Cover(val parts: List<Part>) : Detail
/** Um pedaço da imagem transmitida, de 0 a 1. */
data class Part(val x: Double, val y: Double, val width: Double, val height: Double)

/** Resposta do Android a um comando. */
typealias Done = (Ack, Detail?) -> Unit

operator fun Done.invoke(ack: Ack) = invoke(ack, null)

/** O campo selecionado no celular. O texto é nulo em campo de senha ou de código: dele, só se sabe que existe. */
data class Field(val hint: String, val text: String?, val lines: Boolean)

/**
 * Porteiro dos comandos. Só passa o que pertence à autorização de agora, é recente, nunca foi visto e mira a tela na
 * orientação atual. Executa um por vez; quando a autorização acaba, a fila é cancelada. Usa uma thread só.
 *
 * Os relógios dos dois aparelhos não são comparáveis. Por isso a validade é medida só pelo do celular: ele numera cada
 * segundo, o computador devolve o último número que viu, e o celular sabe quando o emitiu.
 */
class CommandGate(
    private val session: String,
    private val now: () -> Long,
    private val random: () -> String,
    private val say: (JSONObject) -> Unit,
    private val execute: (Command, Done) -> Unit,
) {
    private class Item(val seq: Long, val command: Command, val tick: Long, val geometry: Long)

    /** Muda a cada autorização: um comando da anterior nunca vale na seguinte. */
    private var epoch: String? = null
    private var lastSeq = 0L
    private var video = Size(0, 0)
    private var rotation = 0
    private var geometry = 0L
    private var tick = 0L
    private val tickTimes = LinkedHashMap<Long, Long>()
    private val queue = ArrayDeque<Item>()
    private var running: Item? = null
    private var runningSince = 0L

    /** O último aviso sobre o campo selecionado. */
    private var shown = ""

    /** Quando se avisou que a pessoa está com o celular na mão. */
    private var touchedAt: Long? = null

    val isOpen get() = epoch != null

    /** A pessoa ligou a chave no celular. */
    fun open() {
        if (isOpen) return
        epoch = random()
        lastSeq = 0
        shown = ""
        count()
        announce()
    }

    /** Chave desligada, serviço retirado ou transmissão encerrada. Nada que esteja na fila é executado depois disto. */
    fun close() {
        if (!isOpen) return
        epoch = null
        val pending = listOfNotNull(running) + queue
        running = null
        queue.clear()
        pending.forEach { answer(it.seq, Ack.CANCELLED) }
        say(JSONObject().put("t", "control").put("on", false))
    }

    /** A imagem mudou de tamanho ou a tela girou: coordenadas anteriores deixam de valer. */
    fun turned(video: Size, rotation: Int) {
        if (video == this.video && rotation == this.rotation) return
        this.video = video
        this.rotation = rotation
        geometry++
        if (isOpen) announce()
    }

    /** Conta à página o que está escrito no campo selecionado, para a pessoa conferir. Nulo: nenhum. Só fala quando muda. */
    fun field(now: Field?) {
        if (!isOpen) return
        val message = JSONObject().put("t", "field").put("on", now != null)
        if (now != null) {
            message.put("hint", now.hint.take(Sensitive.MAX_LABEL)).put("lines", now.lines).put("secret", now.text == null)
                .putOpt("text", now.text?.takeLast(MAX_SHOWN)).put("more", (now.text?.length ?: 0) > MAX_SHOWN)
        }
        if (message.toString() == shown) return
        shown = message.toString()
        say(message)
    }

    /** A pessoa tocou na tela com o próprio dedo. Um aviso de vez em quando basta. */
    fun touched() {
        if (!isOpen || touchedAt?.let { now() - it < TOUCHED_MS } == true) return
        touchedAt = now()
        say(JSONObject().put("t", "person"))
    }

    /** Uma vez por segundo. */
    fun beat() {
        if (!isOpen) return
        count()
        say(JSONObject().put("t", "tick").put("n", tick))
        // O Android nem sempre avisa que um gesto terminou; a fila não pode parar por isso.
        running?.let { if (now() - runningSince > if (it.command is Command.Open) OPEN_LIMIT_MS else RUN_LIMIT_MS) finished(it, Ack.FAILED) }
    }

    fun receive(message: JSONObject) {
        // Sem número não há a quem responder.
        val seq = message.whole("seq") ?: return
        if (!isOpen || message.opt("session") != session || message.opt("epoch") != epoch) return answer(seq, Ack.OFF)
        if (seq <= lastSeq) return answer(seq, Ack.REPLAY)
        // Gasto mesmo se for recusado adiante.
        lastSeq = seq
        val item = parse(seq, message) ?: return answer(seq, Ack.INVALID)
        refusal(item)?.let { return answer(seq, it) }
        if (queue.size >= MAX_WAITING) return answer(seq, Ack.BUSY)
        queue.addLast(item)
        next()
    }

    private fun next() {
        while (running == null) {
            val item = queue.removeFirstOrNull() ?: return
            // Conferido de novo: esperar na fila também envelhece, e a tela pode ter girado.
            val late = refusal(item)
            if (late != null) {
                answer(item.seq, late)
                continue
            }
            running = item
            runningSince = now()
            execute(item.command) { ack, detail -> finished(item, ack, detail) }
        }
    }

    private fun finished(item: Item, ack: Ack, detail: Detail? = null) {
        if (running !== item) return
        running = null
        answer(item.seq, ack, detail)
        next()
    }

    private fun refusal(item: Item): Ack? {
        val issued = tickTimes[item.tick] ?: return Ack.EXPIRED
        if (now() - issued > VALID_MS) return Ack.EXPIRED
        val aimed = item.command is Command.Tap || item.command is Command.Swipe
        return if (aimed && item.geometry != geometry) Ack.TURNED else null
    }

    private fun count() {
        tickTimes[++tick] = now()
        if (tickTimes.size > TICKS_KEPT) tickTimes.remove(tickTimes.keys.first())
    }

    private fun announce() = say(
        JSONObject().put("t", "control").put("on", true).put("session", session).put("epoch", epoch).put("tick", tick)
            .put("geometry", geometry).put("width", video.width).put("height", video.height),
    )

    private fun answer(seq: Long, ack: Ack, detail: Detail? = null) {
        val message = JSONObject().put("t", "ack").put("seq", seq).put("result", ack.name.lowercase())
        when (detail) {
            is Question -> message.put("label", detail.label).put("kind", detail.kind.name.lowercase()).put("app", detail.app)
                .putOpt("title", detail.title).put("chat", detail.chat).putOpt("sure", detail.ticket)
                .putOpt("text", detail.text?.take(MAX_SHOWN)).put("more", (detail.text?.length ?: 0) > MAX_SHOWN)
            is Cover -> message.put("cover", JSONArray(detail.parts.map { JSONArray(listOf(it.x, it.y, it.width, it.height).map(::short)) }))
            null -> Unit
        }
        say(message)
    }

    /** Menos de um décimo de ponto da tela de diferença, e a lista inteira cabe numa mensagem. */
    private fun short(place: Double) = Math.round(place * 10_000) / 10_000.0

    private fun parse(seq: Long, message: JSONObject): Item? = try {
        val command = when (message.opt("do")) {
            "tap" -> Command.Tap(
                message.unit("x"), message.unit("y"), message.flag("hold"), message.flag("twice"), message.label("sure"), message.flag("again"),
            ).takeUnless { it.hold && it.twice } ?: throw JSONException("twice")
            "swipe" -> Command.Swipe(
                message.unit("x"), message.unit("y"), message.unit("toX"), message.unit("toY"),
                message.whole("ms")?.takeIf { it in SWIPE_MS } ?: throw JSONException("ms"),
            )
            "type" -> Command.Type(
                (message.opt("text") as? String)?.takeIf { it.length in 1..MAX_TEXT && it.none { c -> c.isISOControl() && c != '\n' } }
                    ?: throw JSONException("text"),
                if (message.has("into")) message.one("into") else Command.Into.CURSOR,
            )
            "key" -> Command.Press(message.one("key"))
            "go" -> Command.Go(message.one("to"))
            "open" -> Command.Open(message.label("app")?.takeIf(String::isNotBlank) ?: throw JSONException("app"))
            "look" -> Command.Look
            "alarm" -> Command.Alarm(message.switch())
            "night" -> Command.Night(message.switch())
            else -> throw JSONException("do")
        }
        Item(seq, command, message.whole("tick") ?: throw JSONException("tick"), message.whole("geometry") ?: throw JSONException("geometry"))
    } catch (_: JSONException) {
        null
    }

    private fun JSONObject.whole(name: String): Long? = when (val value = opt(name)) {
        is Int -> value.toLong()
        is Long -> value
        else -> null
    }?.takeIf { it > 0 }

    /** NaN e infinito também ficam de fora. */
    private fun JSONObject.unit(name: String): Double =
        (opt(name) as? Number)?.toDouble()?.takeIf { it in 0.0..1.0 } ?: throw JSONException(name)

    private fun JSONObject.switch(): Boolean = opt("on") as? Boolean ?: throw JSONException("on")

    /** Ausente ou verdadeiro. */
    private fun JSONObject.flag(name: String): Boolean =
        has(name).also { if (it && opt(name) != true) throw JSONException(name) }

    /** Um dos valores de [T], em minúsculas. */
    private inline fun <reified T : Enum<T>> JSONObject.one(name: String): T =
        enumValues<T>().firstOrNull { it.name.lowercase() == opt(name) } ?: throw JSONException(name)

    /** Ausente ou um texto curto. */
    private fun JSONObject.label(name: String): String? =
        if (!has(name)) null else (opt(name) as? String)?.takeIf { it.length in 1..Sensitive.MAX_LABEL } ?: throw JSONException(name)

    companion object {
        const val VALID_MS = 3_000L
        const val RUN_LIMIT_MS = 3_000L
        /** Menos do que a página espera por uma resposta (mirror-control.ts, ANSWER_LIMIT_MS). */
        const val OPEN_LIMIT_MS = 7_000L
        const val MAX_WAITING = 4
        const val MAX_TEXT = 500
        /** Do texto de um campo, o que cabe num aviso à página. */
        const val MAX_SHOWN = 1_000
        val SWIPE_MS = 80L..1_000L
        private const val TICKS_KEPT = 6
        private const val TOUCHED_MS = 30_000L
    }
}

/**
 * Ponto da imagem (0 a 1) no pixel da tela, na orientação atual. O Android centraliza a tela dentro do vídeo, que tem
 * lados múltiplos de 16; a borda fina que sobra é descontada.
 */
fun pointOnDisplay(x: Double, y: Double, video: Size, display: Size): Pair<Float, Float> {
    val scale = fit(video, display)
    fun place(at: Double, videoSide: Int, displaySide: Int): Float {
        val border = (videoSide - displaySide * scale) / 2
        return ((at * videoSide - border) / scale).coerceIn(0.0, displaySide - 1.0).toFloat()
    }
    return place(x, video.width, display.width) to place(y, video.height, display.height)
}

/** O caminho de volta: um retângulo da tela, em pixels, na imagem. Nulo se ficar fora dela. */
fun partOfPicture(left: Int, top: Int, right: Int, bottom: Int, video: Size, display: Size): Part? {
    val scale = fit(video, display)
    fun place(at: Int, videoSide: Int, displaySide: Int) =
        (((videoSide - displaySide * scale) / 2 + at.coerceIn(0, displaySide) * scale) / videoSide).coerceIn(0.0, 1.0)
    val (x, y) = place(left, video.width, display.width) to place(top, video.height, display.height)
    val (toX, toY) = place(right, video.width, display.width) to place(bottom, video.height, display.height)
    return if (toX > x && toY > y) Part(x, y, toX - x, toY - y) else null
}

private fun fit(video: Size, display: Size) = minOf(video.width.toDouble() / display.width, video.height.toDouble() / display.height)
