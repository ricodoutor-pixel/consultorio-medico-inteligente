package br.com.plantayraiz.espelho

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import kotlin.math.abs

class GeometryTest {
    @Test fun `mantem a proporcao da tela, em pe e deitada`() {
        assertEquals(Size(576, 1280), videoSize(Size(1080, 2400)))
        assertEquals(Size(1280, 576), videoSize(Size(2400, 1080)))
        assertEquals(Size(720, 1280), videoSize(Size(1080, 1920)))
    }

    @Test fun `aparelhos reais cabem no limite, em multiplos de 16 e sem esticar`() {
        listOf(720 to 1600, 720 to 1520, 1080 to 2340, 1080 to 2408, 1440 to 3200, 1080 to 2520, 480 to 854, 1812 to 2176, 1600 to 2560, 540 to 960)
            .flatMap { (w, h) -> listOf(Size(w, h), Size(h, w)) }
            .forEach { display ->
                val video = videoSize(display)
                assertTrue("$display → $video", maxOf(video.width, video.height) <= MAX_VIDEO_SIDE)
                assertTrue("$display → $video", video.width % 16 == 0 && video.height % 16 == 0)
                assertEquals("orientação de $display", display.width > display.height, video.width > video.height)
                // A sobra é de no máximo meio bloco de 16 pixels por lado.
                val scale = minOf(1.0, MAX_VIDEO_SIDE.toDouble() / maxOf(display.width, display.height))
                assertTrue("$display → $video", abs(video.width - display.width * scale) <= 8 && abs(video.height - display.height * scale) <= 8)
            }
    }
}
