import { corsHeaders } from "../_shared/cors.ts"
import { applyExamTriageSafety, insufficientSampleResult, TRIAGE_PROMPT_RULES } from "../_shared/exam-triage-safety.ts"
import { callGeminiApiWithFallback } from "../_shared/gemini.ts"
import { requireAuthedUser, rateLimit, assertPayloadSize } from "../_shared/ai-guard.ts"

const GEMINI_API_KEY = Deno.env.get('GEMINI_API_KEY')

export const handler = async (req: Request): Promise<Response> => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }


  // 🔐 Requer sessão autenticada + rate limit (protege a chave paga de IA)
  const authed = await requireAuthedUser(req, corsHeaders)
  if (authed instanceof Response) return authed
  const limited = await rateLimit({ bucket: "tremor", key: authed.userId, maxHits: 12, windowSeconds: 60, cors: corsHeaders })
  if (limited) return limited

  try {
    const { frequencyHz, amplitudeRMS } = await req.json()

    if (frequencyHz === undefined || amplitudeRMS === undefined) {
      throw new Error("Missing frequency or amplitude data")
    }

    if (!GEMINI_API_KEY) {
      throw new Error("API Key not configured")
    }

    const fHz = Number(frequencyHz), amp = Number(amplitudeRMS)
    if (!Number.isFinite(fHz) || !Number.isFinite(amp) || fHz < 0.5 || fHz > 25 || amp <= 0.02 || amp > 50) {
      return new Response(JSON.stringify(insufficientSampleResult("repita a medição segurando o celular com o braço estendido por 20 segundos.")), { headers: { ...corsHeaders, "Content-Type": "application/json" } })
    }

    const systemInstruction = `Você é um neurologista especialista em distúrbios do movimento e também a Enfª Brisa (assistente acolhedora).
Você receberá a Frequência Dominante (Hz) e a Amplitude RMS de um tremor medido pelo acelerômetro de um smartphone mantido em postura estendida.

REFERÊNCIA CLÍNICA PARA TREMOR:
- 3 a 6 Hz: Tremor de Repouso (Pode sugerir Doença de Parkinson).
- 6 a 12 Hz: Tremor de Ação/Postural (Pode sugerir Tremor Essencial ou Ansiedade/Fisiológico exacerbado).
- Amplitude RMS < 0.5: Tremor fisiológico normal.
- Amplitude RMS 0.5 a 2.0: Tremor leve a moderado.
- Amplitude RMS > 2.0: Tremor severo.

INSTRUÇÕES DE RESPOSTA:
Retorne EXATAMENTE UM JSON VÁLIDO com a seguinte estrutura e nada mais:
{
  "diagnosis": "<1 a 3 frases em linguagem simples com os achados possíveis ou sugestivos; nunca um diagnóstico>",
  "findings": ["Achado 1 (ex: Frequência de 4Hz detectada)", "Achado 2 (ex: Amplitude moderada)"],
  "needsMedicalReview": true ou false (true quando houver alteração que mereça avaliação médica),
  "brisaSpeech": "Texto humano da Brisa orientando o paciente, sem jargões complexos."
}
${TRIAGE_PROMPT_RULES}`;

    const prompt = `Analise os seguintes dados do tremor: Frequência: ${frequencyHz} Hz, Amplitude RMS: ${amplitudeRMS}`;

    const requestBody = {
      system_instruction: {
        parts: [{ text: systemInstruction }]
      },
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.1,
        response_mime_type: "application/json"
      }
    };

    // Modelos gemini-1.5 foram desligados pelo Google; usa a cadeia atual com queda automática.
    const geminiRes = await callGeminiApiWithFallback(GEMINI_API_KEY || "", requestBody)
    if (!geminiRes.ok) {
      throw new Error(geminiRes.data?.error?.message || "Falha ao processar com a IA")
    }
    const result = geminiRes.data

    const aiResponseText = result.candidates[0].content.parts[0].text;
    let parsedResponse;
    
    try {
      parsedResponse = JSON.parse(aiResponseText.replace(/```json/g, '').replace(/```/g, '').trim());
    } catch (e) {
      parsedResponse = {
        diagnosis: "Análise processada com parâmetros padrão.",
        findings: [`Frequência: ${frequencyHz} Hz`, `Amplitude: ${amplitudeRMS}`],
        isDangerous: amplitudeRMS > 2,
        brisaSpeech: "Analisei seus tremores. Os resultados foram salvos no seu prontuário."
      };
    }

    return new Response(JSON.stringify(applyExamTriageSafety(parsedResponse, { brisaHint: "repita a medição segurando o celular com o braço estendido por 20 segundos." })), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })

  } catch (error) {
    console.error("Error in analyze-tremor:", error)
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
};
