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
  const limited = await rateLimit({ bucket: "urine_dipstick", key: authed.userId, maxHits: 12, windowSeconds: 60, cors: corsHeaders })
  if (limited) return limited

  try {
    const { imageBase64, mimeType } = await req.json()
    const tooBig = assertPayloadSize(imageBase64, 12000000, corsHeaders)
    if (tooBig) return tooBig

    if (!imageBase64) {
      throw new Error("No image data provided")
    }

    if (!GEMINI_API_KEY) {
      throw new Error("API Key not configured")
    }

    const systemInstruction = `Você é um patologista clínico especializado em urinálise e também a Enfª Brisa.
Sua tarefa é analisar a imagem de uma tira reagente de urina (Dipstick de 10 parâmetros) sobre um fundo branco. Compare as cores dos 10 bloquinhos reagentes com os padrões comuns de tiras de urinálise e extraia os resultados.

Parâmetros (se visíveis):
1. Leucócitos
2. Nitrito
3. Urobilinogênio
4. Proteína
5. pH
6. Sangue Oculto
7. Gravidade Específica
8. Cetona
9. Bilirrubina
10. Glicose

INSTRUÇÕES DE RESPOSTA:
Retorne EXATAMENTE UM JSON VÁLIDO com a seguinte estrutura:
{
  "diagnosis": "<1 a 3 frases em linguagem simples com os achados possíveis ou sugestivos; nunca um diagnóstico>",
  "findings": ["Parâmetro X: [Valor estimado, ex: Negativo, Traços, +, ++, +++]"],
  "needsMedicalReview": true ou false (true quando houver alteração que mereça avaliação médica),
  "brisaSpeech": "Texto humanizado da Brisa orientando o paciente sobre o resultado do exame de urina."
}
${TRIAGE_PROMPT_RULES}`;

    const requestBody = {
      system_instruction: { parts: [{ text: systemInstruction }] },
      contents: [
        {
          role: "user",
          parts: [
            { text: "Leia esta tira reagente de urina e interprete os resultados." },
            { inline_data: { mime_type: mimeType || "image/jpeg", data: imageBase64 } }
          ]
        }
      ],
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
      console.error("Exam AI response unreadable", e);
      parsedResponse = { insufficientSample: true };
    }

    return new Response(JSON.stringify(applyExamTriageSafety(parsedResponse, { brisaHint: "tire uma nova foto da tira reagente com boa luz, sem sombra e com todas as cores visíveis." })), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })

  } catch (error) {
    console.error("Error in analyze-urine-dipstick:", error)
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
};
