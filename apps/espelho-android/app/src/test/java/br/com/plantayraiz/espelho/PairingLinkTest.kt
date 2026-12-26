package br.com.plantayraiz.espelho

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class PairingLinkTest {
    private val code = "0123456789abcdef0123456789abcdef"

    @Test fun `le o codigo do QR e do botao da pagina`() {
        assertEquals(code, PairingLink.codeFrom("https://plantayraiz.com.br/espelhamento/celular#s=$code"))
        assertEquals(code, PairingLink.codeFrom("https://plantayraiz.com.br/espelhamento/celular/#s=$code"))
        assertEquals(code, PairingLink.codeFrom("plantayraizespelho://parear?s=$code"))
    }

    @Test fun `ignora qualquer outro endereco ou codigo malformado`() {
        listOf(
            null, "", "texto", "https://plantayraiz.com.br/espelhamento/celular",
            "https://plantayraiz.com.br/espelhamento/celular#s=",
            "https://plantayraiz.com.br/espelhamento/celular#s=${code.uppercase()}",
            "https://plantayraiz.com.br/espelhamento/celular#s=${code}00",
            "https://plantayraiz.com.br/espelhamento/celular?s=$code",
            "https://plantayraiz.com.br/outra#s=$code",
            "http://plantayraiz.com.br/espelhamento/celular#s=$code",
            "https://plantayraiz.com.br.exemplo.test/espelhamento/celular#s=$code",
            "https://plantayraiz.com.br:8443/espelhamento/celular#s=$code",
            "https://plantayraiz.com.br@exemplo.test/espelhamento/celular#s=$code",
            "plantayraizespelho://outro?s=$code", "outroapp://parear?s=$code", "javascript:alert(1)#s=$code",
            PairingLink.SCAN, "${PairingLink.SCAN}?s=$code",
        ).forEach { assertNull("$it", PairingLink.codeFrom(it)) }
    }
}
