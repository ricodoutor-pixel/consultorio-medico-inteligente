/** Páginas /presencial/barueri/*: texto da tela, HTML estático e dados estruturados. Preparos e valores vêm da 1Cor. */
import { FALLBACK_CLINICS } from "@/data/partner-clinics";
import { CLINIC_PATH, esc, faqLd, TEMA_LINKS } from "@/data/presencial-guia";

export interface TemaBlock { h: string; p?: string[]; list?: string[]; note?: string }
export interface Tema {
  path: string;
  /** Nome curto, na trilha de navegação. */
  short: string;
  h1: string;
  intro: string[];
  blocks: TemaBlock[];
  faq: { q: string; a: string }[];
  cta: { label: string; to: string };
}

const clinic = FALLBACK_CLINICS[0];
const prep = (id: string) => clinic.services.find((s) => s.id === id)?.prep ?? [];
const FONTE = clinic.page.prep_note ?? "";
const AGENDAR = `${CLINIC_PATH}#agendar`;

export const TEMAS: Tema[] = [
  {
    path: "/presencial/barueri/canabidiol",
    short: "Canabidiol em Barueri",
    h1: "Canabidiol em Barueri e Alphaville: consulta com médico prescritor",
    intro: [
      "Quem procura canabidiol em Barueri precisa, antes de tudo, de uma consulta médica. No Brasil, produtos de cannabis para uso medicinal exigem receita.",
      "Quem mora em Barueri ou Alphaville pode se consultar on-line com os médicos da plataforma. Os exames do coração são feitos na Clínica 1Cor (UMCOR), na Av. Henriqueta Mendes Guerra, 616, ao lado da estação Barueri da CPTM.",
    ],
    cta: { label: "Consultar on-line", to: "/profissionais" },
    blocks: [
      { h: "Como é a consulta", p: ["O médico ouve sua história, pergunta o que você sente, quais remédios usa e quais tratamentos já tentou. Também avalia doenças do coração, do fígado e de saúde mental, que podem mudar a decisão. Se a cannabis for uma opção para o seu caso, ele explica o tratamento e combina o acompanhamento. Se não for, orienta outro caminho."] },
      { h: "O que a ciência já sabe", p: ["As provas são mais fortes em algumas epilepsias raras e difíceis de controlar e na rigidez muscular da esclerose múltipla. Para dor crônica, ansiedade e insônia, os estudos ainda têm limites, e o resultado varia de pessoa para pessoa."] },
      { h: "Cuidados importantes", p: ["O canabidiol pode causar sonolência e diarreia, alterar exames do fígado e interferir em outros remédios, como anticoagulantes e anticonvulsivantes. Produtos com THC pedem mais cuidado com jovens, gestantes e pessoas com arritmia ou histórico de psicose. Não comece, mude nem pare um tratamento por conta própria."] },
      { h: "O que levar", p: ["Documento com foto, lista dos remédios que usa, com as doses, receitas, relatórios e exames recentes. Se tiver, leve também as anotações de quando os sintomas aparecem."] },
      { h: "Presencial ou on-line?", p: ["Por vídeo, você fala com o médico de onde estiver, e ele avisa quando for preciso um encontro presencial. Os exames do coração já podem ser marcados na 1Cor, em Barueri."] },
      { h: "Depois da receita", p: ["Há dois caminhos: comprar em farmácia um produto autorizado pela Anvisa ou pedir autorização para importar, conforme a RDC 660/2022. A farmácia é escolha sua. A receita não depende dela."] },
    ],
    faq: [
      { q: "Como marco a consulta?", a: "Pela internet: escolha o médico, o dia e o horário da consulta on-line." },
      { q: "A consulta garante a receita?", a: "Não. A decisão depende da avaliação do médico." },
      { q: "A receita vale fora de Barueri?", a: "Sim. Quando emitida, vale em todo o Brasil." },
    ],
  },
  {
    path: "/presencial/barueri/teste-ergometrico",
    short: "Teste ergométrico em Barueri",
    h1: "Teste ergométrico em Barueri",
    intro: [
      "O teste ergométrico, também chamado de teste de esforço ou teste da esteira, mostra como o coração trabalha durante o exercício.",
      "Em Barueri, ele é feito na Clínica 1Cor (UMCOR), na Av. Henriqueta Mendes Guerra, 616, ao lado da estação da CPTM e perto de Alphaville e Tamboré. O valor é R$ 175,00.",
    ],
    cta: { label: "Agendar teste ergométrico", to: AGENDAR },
    blocks: [
      { h: "Para que serve", p: ["O exame ajuda o médico a investigar dor no peito, cansaço, palpitações e pressão que sobe no esforço. Também pode ser pedido para acompanhar quem já tem doença do coração, avaliar um tratamento ou orientar quem quer começar a treinar. Ele não é necessário para todo mundo: quem decide é o médico."] },
      { h: "Como é feito", p: ["Pequenos adesivos são colocados no peito e ligados a um aparelho de eletrocardiograma. Você caminha na esteira, que fica mais rápida e inclinada aos poucos. Durante todo o tempo, a equipe acompanha o coração, a pressão e o que você sente. O exame pode ser interrompido a qualquer momento."] },
      { h: "Como se preparar", list: prep("ergometrico"), note: FONTE },
      { h: "Quem deve avisar antes", p: ["Avise se teve infarto, internação, dor no peito ou desmaio há pouco tempo, se está grávida ou se tem dificuldade para andar. Nesses casos, o médico pode adiar ou trocar o exame."] },
      { h: "E a ergoespirometria?", p: ["É um teste mais completo, com uma máscara que mede a respiração. Mostra a capacidade física e ajuda atletas e pessoas em reabilitação a definir a intensidade do treino. Na 1Cor, custa R$ 580,00. O preparo é este:"], list: prep("ergoespirometria") },
      { h: "Como agendar", p: ["Escolha dia e horário na página da clínica e entre na sua conta. Há horários de segunda a sexta, a partir das 7h, e aos sábados, das 8h30 às 12h. O horário é confirmado quando o pagamento por Pix ou cartão é aprovado, e o comprovante chega pelo WhatsApp e por e-mail. Leve o pedido médico, se tiver, e um documento."] },
    ],
    faq: [
      { q: "Quanto custa o teste ergométrico em Barueri?", a: "R$ 175,00, pago pela internet ao agendar, por Pix ou cartão." },
      { q: "O exame dói?", a: "Não. Você pode sentir cansaço, como em uma subida." },
      { q: "Estou com dor no peito agora. Posso agendar?", a: "Não espere. Ligue 192 ou vá ao pronto-socorro." },
    ],
  },
  {
    path: "/presencial/barueri/holter-mapa",
    short: "Holter e MAPA em Barueri",
    h1: "Holter e MAPA 24h em Barueri",
    intro: [
      "Holter e MAPA são exames de 24 horas. Você coloca um aparelho pequeno e volta para casa enquanto ele registra o que acontece.",
      "Os dois são feitos na Clínica 1Cor (UMCOR), na Av. Henriqueta Mendes Guerra, 616, ao lado da estação Barueri da CPTM. Cada um custa R$ 175,00.",
    ],
    cta: { label: "Agendar Holter ou MAPA", to: AGENDAR },
    blocks: [
      { h: "Qual é a diferença", p: ["O Holter grava o ritmo do coração. É usado para investigar palpitações, tontura, desmaio e falhas nos batimentos, que podem não aparecer no eletrocardiograma comum.", "O MAPA mede a pressão várias vezes, de dia e de noite. Ajuda a confirmar pressão alta, a ver se o remédio funciona e a descobrir se a pressão só sobe no consultório, o chamado efeito do avental branco."] },
      { h: "Preparo do Holter 24h", list: prep("holter"), note: FONTE },
      { h: "Preparo do MAPA 24h", list: prep("mapa"), note: FONTE },
      { h: "Durante as 24 horas", p: ["Anote o que sentir e a hora: palpitação, tontura, dor, sono e remédios. No MAPA, quando o aparelho apertar o braço, pare e deixe o braço solto até terminar. No Holter, cuide para os adesivos não soltarem."] },
      { h: "Depois", p: ["Você volta à clínica para devolver o aparelho e um médico analisa os registros. O resultado sozinho não é diagnóstico: leve ao médico que pediu o exame, junto com suas anotações."] },
      { h: "Quem usa cannabis medicinal", p: ["Conte ao médico. Alguns produtos, principalmente os que têm THC, podem mexer com os batimentos e a pressão. A informação ajuda a entender o resultado."] },
      { h: "Como agendar", p: ["Escolha o exame, o dia e o horário na página da clínica. Há horários de segunda a sexta, a partir das 7h, e aos sábados, das 8h30 às 12h. O horário é confirmado quando o pagamento por Pix ou cartão é aprovado."] },
    ],
    faq: [
      { q: "Quanto custam o Holter e o MAPA em Barueri?", a: "R$ 175,00 cada um, pagos pela internet ao agendar." },
      { q: "Posso trabalhar com o aparelho?", a: "Em geral, sim, sem esforço físico. Avise na clínica se você faz esforço pesado ou trabalha com água." },
      { q: "Posso tomar banho com o aparelho?", a: "Não. Tome banho antes de ir à clínica." },
      { q: "Senti dor forte no peito ou desmaiei com o aparelho. O que faço?", a: "Ligue 192. O aparelho não avisa a clínica nem chama socorro." },
    ],
  },
  {
    path: "/presencial/barueri/reabilitacao-cardiaca",
    short: "Vida depois da cirurgia cardíaca e reabilitação em Barueri",
    h1: "Vida depois da cirurgia cardíaca: reabilitação na 1Cor (UMCOR) em Barueri",
    intro: [
      "Como é a vida depois da cirurgia cardíaca (ponte de safena, troca de válvula, revascularização ou implante de marca-passo): guia completo sobre cicatrização, volta às atividades, alimentação, medicamentos e reabilitação supervisionada.",
      "Na Clínica 1Cor (UMCOR — União de Médicos do Coração), ao lado da estação Barueri da CPTM (atendendo Barueri, Alphaville e Tamboré), o Programa de Reabilitação Cardíaca reúne cardiologista, educador físico, fisioterapeuta, psicólogo e nutricionista. Valor do programa completo: R$ 3.060.",
    ],
    cta: { label: "Fale com a Planta y Raiz", to: "whatsapp" },
    blocks: [
      {
        h: "Como é a vida depois da cirurgia cardíaca nas primeiras 4 a 6 semanas",
        p: [
          "As primeiras semanas depois da cirurgia cardíaca são de reconstrução gradual. O cansaço, a alteração leve do sono e a sensibilidade na região do peito são esperados porque o organismo direciona energia para a cicatrização.",
          "Quem passou por abertura do osso do peito (esternotomia) precisa evitar carregar peso, empurrar objetos ou forçar os braços pelo prazo determinado pelo cirurgião cardiovascular. Caminhadas curtas em terreno plano, respeitando os sinais do corpo, estimulam a circulação sem sobrecarregar o coração.",
        ],
      },
      {
        h: "Reabilitação cardíaca supervisionada na Clínica 1Cor (UMCOR)",
        p: [
          "A reabilitação cardíaca supervisionada é o principal fator de segurança para retomar autonomia e reduzir o risco de novos eventos após uma cirurgia no coração. O início acontece com liberação do cardiologista assistente.",
          "Na Clínica 1Cor (UMCOR) em Barueri e Alphaville, exames como teste ergométrico e ergoespirometria definem a faixa segura de esforço para cada paciente, enquanto a equipe acompanha pressão arterial, frequência cardíaca e sintomas durante cada sessão.",
        ],
      },
      {
        h: "Alimentação cardioprotetora, medicamentos e rotina diária",
        list: [
          "Adesão rigorosa aos medicamentos prescritos na alta (anticoagulantes, remédios para pressão, batimentos e colesterol) — nunca suspenda nem altere doses por conta própria.",
          "Alimentação cardioprotetora: redução de sódio (sal), controle de gorduras saturadas e ultraprocessados, priorizando verduras, frutas, fibras e hidratação conforme orientação médica.",
          "Proibição total do cigarro: cessar o tabagismo protege as artérias e preserva o resultado da cirurgia.",
          "Cuidados com a cicatriz cirúrgica: mantenha a região limpa e seca segundo o protocolo da alta hospitalar.",
        ],
      },
      {
        h: "Quando voltar a trabalhar, dirigir, viajar e à vida íntima",
        p: [
          "A maioria dos pacientes retoma uma vida ativa, independente e com menos falta de ar ou dor no peito do que antes da operação. O prazo para voltar a dirigir, trabalhar, fazer viagens longas e retomar a vida sexual depende do tipo de cirurgia e da evolução clínica, sempre liberado nas consultas de retorno com o cardiologista.",
        ],
      },
      {
        h: "Saúde emocional, sono e cuidado com interações medicamentosas",
        p: [
          "Medo de esforço, ansiedade, tristeza ou insônia são frequentes na vida depois da cirurgia cardíaca e merecem acolhimento médico e psicológico.",
          "A cannabis medicinal pode interagir com anticoagulantes e outros remédios cardiológicos; por isso, nunca deve ser iniciada sem avaliação conjunta do médico prescritor e do cardiologista.",
        ],
      },
      {
        h: "Para quem a reabilitação cardíaca na 1Cor (UMCOR) é indicada",
        list: [
          "Pós-operatório de cirurgia cardíaca (ponte de safena, revascularização, troca ou reparo valvar)",
          "Pré e pós-transplante cardíaco",
          "Insuficiência coronariana ou insuficiência cardíaca",
          "Pessoas com risco cardiovascular moderado a alto",
          "Desmaio reflexo (disautonomia)",
          "Idosos com síndrome da fragilidade e pacientes oncológicos em acompanhamento",
        ],
      },
      {
        h: "Sinais de alerta depois da cirurgia cardíaca (procure emergência)",
        p: [
          "Dor no peito, falta de ar súbita ou intensa, desmaio, palpitação muito acelerada, febre, calafrios, inchaço súbito ou vermelhidão/secreção na cicatriz: ligue imediatamente para 192 (SAMU) ou procure o pronto-socorro.",
        ],
      },
    ],
    faq: [
      { q: "Como será minha vida depois da cirurgia cardíaca?", a: "A maioria das pessoas conquista mais autonomia e qualidade de vida, retomando trabalho, caminhadas, viagens e rotina familiar de forma progressiva, com acompanhamento cardiológico, reabilitação supervisionada na 1Cor (UMCOR) e controle rigoroso de pressão, colesterol e diabetes." },
      { q: "Quanto tempo leva a recuperação depois da cirurgia do coração?", a: "A fase inicial de cicatrização costuma levar de 4 a 6 semanas (podendo chegar a 60 dias para recuperação mais ampla das forças), variando conforme o tipo de cirurgia e a avaliação do cirurgião cardiovascular." },
      { q: "Quando posso voltar a dirigir, trabalhar e fazer exercícios após cirurgia cardíaca?", a: "O retorno é gradual e depende da liberação do cardiologista e do cirurgião. Exercícios orientados em programa de reabilitação cardíaca ajudam a recuperar o fôlego e a confiança com segurança monitorada." },
      { q: "Onde fazer reabilitação cardíaca em Barueri e Alphaville?", a: "Na Clínica 1Cor (UMCOR — União de Médicos do Coração), localizada na Av. Henriqueta Mendes Guerra, 616, ao lado da estação Barueri da CPTM, atendendo pacientes de Barueri, Alphaville, Tamboré e região." },
      { q: "Quanto custa a reabilitação cardíaca na Clínica 1Cor?", a: "O programa completo de reabilitação cardíaca custa R$ 3.060, com acompanhamento multidisciplinar (cardiologista, educador físico, fisioterapeuta, psicólogo e nutricionista)." },
      { q: "Quais sinais de alerta exigem pronto-socorro no pós-operatório cardíaco?", a: "Dor no peito, falta de ar forte, desmaio, febre, calafrios ou secreção/vermelhidão na cicatriz exigem atendimento imediato no pronto-socorro ou ligação para o 192 (SAMU)." },
      { q: "Como agendar avaliação ou tirar dúvidas sobre o programa?", a: "Fale com a equipe da Planta y Raiz pelo WhatsApp (11) 99136-3154 ou acesse a página da Clínica 1Cor (UMCOR) para agendar exames do coração online." },
    ],
  },
];

/** Links de cada página: a clínica, a telemedicina e as outras três. */
export const temaLinks = (t: Tema) => [
  { path: CLINIC_PATH, name: "Clínica 1Cor (UMCOR) em Barueri" },
  { path: "/telemedicina", name: "Telemedicina" },
  ...TEMA_LINKS.filter((x) => x.path !== t.path),
];

export function temaStaticHtml(t: Tema): string {
  const block = (b: TemaBlock) => `<section><h2>${esc(b.h)}</h2>${(b.p ?? []).map((x) => `<p>${esc(x)}</p>`).join("")}${b.list ? `<ul>${b.list.map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : ""}${b.note ? `<p>${esc(b.note)}</p>` : ""}</section>`;
  return `<noscript><main><nav><a href="/">Início</a> › <a href="/presencial">Presencial</a> › ${esc(t.short)}</nav><h1>${esc(t.h1)}</h1>${t.intro.map((x) => `<p>${esc(x)}</p>`).join("")}` +
    `${t.blocks.map(block).join("")}<section><h2>Perguntas frequentes</h2>${t.faq.map((x) => `<h3>${esc(x.q)}</h3><p>${esc(x.a)}</p>`).join("")}</section>` +
    `<ul>${temaLinks(t).map((x) => `<li><a href="${x.path}">${esc(x.name)}</a></li>`).join("")}</ul></main></noscript>`;
}

export const temaJsonLd = (t: Tema, site: string): Record<string, unknown> => ({
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "MedicalWebPage", name: t.h1, url: `${site}${t.path}`, inLanguage: "pt-BR", about: { "@id": `${site}${CLINIC_PATH}#clinica` } },
    faqLd(t.faq),
  ],
});
