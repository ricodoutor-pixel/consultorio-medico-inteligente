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
  const limited = await rateLimit({ bucket: "activity_cardio", key: authed.userId, maxHits: 12, windowSeconds: 60, cors: corsHeaders })
  if (limited) return limited

  try {
    let { 
      activityType, 
      distanceKm, 
      timeMinutes, 
      speedKmh, 
      calories, 
      steps, 
      stairs 
    } = await req.json()
    const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? Math.max(0, Math.min(n, 100000)) : 0 }
    const ALLOWED = ["corrida","caminhada","bicicleta","ciclismo","natação","natacao","escada","musculação","musculacao","outro","running","walking","cycling"]
    const at = String(activityType ?? "").toLowerCase().trim()
    activityType = ALLOWED.includes(at) ? at : "outro"
    distanceKm = num(distanceKm); timeMinutes = num(timeMinutes); speedKmh = num(speedKmh)
    calories = num(calories); steps = num(steps); stairs = num(stairs)

    if (!GEMINI_API_KEY) {
      throw new Error("API Key not configured")
    }

    // Sem tempo, ou sem nenhuma medida de esforço (distância, passos, escadas; musculação dispensa distância)
    const semMedida = !(Number(distanceKm) > 0) && !(Number(steps) > 0) && !(Number(stairs) > 0) && !["musculação", "musculacao"].includes(String(activityType))
    if (!(Number(timeMinutes) > 0) || semMedida) {
      return new Response(JSON.stringify(insufficientSampleResult("registre a atividade novamente com o GPS ligado do início ao fim.")), { headers: { ...corsHeaders, "Content-Type": "application/json" } })
    }

    const systemInstruction = `Você é um Cardiologista do Esporte e Médico do Sistema Endocanabinoide, e também interpreta a Enfª Brisa.
Sua tarefa é avaliar um treino finalizado pelo paciente e gerar um laudo de impacto cardiovascular e de liberação de endocanabinoides endógenos (Anandamida), conhecida por gerar o "Barato do Corredor" (Runner's High) e possuir papel anti-inflamatório.

DADOS RECEBIDOS:
- Modalidade: ${activityType}
- Distância: ${distanceKm} km
- Tempo: ${timeMinutes} minutos
- Velocidade Média: ${speedKmh} km/h
- Calorias Queimadas: ${calories} kcal
- Passos Totais: ${steps}
- Escadas (Andares): ${stairs}

INSTRUÇÕES DE RESPOSTA:
Retorne EXATAMENTE UM JSON VÁLIDO com a seguinte estrutura:
{
  "diagnosis": "<1 a 3 frases em linguagem simples com os achados possíveis ou sugestivos; nunca um diagnóstico>",
  "findings": ["Achado 1: Gasto calórico excelente.", "Achado 2: Velocidade adequada."],
  "needsMedicalReview": true ou false (true quando houver alteração que mereça avaliação médica),
  "brisaSpeech": "Texto motivacional, carinhoso e focado em recuperação, hidratação e sinais do corpo, lido pela Enfª Brisa."
}
${TRIAGE_PROMPT_RULES}`;

    const requestBody = {
      system_instruction: { parts: [{ text: systemInstruction }] },
      contents: [
        {
          role: "user",
          parts: [{ text: "Analise meu último treino e gere o laudo cardiovascular." }]
        }
      ],
      generationConfig: {
        temperature: 0.2,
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
        diagnosis: "Treino registrado com sucesso. Seu coração agradece pelo esforço cardiovascular contínuo.",
        findings: [`Tempo: ${timeMinutes}min`, `Calorias: ${calories}`],
        isDangerous: false,
        brisaSpeech: "Parabéns pelo treino! Seu corpo liberou muita endorfina e endocanabinoides. Não se esqueça de se hidratar bem agora!"
      };
    }

    return new Response(JSON.stringify(applyExamTriageSafety(parsedResponse, { brisaHint: "registre a atividade novamente com o GPS ligado do início ao fim." })), {
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    })

  } catch (error) {
    console.error("Error in analyze-activity-cardio:", error)
    return new Response(
      JSON.stringify({ error: error.message }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
};
