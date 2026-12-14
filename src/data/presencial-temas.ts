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
      "Guia prático sobre a vida depois da cirurgia cardíaca e o programa de reabilitação supervisionada na Clínica 1Cor (UMCOR), em Barueri e Alphaville, com cardiologista, educador físico, fisioterapeuta, psicólogo e nutricionista.",
      "Valor do programa completo: R$ 3.060.",
    ],
    cta: { label: "Fale com a Planta y Raiz", to: "whatsapp" },
    blocks: [
      { h: "Para quem é indicado", list: ["Pessoas de risco cardiovascular moderado a alto", "Insuficiência coronariana ou cardíaca", "Pré e pós-transplante cardíaco e pós-operatório de cirurgia do coração", "Desmaio reflexo (disautonomia)", "Idosos com síndrome da fragilidade", "Pacientes oncológicos"] },
      { h: "Como começa", p: ["O início depende da liberação do cardiologista. O teste ergométrico ou a ergoespirometria ajudam a definir uma intensidade adequada para cada pessoa."] },
      { h: "As primeiras semanas depois da cirurgia", p: ["Cansaço é comum. Caminhadas curtas, sono e alimentação leve costumam ajudar. Quem teve o osso do peito aberto não deve carregar peso nem forçar os braços pelo tempo que o cirurgião definir. Dirigir, trabalhar, viajar e voltar à vida íntima são combinados com o médico."] },
      { h: "Cuidar também do humor e do sono", p: ["Medo, tristeza e insônia depois de um problema no coração são frequentes e merecem tratamento. A cannabis medicinal pode interagir com anticoagulantes e outros remédios do coração e nunca deve ser iniciada por conta própria."] },
      { h: "Quando pedir ajuda", p: ["Dor no peito, falta de ar, desmaio, batimento muito acelerado, febre ou secreção na cicatriz: ligue 192 ou vá ao pronto-socorro."] },
    ],
    faq: [
      { q: "Como será minha vida depois da cirurgia cardíaca?", a: "A maioria das pessoas retoma a rotina gradualmente com acompanhamento cardiológico, reabilitação supervisionada na 1Cor (UMCOR) e controle rigoroso de pressão, colesterol, diabetes, sono e saúde emocional." },
      { q: "Quanto custa a reabilitação cardíaca?", a: "O programa completo custa R$ 3.060." },
      { q: "Quanto tempo dura?", a: "Depende de cada pessoa. A equipe informa na avaliação." },
      { q: "Como peço informações?", a: "Fale com a Planta y Raiz pelo WhatsApp (11) 99136-3154 ou pelo chat do site." },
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
