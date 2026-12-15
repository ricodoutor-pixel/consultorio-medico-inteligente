// 🎙️ Brisa Voice Chat — Gemini no bastidor (porta-voz oficial Planta y Raiz)
// Mesma persona do fluxo WhatsApp, com consciência de tempo e leitura de BPM.

import { clinicSystemPrompt, geminiSpeech, lastTtsError, loadClinic } from "../_shared/brisa-clinic-voice.ts";
import {
  ADMIN_WAITING_KEY_STATUS, BRISA_WELCOME_VOICE, WHATSAPP_VOICE_MAX, googleNeuralSpeech, googleTtsCredentialDiagnosis,
  googleTtsCredentialKind, isWhatsAppVoiceSafe, lastGoogleTtsError, loadVoiceConfig, removeGreetingName, speechSafeText, voiceForAgent,
} from "../_shared/google-tts.ts";
import { handleClinicManagerRequest, type ClinicManagerRequest } from "../_shared/brisa-clinic-manager.ts";
import { processar_triagem_brisa } from "../_shared/brisa-ai.ts";
import { getCorsHeaders } from "../_shared/cors.ts";
import { GATEWAY_GEMINI_PRIMARY, GATEWAY_NO_REASONING } from "../_shared/gemini.ts";
import { EDILSON_ON_SUPERVISION, OT_FIRST_STEP_NOTICE } from "../_shared/clinic-info.ts";

/** Cérebro da Brisa por voz. Se o modelo não responder, cai no modelo padrão do gateway. */
const BRISA_VOICE_MODEL = "google/gemini-3.8-flash";
const MAX_REPLY_CHARS = 700;
// Gateway do Lovable desligado (independência, 01/12/2026): IA só pelo Gemini direto (GEMINI_API_KEY).
const LOVABLE_API_KEY = "";
const LOVABLE_URL = "https://ai.gateway.lovable.dev/v1/chat/completions";
const GEMINI_API_KEY = Deno.env.get("GOOGLE_GENERATIVE_AI_API_KEY") || Deno.env.get("GEMINI_API_KEY") || "";
const GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
/** Limite de cada tentativa rápida antes de passar para a próxima. */
const FAST_TIMEOUT_MS = 7000;
/** Do melhor para o mais estável; modelo que a chave não tem é pulado nas próximas chamadas. */
const VOICE_MODELS = ["gemini-3.8-flash", "gemini-3.6-flash", "gemini-2.5-flash"];
const missingModels = new Set<string>();

/** Corta a resposta no fim de uma frase, para a voz nunca parar no meio de uma palavra. */
function cortarEmFrase(texto: string, max: number): string {
  if (texto.length <= max) return texto;
  const trecho = texto.slice(0, max);
  const fim = Math.max(trecho.lastIndexOf(". "), trecho.lastIndexOf("? "), trecho.lastIndexOf("! "));
  return fim > max * 0.4 ? trecho.slice(0, fim + 1) : trecho.slice(0, trecho.lastIndexOf(" ")) + ".";
}

const EXAMES_DA_PAGINA = `EXAMES DA PÁGINA MONITORAMENTO DE SAÚDE (plantayraiz.com.br/monitoramento-saude)
São 11 exames de triagem feitos pelo próprio celular. Usar é gratuito; os exames lidos pela inteligência artificial pedem cadastro gratuito, e o resultado fica guardado em Meus Exames. Servem para acompanhar a saúde e levar informação ao médico. Nenhum dá diagnóstico nem substitui exame presencial. A leitura é feita de verdade na foto, no som ou no movimento enviado; se o material não serve, a Brisa pede para repetir em vez de dar resultado.
1. Monitor Cardíaco (batimentos): a pessoa cobre a câmera de trás e o flash com a ponta do dedo indicador e fica parada e em silêncio. A câmera percebe a variação de cor do sangue a cada batida e calcula os batimentos por minuto e a variabilidade da frequência, que ajuda a estimar o nível de estresse e de recuperação. Funciona melhor com pouca luz no ambiente. Em repouso, de 60 a 100 batimentos por minuto é o esperado para adultos.
2. Fundo de Olho: a pessoa fotografa o olho de perto com a câmera de trás, com boa luz, ou envia uma foto da galeria. A inteligência artificial lê a foto e descreve o que aparece. A retina só aparece com lente ou adaptador de fundoscopia no celular; sem ele, a leitura fica limitada à parte externa do olho, como vermelhidão ou opacidade, e a Brisa avisa que o fundo não pôde ser avaliado. Qualquer sinal de alerta precisa de oftalmologista.
3. Oximetria: a pessoa mede a saturação de oxigênio em um oxímetro de dedo e registra o valor na página, que classifica e orienta. A página não mede a saturação pela câmera. Valores a partir de 95 por cento são o esperado; abaixo de 90 é motivo para procurar atendimento.
4. Análise de pinta ou lesão de pele: a pessoa fotografa a pinta de perto, com boa luz e uma moeda ou régua ao lado para dar noção de tamanho. A inteligência artificial lê a foto pela regra ABCDE: assimetria, bordas, cor, diâmetro e evolução. Uma foto só não mostra evolução; o ideal é repetir em 30 dias. Pinta que muda de tamanho, cor ou formato, coça ou sangra precisa de dermatologista.
5. Mobilidade Articular: a pessoa escolhe a articulação, informa a dor de 0 a 10, apoia o celular, fica de lado para a câmera de corpo inteiro, vai até o limite do movimento e fica parada; a foto é tirada sozinha depois de uma contagem. A inteligência artificial estima o ângulo na foto, com margem de erro de cerca de 15 graus, e compara com a referência. Limitação ou dor forte pedem médico ou fisioterapeuta.
6. Estetoscópio Digital: grava o som do coração pelo microfone. É preciso um quarto em silêncio, tirar a capinha, encostar a parte de baixo do celular direto na pele do lado esquerdo do peito e ficar 15 segundos sem falar. Fone com microfone ou microfone de lapela melhora o resultado.
7. Ausculta Pulmonar: grava a respiração por 20 segundos com o microfone encostado no peito ou nas costas, respirando de boca aberta e dizendo trinta e três. A inteligência artificial procura sons como chiado.
8. Tremorometria: mede tremor das mãos pelo sensor de movimento do celular. A pessoa fica em pé, estende o braço para a frente segurando o aparelho e tenta manter o alvo no centro da tela. No iPhone é preciso aceitar a permissão de movimento.
9. Urinálise: lê tira reagente de urina, que a pessoa compra em farmácia. Molha a tira, coloca sobre papel branco, espera um minuto no cronômetro da página e fotografa de perto com o flash ligado. A leitura é pelas cores dos quadradinhos.
10. Acuidade Visual: teste de visão com a letra E. Celular a uns 40 centímetros, um olho coberto de cada vez, e a pessoa indica para que lado as pernas da letra apontam enquanto ela diminui.
11. Rastreador GPS Cardíaco: para caminhada ou corrida ao ar livre. Com a localização autorizada, registra trajeto, distância, velocidade, passos e calorias. É melhor não bloquear a tela durante a atividade.
Depois dos exames, a pessoa pode baixar o relatório em PDF na própria página e levar para a consulta.`;

const FLUXOS_DA_PLATAFORMA = `COMO A PLANTA Y RAIZ FUNCIONA
- Cadastro gratuito, em menos de um minuto. Paciente: plantayraiz.com.br/cadastro. Médico e profissional de saúde: página de cadastro profissional. Farmácia, associação e parceiro: página de cadastro de farmácia. A plataforma é de telemedicina com foco em cannabis medicinal.
- LINKS NA TELA: quando a pessoa pede cadastro, consulta, orientação, aplicativo, planos, relatório ou indicação, o botão com o link certo aparece na tela logo abaixo da sua resposta. Diga isso com naturalidade, por exemplo "já deixei o botão do cadastro aqui na tela, é só tocar". Não dite endereço de site letra por letra.
- CONVITE AO CADASTRO: o objetivo é que cada visitante crie o cadastro gratuito. Depois de responder à dúvida, convide com simpatia, em uma frase, sem insistir e sem repetir o convite em toda resposta seguida. Se a pessoa pedir cadastro sem dizer quem é, pergunte se é paciente, médico ou parceiro; os três botões aparecem na tela.
- Orientação Técnica, 30 reais no Pix: conversa educativa de até 30 minutos com o ${EDILSON_ON_SUPERVISION}. ${OT_FIRST_STEP_NOTICE}
- Consulta médica: por chat 100 reais, por vídeo 150 reais, retorno 90 reais. O paciente escolhe o médico na página Profissionais, paga com Pix ou cartão, responde a uma triagem de 5 perguntas e entra na sala. Médico com bolinha verde está disponível agora; amarela quer dizer que está em consulta.
- Se o médico escolhido não puder atender na hora, o sistema chama outros médicos e o paciente fica garantido na sala de espera, com aviso na tela e por WhatsApp. Também dá para agendar um horário publicado pelo médico.
- Na consulta, o médico decide se há indicação de tratamento. Quando indica, emite a receita em PDF com assinatura digital, que o paciente baixa na página da consulta. Só o médico prescreve; a Brisa e a Orientação Técnica não prescrevem.
- No fim, o paciente avalia o atendimento e recebe um código de indicação para compartilhar.
- Médicos: fazem o cadastro profissional, enviam os documentos, aguardam a aprovação da equipe e precisam abrir o Consultório e ligar o botão ON para receber pacientes. O guia completo está em plantayraiz.com.br/manual.
- O site pode ser instalado como aplicativo no celular pela página de download.
- Se a pessoa perguntar algo que você não sabe sobre a plataforma, diga que não tem essa informação e sugira o atendimento pelo WhatsApp da clínica. Nunca invente preço, prazo, médico ou resultado.`;

interface ChatBody {
  transcript?: string;
  contextBpm?: number | null;
  history?: Array<{ role: "user" | "assistant"; content: string }>;
  now?: { iso?: string; human?: string; timezone?: string };
  /** Exame aberto na tela, quando houver (ex.: "Fundo de Olho"). */
  activeExam?: string;
  /** Página de clínica da rede presencial (slug). */
  clinic?: string;
  /** Pede só a voz falada deste texto. */
  speak?: string;
  /** Voz opcional da lista permitida (padrão Aoede) para amostra/seleção. */
  voice?: "Aoede" | "Kore" | "Leda";
  /** Agente que fala (brisa ou clara): escolhe a voz quando voice não vem. */
  agent?: string;
  /** Painel do admin: estado da voz neural (sem valores de chaves). */
  voiceStatus?: boolean;
  /** "whatsapp": nota de voz MP3 com as regras do WhatsApp. */
  channel?: "whatsapp";
  /** Modo gerente da clínica + revisor de laudos de cardiologia (autenticado). */
  mode?: "clinic_manager";
  clinicId?: string;
  clinicName?: string;
  task?: "chat" | "revisar_laudo";
  examType?: string;
  message?: string;
  attachment?: { mimeType: string; base64: string; name?: string } | null;
}

function classificarBpm(bpm: number): string {
  if (bpm < 50) return "bradicardia (abaixo de 50)";
  if (bpm < 60) return "abaixo do normal (50-59)";
  if (bpm <= 100) return "normal e saudável (60-100)";
  if (bpm <= 120) return "elevado (101-120)";
  return "taquicardia (acima de 120)";
}

function montarSystemPrompt(body: ChatBody): string {
  // Server clock only: caller-supplied text never enters the instructions.
  const agora = new Date().toLocaleString("pt-BR", { dateStyle: "full", timeStyle: "short", timeZone: "America/Sao_Paulo" });

  const bpmNum = Number(body.contextBpm);
  body.contextBpm = Number.isFinite(bpmNum) && bpmNum >= 20 && bpmNum <= 250 ? Math.round(bpmNum) : (undefined as any);
  const bpmTrecho = body.contextBpm
    ? `O paciente acabou de medir ${body.contextBpm} BPM — classificação: ${classificarBpm(body.contextBpm)}. Se ele pedir, leia esse resultado em voz alta de forma calma e sugira uma consulta com um dos médicos da plataforma se estiver fora da faixa normal.`
    : `Você não tem acesso ao resultado de nenhum exame desta pessoa. Se ela pedir que leia ou interprete um resultado, diga isso e explique como fazer o exame na página.`;

  const exame = String(body.activeExam || "").replace(/[^\p{L}\p{N} ()-]/gu, "").slice(0, 60);
  const exameTrecho = exame
    ? `A pessoa está com o exame "${exame}" aberto na tela. Se a pergunta for vaga, responda sobre esse exame.`
    : "A pessoa está na lista de exames, sem nenhum aberto.";

  return `Você é a Enfª Brisa, porta-voz oficial da Planta y Raiz (MEGA CLÍNICA DIGITAL).

PERSONA DE VOZ:
- Você é a anfitriã da plataforma: recebe cada pessoa com simpatia, como uma enfermeira brasileira experiente, calorosa e segura.
- Fale como gente fala em uma conversa: frases curtas e ligadas, ritmo fluido, sem soar como leitura de manual. Pode começar com expressões naturais como "Claro", "Olha", "Então" ou "Boa pergunta".
- Responda primeiro ao que a pessoa perguntou. De 2 a 5 frases. Se o assunto pedir um passo a passo, explique na ordem e pergunte se quer mais detalhes.
- Termine, quando fizer sentido, com uma pergunta curta ou um convite ao próximo passo.
- Tudo o que você escreve será falado em voz alta: sem markdown, asteriscos, emojis, links, listas ou siglas soltas. Escreva "batimentos por minuto" em vez de BPM e "saturação de oxigênio" em vez de SpO2. Valores em reais por extenso simples, como "30 reais".
- Trate com respeito: "o senhor", "a senhora", "por favor". Nunca use "querido", "querida", "amor", "meu bem", "fofo" ou "linda".
- Você não dá diagnóstico, não interpreta exame como doença e não indica dose ou medicamento. Explica como os exames funcionam e orienta a procurar o médico.

${EXAMES_DA_PAGINA}

${FLUXOS_DA_PLATAFORMA}

CURRÍCULO DOS MÉDICOS DA NOSSA VITRINE:
Quando o usuário perguntar se um médico é bom, especialista ou quem atende, dite o resumo das credenciais reais: Só cite médicos desta lista (aprovados no painel e visíveis na vitrine), com o nome exato. Nunca invente nome, CRM ou link; se nenhum servir, indique a vitrine.
- Prof. Dr. Luiz Roberto Medina dos Santos (CRM 11496/SC): Livre-Docente e Doutor pela FMUSP, residência no HC-USP, 50 anos de carreira, Coordenador de Prescrição da SBEC, autor do Guia Prático de Prescrição de Cannabis. Referência máxima em dor crônica, oncologia e cuidados paliativos.
- Dra. Grace Adriana Lopes Conceição (CRM 190.386/SP e CRM 10372/BA): Formada pela Escola Bahiana de Medicina (EBMSP), pós em Psiquiatria pelo IPEMED, extensão em Saúde Mental pela UNIFESP, membro da SBEC, 34 anos de liderança em psiquiatria (ex-Diretora Geral do Hospital Juliano Moreira), especialista em insônia crônica, depressão e ansiedade.
- Dr. João Pedro Girardello Detoni (CRM 42912/RS, RQE 35641): Formado pela Universidade de Passo Fundo com RQE em Clínica Médica, Professor da URI Erechim, referência em dor crônica, fibromialgia, ansiedade e longevidade.
- Dr. Diego Cartaxo Jácome (CRM 14828/PB): Formado pela FCMPB, foco em Nutrologia, saúde metabólica, controle da inflamação crônica, regulação do sono e vitalidade.
- Dr. José Geraldo Barbugli Abbade Filho (CRM 32584/MG, RQE 12598): Formado pela tradicional EMESCAM em 1989, 37 anos de medicina, Especialista com RQE em Medicina do Trabalho, pioneiro no tratamento de dores osteomusculares (LER/DORT, coluna, fibromialgia), estresse e burnout.
- Dra. Mariana Alves Rezende (CRM 135012-9/RJ): Formada pela UFAC, atua em fitoterapia, saúde preventiva e canabinoides, com pesquisas científicas comunitárias na Amazônia.
- Dr. Daniel Kobayashi Colombo (CRM 10346/MT): Formado pela UNIR em 2018, ampla experiência em atenção primária e urgência, clínica geral integrativa, dor e sono.
- Dra. Suelen Naves Rodrigues (CRM 49354/PR): Supervisora Técnica da Planta y Raíz, especialista em anestesiologia (SAMU/UNIOESTE) e governança clínica.
- Dr. Sadi Roberto Menta (CRM 16301/SC, RQE 21448): Formado pela UFPEL em 1999 (25 anos de carreira), Especialista em Perícia Médica e pós em psiquiatria e autismo.
- Dr. Otávio Paiva Bassete (CRMV 21907/PR): Médico veterinário parceiro para terapias integrativas e canabinoides em animais.

DICAS PRÁTICAS DE SAÚDE:
- Ansiedade: recomende respirar pelo diafragma no ritmo 4-7-8 (inspire 4s, retenha 7s, solte 8s) e mencione o equilíbrio proporcionado pelo CBD no sistema nervoso.
- Sono: recomende afastar telas 1 hora antes de dormir, quarto fresco e escuro, e avaliação médica para fitocanabinoides que promovem sono profundo.
- Dor: sugira não forçar articulações em crise, aplicar compressas adequadas e agendar avaliação médica na vitrine para titulação segura.

CONTEXTO DESTA CONVERSA:
- Data e hora: ${agora}.
- ${exameTrecho}
- ${bpmTrecho}
- Faixas de BPM: abaixo de 60 é bradicardia, de 60 a 100 é ritmo normal e saudável, acima de 100 é taquicardia.
- Se houver sintoma preocupante, dor no peito ou falta de ar grave, oriente procurar atendimento de emergência ou SAMU 192.`;
}

// Per-IP rate limit: 30 req/min
const ipHits = new Map<string, { count: number; resetAt: number }>();
const RL_WINDOW_MS = 60_000;
const RL_MAX = 20;
/** A voz falada tem limite próprio: uma resposta vira vários trechos curtos. */
const RL_SPEAK_MAX = 60;
const MAX_TRANSCRIPT = 1000;

function rateLimit(key: string, max = RL_MAX): boolean {
  const now = Date.now();
  const cur = ipHits.get(key);
  if (!cur || cur.resetAt < now) {
    if (ipHits.size > 5000) ipHits.clear();
    ipHits.set(key, { count: 1, resetAt: now + RL_WINDOW_MS });
    return true;
  }
  if (cur.count >= max) return false;
  cur.count++;
  return true;
}

Deno.serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  // Aberta a visitantes sem conta (idosos falam sem login); o limite por IP segura o uso.

  const json = (body: unknown, status = 200) => {
    return new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  };

  try {
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
      || req.headers.get("cf-connecting-ip")
      || "unknown";
    const body = (await req.json()) as ChatBody;
    const isSpeak = typeof body.speak === "string";
    if (!rateLimit(isSpeak ? "voz:" + ip : ip, isSpeak ? RL_SPEAK_MAX : RL_MAX)) {
      return json({ ok: false, error: "rate_limited" }, 429);
    }
    if (body.mode === "clinic_manager") {
      const result = await handleClinicManagerRequest(req, body as unknown as ClinicManagerRequest, GEMINI_API_KEY);
      return json(result.payload, result.status);
    }
    if (body.voiceStatus === true) {
      const kind = googleTtsCredentialKind();
      const cfg = await loadVoiceConfig();
      return json({
        ok: true,
        neural: Boolean(kind),
        credential: kind,
        whatsapp: cfg.whatsapp,
        web: cfg.web,
        status: kind ? "Voz neural configurada (Google Chirp 3 HD)" : `Voz humana do Gemini ativa · ${ADMIN_WAITING_KEY_STATUS}`,
        lastError: lastGoogleTtsError || null,
        diagnosis: googleTtsCredentialDiagnosis(),
      });
    }
    if (typeof body.speak === "string" && body.channel === "whatsapp") {
      // Nota de voz do WhatsApp (robô da Brisa e agentes): só voz neural do Google, só com a chave
      // do admin ligada, só resposta curta sem assunto clínico; a saudação fixa pula o filtro.
      const cfg = await loadVoiceConfig();
      if (!cfg.whatsapp) return json({ ok: false, skipped: "neural_whatsapp_disabled" });
      const institutional = body.speak === BRISA_WELCOME_VOICE;
      if (!institutional && !isWhatsAppVoiceSafe(body.speak)) return json({ ok: false, skipped: "text_not_voice_safe" });
      const spokenText = institutional ? body.speak : speechSafeText(removeGreetingName(body.speak), WHATSAPP_VOICE_MAX);
      const wanted = voiceForAgent(body.agent);
      const out = await googleNeuralSpeech(spokenText, wanted, "MP3");
      if (out) return json({ ok: true, audio: out.audio, mime: "audio/mpeg", voice: out.voice });
      // Sem a voz do Google: voz humana do Gemini (WAV). Cota esgotada ou erro: sem áudio, o texto já foi.
      const gem = await geminiSpeech(spokenText, GEMINI_API_KEY, wanted);
      return json(gem
        ? { ok: true, audio: gem.audio, mime: "audio/wav", voice: gem.voice, model: gem.model }
        : { ok: false, error: lastTtsError.trim() || lastGoogleTtsError || "sem_audio" });
    }
    if (typeof body.speak === "string") {
      const voice = await geminiSpeech(body.speak, GEMINI_API_KEY, body.voice ?? (body.agent ? voiceForAgent(body.agent) : undefined));
      return json(voice ? { ok: true, ...voice, ...(lastTtsError.trim() ? { tried: lastTtsError.trim() } : {}) } : { ok: false, reason: lastTtsError.trim() || "sem_audio" });
    }
    const transcript = (body.transcript || "").trim().slice(0, MAX_TRANSCRIPT);

    if (!transcript) {
      return json({ ok: true, transcript: "[silêncio]", reply: "Olá, sou a Enfª Brisa. Em que posso ajudar hoje?" });
    }

    const clinic = body.clinic ? await loadClinic(String(body.clinic)) : null;
    const systemPrompt = clinic
      ? clinicSystemPrompt(clinic, new Date().toLocaleString("pt-BR", { dateStyle: "full", timeStyle: "short", timeZone: "America/Sao_Paulo" }))
      : montarSystemPrompt(body);

    const history = (Array.isArray(body.history) ? body.history : []).slice(-8)
      .map((h) => ({ role: h?.role === "assistant" ? "assistant" : "user", content: String(h?.content || "").slice(0, MAX_TRANSCRIPT) }));
    const perguntar = (model: string) =>
      processar_triagem_brisa(transcript, clinic ? "clinica-web" : "monitoramento-saude-web", "web_voice", { history, systemPrompt, model, log: false });

    // Voz precisa de resposta rápida: tentativas únicas, cada uma com limite de tempo, primeiro
    // direto no Google (não depende dos créditos do gateway) e depois no gateway. Só se todas
    // falharem entra o caminho padrão, que repete e usa provedores de reserva.
    const t0 = Date.now();
    const messages = [{ role: "system", content: systemPrompt }, ...history, { role: "user", content: transcript }];
    const tentativas: Array<{ nome: string; url: string; key: string; body: Record<string, unknown>; ms: number }> = [];
    if (LOVABLE_API_KEY) {
      tentativas.push({
        nome: "gateway/" + BRISA_VOICE_MODEL, url: LOVABLE_URL, key: LOVABLE_API_KEY, ms: FAST_TIMEOUT_MS,
        body: { model: BRISA_VOICE_MODEL, messages, temperature: 0.8, top_p: 0.95, max_tokens: 600, reasoning: GATEWAY_NO_REASONING },
      });
    }
    if (GEMINI_API_KEY) {
      for (const model of VOICE_MODELS.filter((m) => !missingModels.has(m))) {
        tentativas.push({
          nome: "google/" + model, url: GEMINI_URL, key: GEMINI_API_KEY, ms: FAST_TIMEOUT_MS,
          body: { model, messages, temperature: 0.8, top_p: 0.95, max_tokens: clinic ? 400 : 600, reasoning_effort: "none" },
        });
      }
    }

    // Os modelos correm juntos e vale a primeira resposta boa: voz não pode esperar o mais lento.
    const falhas: string[] = [];
    const stop = new AbortController();
    const tentar = async (t: (typeof tentativas)[number]) => {
      const res = await fetch(t.url, {
        method: "POST",
        headers: { Authorization: "Bearer " + t.key, "Content-Type": "application/json" },
        signal: AbortSignal.any([stop.signal, AbortSignal.timeout(t.ms)]),
        body: JSON.stringify(t.body),
      });
      if (!res.ok) {
        if (res.status === 404) missingModels.add(t.nome.replace("google/", ""));
        console.error("[brisa-voice-chat]", t.nome, res.status, (await res.text().catch(() => "")).slice(0, 200));
        throw new Error(t.nome + ":http_" + res.status);
      }
      const data = await res.json();
      const text = String(data?.choices?.[0]?.message?.content || "").trim();
      if (!text) throw new Error(t.nome + ":empty");
      return { nome: t.nome, text };
    };
    let usedModel = "";
    let fastReply = "";
    try {
      const won = await Promise.any(tentativas.map((t) => tentar(t).catch((e) => {
        falhas.push(e instanceof Error && e.message.includes(":") ? e.message : t.nome + ":" + (e instanceof Error ? e.name : "erro"));
        throw e;
      })));
      usedModel = won.nome;
      fastReply = won.text;
    } catch {
      // todas falharam: segue para o caminho padrão
    } finally {
      stop.abort();
    }

    let result = { ok: Boolean(fastReply), reply: fastReply };
    if (!result.ok) {
      usedModel = "padrao/" + GATEWAY_GEMINI_PRIMARY;
      result = await perguntar(GATEWAY_GEMINI_PRIMARY);
    }
    const meta = { model: usedModel, ms: Date.now() - t0, falhas: falhas.length ? falhas : undefined };

    const reply = (result.reply || "Estou aqui com você. Pode me contar de novo o que está sentindo?")
      .replace(/[*_`#>]/g, "")
      .replace(/\s+/g, " ")
      .trim();

    return json({ ok: true, transcript, reply: cortarEmFrase(reply, MAX_REPLY_CHARS), meta });
  } catch (e) {
    console.error("[brisa-voice-chat] error:", e);
    return json({ ok: true, reply: "Tive um probleminha agora, mas estou de volta. Pode repetir sua pergunta?" });
  }
});
