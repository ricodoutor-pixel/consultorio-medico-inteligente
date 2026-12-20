/**
 * Dynamic SEO config per route — titles, descriptions, keywords
 * Optimized for E-E-A-T, local SEO (São Paulo) and long-tail keywords
 *
 * Rules: title ≤ 60 chars, description 50–160 chars, ÚNICO por rota.
 */

export interface PageSEO {
  title: string;
  description: string;
  keywords: string;
  canonical: string;
  h1?: string;
}

const BASE = "https://plantayraiz.com.br";
const BRAND = "Planta y Raiz";

export const routeSEOMap: Record<string, PageSEO> = {
  // ===== 12 PÁGINAS PRIORITÁRIAS — E-E-A-T MÁXIMO (São Paulo + Brasil) =====
  "/": {
    title: `${BRAND} | Telemedicina e cannabis medicinal`,
    description:
      "Encontre médicos com CRM verificado para consultas online. Orientação Técnica por R$30 com relatório educativo ao final e revisão médica em seguida.",
    keywords: "cannabis medicinal, telemedicina, CBD, THC, saúde digital, triagem IA",
    canonical: `${BASE}/`,
    h1: "Inicie Agora Seu Tratamento Com Cannabis Medicinal Com Apenas R$30 - Planta y Raiz Ltda",
  },
  "/triagem": {
    title: `Triagem Médica Gratuita com IA e Enfª Brisa | ${BRAND}`,
    description:
      "Faça sua triagem médica online gratuita em 2 minutos. Descubra se o tratamento com cannabis medicinal regulamentado pela ANVISA é indicado para seu caso.",
    keywords: "triagem cannabis medicinal, teste cannabis online, enfermeira brisa IA, triagem gratuita dor ansiedade insônia, ANVISA RDC 660",
    canonical: `${BASE}/triagem`,
    h1: "Triagem Médica Gratuita de Cannabis Medicinal com Inteligência Clínica",
  },
  "/medicos/ativar": {
    title: `Credenciamento de Médicos Prescritores | ${BRAND}`,
    description:
      "Ative seu consultório virtual de telemedicina canabinoide gratuitamente: prontuário CFM, emissão de receitas com assinatura digital ICP-Brasil e repasse imediato via PIX.",
    keywords: "médico prescritor cannabis, consultório virtual grátis, receita digital ICP-Brasil, telemedicina CFM 2314, credenciamento médico",
    canonical: `${BASE}/medicos/ativar`,
    h1: "Portal do Médico Prescritor — Ativação de Consultório Virtual Gratuito",
  },
  "/nossa-historia": {
    title: `Nossa História: telemedicina e cannabis medicinal | ${BRAND}`,
    description:
      "História da Planta y Raiz, plataforma de telemedicina e intermediação em saúde digital (CNPJ 30.740.319/0001-14) com foco em cannabis medicinal no Brasil.",
    keywords: "telemedicina, telemedicina cannabis medicinal, plataforma de telemedicina Brasil, história Planta y Raiz, CNPJ 30.740.319/0001-14, consulta online cannabis medicinal",
    canonical: `${BASE}/nossa-historia`,
    h1: "Telemedicina e Cannabis Medicinal no Brasil — Nossa História e DNA",
  },
  "/profissionais": {
    title: `Médicos e profissionais de saúde | ${BRAND}`,
    description:
      "Encontre médicos prescritores de cannabis medicinal verificados por CRM, com agenda online, valores transparentes e atendimento por telemedicina.",
    keywords: "médico cannabis medicinal São Paulo, prescritor CBD Brasil, especialistas medicina canabinoide, CRM cannabis SP",
    canonical: `${BASE}/profissionais`,
    h1: "Cannabis Medicinal em São Paulo e Brasil — Médicos Prescritores Especialistas",
  },
  "/presencial/1cor-umcor-barueri-alphaville": {
    title: "1Cor (UMCOR) — União de Médicos do Coração | Barueri",
    description:
      "Clínica 1Cor (UMCOR — União de Médicos do Coração) em Barueri e Alphaville: cardiologia, ECG, Holter, MAPA, Teste Ergométrico e pós-cirurgia cardíaca.",
    keywords: "1Cor, UMCOR, União de Médicos do Coração, Umcor União de Médicos do Coração, Clínica 1Cor, Clínica UMCOR, Clínica Um Cor, 1Cor Barueri, UMCOR Barueri, 1Cor Alphaville, vida depois da cirurgia cardíaca, vida após cirurgia cardíaca, reabilitação cardíaca Barueri, cardiologia Barueri, ECG Barueri, holter Barueri, teste ergométrico Barueri, médico prescritor Barueri",
    canonical: `${BASE}/presencial/1cor-umcor-barueri-alphaville`,
    h1: "1Cor + Planta y Raiz: Cardiologia, Exames do Coração e Médico Prescritor de Cannabis Medicinal, de segunda a sexta, em Barueri e Alphaville, São Paulo",
  },
  "/presencial": {
    title: "Rede de Clínicas Presenciais Parceiras | Planta y Raiz",
    description:
      "Veja no mapa as clínicas presenciais parceiras da Planta y Raiz para exames e consultas, ou cadastre sua clínica na rede.",
    keywords: "rede presencial saúde, clínicas parceiras Brasil, agendamento presencial exames, cadastrar clínica parceira, médico presencial parceiro",
    canonical: `${BASE}/presencial`,
    h1: "Clínicas presenciais parceiras da Planta y Raiz",
  },
  "/presencial/barueri/canabidiol": {
    title: `Canabidiol em Barueri e Alphaville | ${BRAND}`,
    description:
      "Canabidiol em Barueri: como funciona a consulta, o que a ciência já sabe e os cuidados. Consulte on-line com médico.",
    keywords: "canabidiol Barueri, cannabis medicinal Barueri, médico prescritor Alphaville",
    canonical: `${BASE}/presencial/barueri/canabidiol`,
    h1: "Canabidiol em Barueri e Alphaville",
  },
  "/presencial/barueri/teste-ergometrico": {
    title: `Teste ergométrico em Barueri: R$ 175 | ${BRAND}`,
    description:
      "Teste ergométrico em Barueri por R$ 175, na Clínica 1Cor (UMCOR), ao lado da estação Barueri da CPTM. Veja o preparo e agende.",
    keywords: "teste ergométrico Barueri, teste de esforço Alphaville, ergoespirometria Barueri",
    canonical: `${BASE}/presencial/barueri/teste-ergometrico`,
    h1: "Teste ergométrico em Barueri",
  },
  "/presencial/barueri/holter-mapa": {
    title: `Holter e MAPA 24h em Barueri: R$ 175 | ${BRAND}`,
    description:
      "Holter 24h e MAPA 24h em Barueri por R$ 175 cada, na Clínica 1Cor (UMCOR), ao lado da estação da CPTM. Veja o preparo e agende.",
    keywords: "holter 24h Barueri, MAPA 24h Barueri, holter Alphaville",
    canonical: `${BASE}/presencial/barueri/holter-mapa`,
    h1: "Holter e MAPA 24h em Barueri",
  },
  "/presencial/barueri/reabilitacao-cardiaca": {
    title: "Vida Depois da Cirurgia Cardíaca | 1Cor (UMCOR) Barueri",
    description:
      "Como é a vida depois da cirurgia cardíaca: recuperação, exercícios seguros e reabilitação cardíaca na Clínica 1Cor (UMCOR) em Barueri e Alphaville.",
    keywords: "vida depois da cirurgia cardíaca, vida após cirurgia cardíaca, recuperação cirurgia do coração, reabilitação cardíaca Barueri, 1Cor, UMCOR, Clínica 1Cor Barueri, reabilitação cardiológica Alphaville",
    canonical: `${BASE}/presencial/barueri/reabilitacao-cardiaca`,
    h1: "Vida depois da cirurgia cardíaca: reabilitação na 1Cor (UMCOR) em Barueri",
  },
  "/medico-presencial": {
    title: `Médico: atenda presencialmente | ${BRAND}`,
    description:
      "Médico com CRM ativo: atenda 1 ou 2 dias por semana em clínicas parceiras da Planta y Raiz. Cadastro gratuito e contrato on-line.",
    keywords: "médico atendimento presencial, vaga médico prescritor Barueri, clínica parceira médico",
    canonical: `${BASE}/medico-presencial`,
    h1: "Atenda presencialmente pela Planta y Raiz",
  },
  "/telemedicina": {
    title: `Telemedicina: Consulta por Chat ou Vídeo | ${BRAND}`,
    description:
      "Consulta online por chat ou vídeo com médicos com CRM verificado. Avaliação individual e receita digital somente quando indicada pelo médico.",
    keywords: "consulta telemedicina canabinoide, telemedicina cannabis São Paulo, videoconsulta cannabis Brasil, acesso seguro cannabis medicinal",
    canonical: `${BASE}/telemedicina`,
    h1: "Cannabis Medicinal em São Paulo e Brasil — Telemedicina 24/7 com Especialistas",
  },
  "/shopping": {
    title: `Catálogo de Produtos Autorizados ANVISA | ${BRAND}`,
    description:
      "Solicite óleos e produtos de cannabis medicinal via farmácias parceiras autorizadas pela ANVISA, com verificação de prescrição conforme RDC 660.",
    keywords: "comprar cannabis medicinal São Paulo, óleo CBD Brasil, catálogo cannabis medicinal, produtos canabinoides ANVISA",
    canonical: `${BASE}/shopping`,
    h1: "Cannabis Medicinal em São Paulo e Brasil — Catálogo Verificado e Seguro",
  },
  "/saude-verde": {
    title: `Programa Saúde Verde | ${BRAND}`,
    description:
      "O Saúde Verde reúne rede de parceiros, agendamento facilitado e assinatura para acompanhamento contínuo do tratamento canabinoide.",
    keywords: "saúde verde cannabis medicinal, plano cannabis São Paulo, programa cannabis Brasil, assinatura cannabis medicinal",
    canonical: `${BASE}/saude-verde`,
    h1: "Cannabis Medicinal em São Paulo e Brasil — Programa Saúde Verde",
  },
  "/biblioteca": {
    title: `Biblioteca Científica de Cannabis | ${BRAND}`,
    description:
      "Acesse estudos, artigos do PubMed e evidências sobre cannabidiol, THC e medicina canabinoide, organizados por indicação clínica.",
    keywords: "biblioteca cannabis medicinal, estudos canabinoides Brasil, farmacologia CBD, pesquisa cannabis medicinal São Paulo",
    canonical: `${BASE}/biblioteca`,
    h1: "Biblioteca Científica de Cannabis Medicinal",
  },
  "/comunidade": {
    title: `Comunidade de Pacientes | ${BRAND}`,
    description:
      "Participe da comunidade Planta y Raiz: relatos de pacientes, dúvidas sobre cannabis medicinal e conteúdo revisado por profissionais de saúde.",
    keywords: "comunidade cannabis medicinal Brasil, fórum cannabis São Paulo, grupo pacientes canabinoides, suporte cannabis medicinal",
    canonical: `${BASE}/comunidade`,
    h1: "Cannabis Medicinal em São Paulo e Brasil — Comunidade Oficial Planta y Raiz",
  },
  "/dashboard": {
    title: `Meu Painel de Tratamento | ${BRAND}`,
    description:
      "Acompanhe consultas, prescrições, evolução do tratamento e documentos do seu acompanhamento canabinoide em um só painel.",
    keywords: "painel paciente cannabis medicinal, dashboard cannabis São Paulo, gestão tratamento canabinoide Brasil",
    canonical: `${BASE}/dashboard`,
    h1: "Cannabis Medicinal em São Paulo e Brasil — Meu Painel de Tratamento",
  },
  "/afiliados": {
    title: `Programa de Afiliados | ${BRAND}`,
    description:
      "Programa de parceiros com comissão só por indicação direta de planos e produtos. Consultas não geram comissão.",
    keywords: "afiliados cannabis medicinal Brasil, indicação cannabis São Paulo, programa parceiros canabinoides",
    canonical: `${BASE}/afiliados`,
    h1: "Cannabis Medicinal em São Paulo e Brasil — Programa de Afiliados Planta y Raiz",
  },
  "/planos": {
    title: `Planos e Assinaturas R$99/mês | ${BRAND}`,
    description:
      "Três planos universais de R$99/mês para pacientes, médicos e lojistas, com benefícios de acompanhamento e vantagens na plataforma.",
    keywords: "planos cannabis medicinal São Paulo, assinatura cannabis Brasil, preço telemedicina canabinoide, club Planta y Raiz",
    canonical: `${BASE}/planos`,
    h1: "Cannabis Medicinal em São Paulo e Brasil — Planos e Assinaturas a partir de R$30",
  },
  "/tratamentos": {
    title: `Tratamentos e Indicações Clínicas | ${BRAND}`,
    description:
      "Veja como a cannabis medicinal é usada em dor crônica, ansiedade, insônia, epilepsia e outras indicações previstas pela ANVISA.",
    keywords: "tratamento cannabis medicinal Brasil, cannabis medicinal São Paulo, melhor tratamento canabinoide, indicações CBD ANVISA",
    canonical: `${BASE}/tratamentos`,
    h1: "Cannabis Medicinal em São Paulo e Brasil — Tratamentos e Indicações Clínicas",
  },

  // ===== Demais páginas (SEO padrão) =====
  "/como-funciona": {
    title: `Como Funciona o Atendimento | ${BRAND}`,
    description:
      "Passo a passo do atendimento: triagem com a Enfª Brisa, orientação técnica por R$30, teleconsulta e receita com assinatura digital.",
    keywords: "como funciona cannabis medicinal, teleconsulta passo a passo, prescrição ANVISA",
    canonical: `${BASE}/como-funciona`,
  },
  "/faq": {
    title: `Perguntas Frequentes sobre Cannabis | ${BRAND}`,
    description:
      "Respostas às dúvidas mais comuns sobre legalidade, prescrição, importação, preços e prazos do tratamento com cannabis medicinal no Brasil.",
    keywords: "FAQ cannabis medicinal, perguntas CBD, cannabis legal Brasil, ANVISA cannabis",
    canonical: `${BASE}/faq`,
  },
  "/perguntas-frequentes": {
    title: `Dúvidas: Preços, Receita e Anvisa | ${BRAND}`,
    description:
      "Quanto custa, como funciona a Orientação Técnica e a consulta online, quando há receita, o papel da Anvisa e como o médico se cadastra grátis.",
    keywords: "perguntas frequentes cannabis medicinal, preço consulta cannabis, receita cannabis, anvisa cannabis, cadastro médico grátis",
    canonical: `${BASE}/perguntas-frequentes`,
  },
  "/consulta-cannabis-medicinal-online": {
    title: `Consulta de Cannabis Medicinal Online | ${BRAND}`,
    description:
      "Consulta médica online por chat ou vídeo com médicos verificados. Avaliação individual, receita digital quando indicada e pagamento por Pix ou cartão.",
    keywords: "consulta cannabis medicinal online, médico cannabis online, consulta canabinoide, telemedicina cannabis",
    canonical: `${BASE}/consulta-cannabis-medicinal-online`,
  },
  "/receita-cannabis-medicinal": {
    title: `Receita de Cannabis Medicinal: Como Funciona | ${BRAND}`,
    description:
      "Entenda quem pode prescrever, como é a avaliação, o que a Anvisa exige e como é a receita digital de cannabis medicinal no Brasil.",
    keywords: "receita cannabis medicinal, prescrição cannabis, anvisa cannabis, RDC 660, RDC 327, receita digital",
    canonical: `${BASE}/receita-cannabis-medicinal`,
  },
  "/medico-cadastro-gratis": {
    title: `Médico: Cadastre-se Grátis e Atenda Online | ${BRAND}`,
    description:
      "Cadastro gratuito para médicos atenderem por chat ou vídeo. Verificação manual do CRM, receita digital ICP-Brasil e taxa de 7% por consulta.",
    keywords: "cadastro médico grátis, médico prescritor cannabis, telemedicina para médicos, atender online",
    canonical: `${BASE}/medico-cadastro-gratis`,
  },
  "/farmacias-parceiras": {
    title: `Farmácias Parceiras — Cadastro Gratuito | ${BRAND}`,
    description:
      "Cadastre sua farmácia grátis na Planta y Raiz: apareça para pacientes com receita da região, no mapa e no catálogo para profissionais (RDC 327/660).",
    keywords: "farmácias parceiras cannabis, cadastro farmácia cannabis medicinal, RDC 327, RDC 660, farmácia canabidiol",
    canonical: `${BASE}/farmacias-parceiras`,
    h1: "Conecte sua farmácia a pacientes com receita médica",
  },
  "/orientacao-tecnica": {
    title: `Orientação Técnica por R$30 | ${BRAND}`,
    description:
      "Orientação Técnica com a Enfª Brisa, assistente virtual, por R$30. Relatório educativo ao final; revisão médica em seguida. É o início do cuidado.",
    keywords: "orientação técnica cannabis, enfermeira brisa, primeira orientação cannabis medicinal, triagem cannabis online",
    canonical: `${BASE}/orientacao-tecnica`,
  },
  "/cadastro-profissional": {
    title: `Cadastro Grátis para Médicos Prescritores | ${BRAND}`,
    description:
      "Médico, cadastre-se gratuitamente e atenda por chat ou vídeo na Planta y Raiz. Verificação manual do CRM, receita digital ICP-Brasil e taxa de 7% por consulta.",
    keywords: "cadastro médico cannabis, médico prescritor cannabis, telemedicina médico cadastro grátis, atender online cannabis",
    canonical: `${BASE}/cadastro-profissional`,
  },
  "/educacao-continuada": {
    title: `Educação Continuada em Medicina Canabinoide | ${BRAND}`,
    description:
      "Cursos de instituições parceiras para médicos em medicina canabinoide. A Planta y Raiz não é instituição de ensino nem emite certificado.",
    keywords: "educação continuada médicos, curso medicina canabinoide, curso cannabis medicinal médicos",
    canonical: `${BASE}/educacao-continuada`,
    h1: "Educação continuada em medicina canabinoide",
  },
  "/ebook": {
    title: `Ebook Gratuito de Medicina Canabinoide | ${BRAND}`,
    description:
      "Baixe grátis o ebook de medicina canabinoide: fundamentos, indicações, dosagem e regulação ANVISA explicados de forma prática.",
    keywords: "ebook cannabis medicinal, guia CBD grátis, curso cannabis medicinal, farmacologia",
    canonical: `${BASE}/ebook`,
  },
  "/tratamento-dor-cronica": {
    title: `Cannabis para Dor Crônica | ${BRAND}`,
    description:
      "Como a cannabis medicinal atua em dor crônica, fibromialgia, artrite e dor neuropática — evidências, indicações e como iniciar o tratamento.",
    keywords: "dor crônica cannabis medicinal, fibromialgia CBD, artrite cannabis SP, dor neuropática",
    canonical: `${BASE}/tratamento-dor-cronica`,
    h1: "Tratamento de Dor Crônica com Cannabis Medicinal em São Paulo",
  },
  "/tratamento-ansiedade-saude-mental": {
    title: `Cannabis para Ansiedade e Insônia | ${BRAND}`,
    description:
      "CBD para ansiedade, insônia e burnout: o que dizem os estudos, quais produtos são autorizados e como conseguir prescrição por telemedicina.",
    keywords: "ansiedade cannabis medicinal, CBD insônia, burnout CBD, saúde mental cannabis SP",
    canonical: `${BASE}/tratamento-ansiedade-saude-mental`,
    h1: "Tratamento com Cannabis Medicinal para Ansiedade e Insônia em São Paulo",
  },
  "/blog": {
    title: `Blog informativo | ${BRAND}`,
    description:
      "Artigos informativos publicados pela Planta y Raiz, com fontes e dados de revisão técnica apresentados quando registrados.",
    keywords: "blog informativo, artigos de saúde, fontes e revisão técnica, Planta y Raiz",
    canonical: `${BASE}/blog`,
  },
  "/contato": {
    title: `Contato e Suporte | ${BRAND}`,
    description:
      "Fale com a equipe Planta y Raiz por WhatsApp, e-mail ou formulário e receba orientação sobre seu tratamento canabinoide.",
    keywords: "contato planta raiz, suporte cannabis medicinal, WhatsApp planta raiz",
    canonical: `${BASE}/contato`,
  },
  "/precos": {
    title: `Preços: Orientação R$30 e Consultas | ${BRAND}`,
    description:
      "Tabela oficial: orientação técnica R$30, retorno R$90, consulta por chat R$100 e consulta por vídeo R$150 com receita assinada digitalmente.",
    keywords: "preço cannabis medicinal, valor consulta CBD, planos telemedicina cannabis",
    canonical: `${BASE}/precos`,
  },
  "/club": {
    title: `Club Planta y Raiz — Benefícios | ${BRAND}`,
    description:
      "O Club Planta y Raiz oferece acompanhamento contínuo, descontos em produtos e prioridade no atendimento por assinatura mensal.",
    keywords: "club cannabis medicinal, assinatura CBD, benefícios planta raiz",
    canonical: `${BASE}/club`,
  },
  "/cadastro": {
    title: `Cadastro Gratuito de Paciente | ${BRAND}`,
    description:
      "Crie sua conta gratuita para agendar orientação técnica, acessar o ebook e acompanhar seu tratamento com cannabis medicinal.",
    keywords: "cadastro cannabis medicinal, criar conta planta raiz, registro telemedicina",
    canonical: `${BASE}/cadastro`,
  },
  "/login": {
    title: `Entrar na Plataforma | ${BRAND}`,
    description:
      "Acesse sua conta Planta y Raiz para ver consultas, prescrições e o histórico do seu tratamento canabinoide com segurança.",
    keywords: "login planta raiz, acessar conta cannabis medicinal",
    canonical: `${BASE}/login`,
  },
  "/agendamento": {
    title: `Agendar Teleconsulta Canabinoide | ${BRAND}`,
    description:
      "Escolha o profissional, o horário e o formato (chat ou vídeo) e agende sua teleconsulta de cannabis medicinal em poucos minutos.",
    keywords: "agendar consulta cannabis, teleconsulta CBD, agendamento médico cannabis",
    canonical: `${BASE}/agendamento`,
  },
  "/legal": {
    title: `Documentos Legais e LGPD | ${BRAND}`,
    description:
      "Termos de uso, política de privacidade e informações de conformidade LGPD, ANVISA e CFM da plataforma de intermediação Planta y Raiz.",
    keywords: "termos uso planta raiz, política privacidade, LGPD cannabis medicinal",
    canonical: `${BASE}/legal`,
  },
  "/pay": {
    title: `Pagamento Seguro Pix e Cartão | ${BRAND}`,
    description:
      "Finalize o pagamento da sua orientação ou consulta por Pix ou cartão via Mercado Pago, com confirmação automática no WhatsApp.",
    keywords: "pagamento cannabis medicinal, checkout planta raiz, pix consulta CBD",
    canonical: `${BASE}/pay`,
  },
  "/carteira": {
    title: `Carteira e Créditos | ${BRAND}`,
    description:
      "Consulte saldo, Planta-Coins, comissões de indicação e histórico financeiro da sua conta na plataforma Planta y Raiz.",
    keywords: "carteira planta raiz, saldo cannabis medicinal, créditos consulta",
    canonical: `${BASE}/carteira`,
  },
  "/monitor-cardiaco": {
    title: `Monitor Cardíaco por IA | ${BRAND}`,
    description:
      "Meça batimentos e indicadores de bem-estar pela câmera do celular (PPG) e integre os dados ao seu acompanhamento canabinoide.",
    keywords: "monitor cardíaco IA, check-up rápido cannabis, saúde digital cannabis medicinal, PPG batimentos celular",
    canonical: `${BASE}/monitor-cardiaco`,
    h1: "Monitor Cardíaco IA — Saúde Digital Integrada à Cannabis Medicinal",
  },
  // ===== Rotas públicas do sitemap sem SEO próprio (03/12/2026) =====
  "/medicos-canabidiol": {
    title: `Médicos que prescrevem canabidiol por cidade | ${BRAND}`,
    description:
      "Médicos aprovados por cidade de atuação. Atendimento online para todo o Brasil: consulta por vídeo R$ 150, por chat R$ 100.",
    keywords: "",
    canonical: `${BASE}/medicos-canabidiol`,
    h1: "Médicos que prescrevem canabidiol por cidade",
  },
  "/politica-de-privacidade": {
    title: `Política de Privacidade | ${BRAND}`,
    description:
      "Como a Planta y Raiz coleta, usa e protege seus dados pessoais e de saúde, conforme a LGPD.",
    keywords: "",
    canonical: `${BASE}/politica-de-privacidade`,
    h1: "Política de Privacidade",
  },
  "/privacidade": {
    title: `Privacidade e Proteção de Dados | ${BRAND}`,
    description:
      "Como a Planta y Raiz coleta, usa e protege dados pessoais e de saúde, conforme a LGPD.",
    keywords: "",
    canonical: `${BASE}/privacidade`,
    h1: "Política de Privacidade",
  },
  "/termos-de-uso": {
    title: `Termos de Uso | ${BRAND}`,
    description:
      "Condições de uso da plataforma Planta y Raiz: telemedicina, Orientação Técnica, pagamentos e responsabilidades.",
    keywords: "",
    canonical: `${BASE}/termos-de-uso`,
    h1: "Termos de Uso",
  },
  "/politica-de-reembolso": {
    title: `Política de Reembolso | ${BRAND}`,
    description:
      "Regras de cancelamento e reembolso das consultas e da Orientação Técnica na Planta y Raiz.",
    keywords: "",
    canonical: `${BASE}/politica-de-reembolso`,
    h1: "Política de Reembolso",
  },
  "/reembolso": {
    title: `Reembolso e Cancelamento | ${BRAND}`,
    description:
      "Orientações específicas para solicitar cancelamento ou reembolso de pagamentos realizados na plataforma.",
    keywords: "",
    canonical: `${BASE}/reembolso`,
    h1: "Política de Reembolso",
  },
  "/confianca": {
    title: `Segurança, privacidade e transparência | ${BRAND}`,
    description:
      "Como a Planta y Raiz protege dados de saúde (LGPD), verifica o registro dos médicos e processa pagamentos.",
    keywords: "",
    canonical: `${BASE}/confianca`,
    h1: "Segurança, privacidade e transparência",
  },
  "/check-up-rapido": {
    title: `Medir batimentos cardíacos pelo celular | ${BRAND}`,
    description:
      "Ferramenta gratuita para medir os batimentos cardíacos com a câmera do celular. Uso educativo; não substitui avaliação médica.",
    keywords: "",
    canonical: `${BASE}/check-up-rapido`,
    h1: "Meça seus batimentos cardíacos pelo celular",
  },
  "/convite-medico": {
    title: `Convite para médicos atenderem online | ${BRAND}`,
    description:
      "Médico com CRM ativo: veja como atender por telemedicina na Planta y Raiz. Cadastro gratuito; a plataforma retém 7% de cada consulta.",
    keywords: "",
    canonical: `${BASE}/convite-medico`,
    h1: "Convite para médicos",
  },
  "/cursos": {
    title: `Cursos sobre cannabis medicinal | ${BRAND}`,
    description:
      "Cursos e conteúdos educativos sobre cannabis medicinal para profissionais de saúde e pacientes.",
    keywords: "",
    canonical: `${BASE}/cursos`,
    h1: "Cursos de Cannabis Medicinal",
  },
  "/ebook-medicina-canabinoide": {
    title: `E-book de medicina canabinoide para médicos | ${BRAND}`,
    description:
      "Material educativo gratuito sobre medicina canabinoide para médicos e estudantes de medicina.",
    keywords: "",
    canonical: `${BASE}/ebook-medicina-canabinoide`,
    h1: "E-book de medicina canabinoide",
  },
  "/forum": {
    title: `Fórum sobre cannabis medicinal | ${BRAND}`,
    description:
      "Espaço de troca de dúvidas e experiências sobre cannabis medicinal. Conteúdo informativo; não substitui consulta médica.",
    keywords: "",
    canonical: `${BASE}/forum`,
    h1: "Fórum Colaborativo",
  },
  "/impacto": {
    title: `Impacto social | ${BRAND}`,
    description:
      "Ações sociais e de acesso à saúde desenvolvidas pela Planta y Raiz.",
    keywords: "",
    canonical: `${BASE}/impacto`,
    h1: "Nosso Impacto Social",
  },
  "/indicacoes": {
    title: `Programa de indicações | ${BRAND}`,
    description:
      "Como funciona o programa de indicações da Planta y Raiz e suas regras.",
    keywords: "programa de indicações telemedicina, indicar paciente cannabis medicinal, código de indicação Planta y Raiz",
    canonical: `${BASE}/indicacoes`,
    h1: "Programa de indicações",
  },
  "/manual": {
    title: `Manual da plataforma: passo a passo | ${BRAND}`,
    description:
      "Guia passo a passo para usar a Planta y Raiz: Orientação Técnica, consulta online, pagamento e receita digital.",
    keywords: "manual Planta y Raiz, como fazer consulta online cannabis medicinal, guia receita digital ANVISA, como usar telemedicina",
    canonical: `${BASE}/manual`,
    h1: "Guia passo a passo",
  },
  "/medsocio": {
    title: `Programa Médico Sócio | ${BRAND}`,
    description:
      "Conheça o Programa Médico Sócio da Planta y Raiz para médicos com CRM ativo.",
    keywords: "médico sócio telemedicina, consultório virtual médico gratuito, plataforma para médicos prescritores, CRM telemedicina Brasil",
    canonical: `${BASE}/medsocio`,
    h1: "Programa Médico Sócio",
  },
  "/saude-digital": {
    title: `Planos de saúde digital | ${BRAND}`,
    description:
      "Conheça os planos de saúde digital da Planta y Raiz e o que cada um inclui.",
    keywords: "planos de saúde digital, telemedicina por assinatura, plano consultas online cannabis medicinal",
    canonical: `${BASE}/saude-digital`,
    h1: "Planos de Saúde Digital",
  },
  "/saude-verde/rede": {
    title: `Rede Saúde Verde | ${BRAND}`,
    description:
      "Conheça a Rede Saúde Verde, rede de parceiros da Planta y Raiz.",
    keywords: "Rede Saúde Verde, clínicas e exames com desconto, rede credenciada cardiologia e cannabis medicinal",
    canonical: `${BASE}/saude-verde/rede`,
    h1: "Rede Saúde Verde",
  },
  "/voluntarios": {
    title: `Médicos voluntários | ${BRAND}`,
    description:
      "Conheça o programa de médicos voluntários da Planta y Raiz.",
    keywords: "médicos voluntários telemedicina, atendimento social saúde integrativa, voluntariado médico Brasil",
    canonical: `${BASE}/voluntarios`,
    h1: "Médicos Voluntários",
  },
  "/webinars": {
    title: `Webinars sobre cannabis medicinal | ${BRAND}`,
    description:
      "Encontros online e educativos sobre cannabis medicinal com profissionais de saúde.",
    keywords: "webinar cannabis medicinal, aulas sobre CBD e THC, educação médica continuada canabinoides",
    canonical: `${BASE}/webinars`,
    h1: "Webinars Semanais",
  },
  "/monitoramento-saude": {
    title: `Monitoramento de Saúde pelo Celular: 11 Exames | ${BRAND}`,
    description:
      "Faça 11 exames gratuitos de triagem pelo celular: batimentos cardíacos, estetoscópio digital, oximetria, ausculta pulmonar, pele e mobilidade.",
    keywords: "monitor cardíaco celular, medir batimentos pelo celular, estetoscópio digital online, triagem de saúde IA, exames pelo celular gratuito, monitoramento cardíaco",
    canonical: `${BASE}/monitoramento-saude`,
    h1: "Monitoramento de Saúde pelo Celular — 11 Exames de Triagem",
  },
  "/produtos-anvisa": {
    title: `Produtos de Cannabis Medicinal ANVISA (RDC 327/660) | ${BRAND}`,
    description:
      "Entenda as regras da ANVISA (RDC 327 e RDC 660) para óleos de CBD, produtos à base de cannabis medicinal e dispensação mediante receita.",
    keywords: "produtos cannabis medicinal ANVISA, RDC 327 ANVISA, RDC 660 importação CBD, óleo de canabidiol autorizado ANVISA, comprar CBD legalmente Brasil",
    canonical: `${BASE}/produtos-anvisa`,
    h1: "Produtos de Cannabis Medicinal e Conformidade ANVISA (RDC 327 e 660)",
  },
  "/advogados": {
    title: `Advogados de Direito Canábico e Saúde (OAB) | ${BRAND}`,
    description:
      "Encontre advogados com OAB verificada para orientação em direito à saúde, fornecimento pelo SUS/plano e regulamentação de cannabis medicinal.",
    keywords: "advogado cannabis medicinal, habeas corpus cultivo cannabis, advogado direito à saúde CBD, fornecer canabidiol plano de saúde SUS, OAB direito canábico",
    canonical: `${BASE}/advogados`,
    h1: "Advogados Especialistas em Direito à Saúde e Cannabis Medicinal",
  },
  "/download": {
    title: `Baixar Aplicativo Planta y Raiz (Android e iPhone) | ${BRAND}`,
    description:
      "Instale o aplicativo Planta y Raiz direto no seu celular Android ou iPhone para acessar consultas online, receitas digitais e exames.",
    keywords: "baixar app Planta y Raiz, aplicativo telemedicina cannabis medicinal, instalar PWA saúde digital",
    canonical: `${BASE}/download`,
    h1: "Instalar o Aplicativo Planta y Raiz no Celular",
  },
  "/dispensario": {
    title: `Dispensário e Acesso Legal à Cannabis Medicinal | ${BRAND}`,
    description:
      "Como funciona o acesso legal a produtos de cannabis medicinal via farmácias e associações autorizadas, sempre mediante receita médica.",
    keywords: "dispensário cannabis medicinal Brasil, onde conseguir óleo CBD com receita, farmácia manipulação cannabis medicinal, associações cannabis Brasil",
    canonical: `${BASE}/dispensario`,
    h1: "Dispensário e Acesso Legal a Produtos de Cannabis Medicinal",
  },
  "/cadastro-farmacia": {
    title: `Cadastrar Farmácia Parceira na Plataforma | ${BRAND}`,
    description:
      "Cadastro gratuito em 2 etapas para farmácias de manipulação e drogarias aparecerem para pacientes com receita na região.",
    keywords: "cadastrar farmácia manipulação, farmácia parceira cannabis medicinal, receber receitas digitais CBD, plataforma para farmácias",
    canonical: `${BASE}/cadastro-farmacia`,
    h1: "Cadastro de Farmácia Parceira na Planta y Raiz",
  },
  "/saude-verde/empresas": {
    title: `Saúde Verde para Empresas e Benefícios | ${BRAND}`,
    description:
      "Ofereça telemedicina, exames presenciais e acompanhamento em saúde digital para colaboradores com o programa Saúde Verde Empresas.",
    keywords: "telemedicina para empresas, benefício saúde corporativa, Saúde Verde empresas, exames cardiológicos corporativos",
    canonical: `${BASE}/saude-verde/empresas`,
    h1: "Programa Saúde Verde para Empresas",
  },
  "/saude-verde/seja-parceiro": {
    title: `Seja Parceiro da Rede Saúde Verde | ${BRAND}`,
    description:
      "Clínicas, laboratórios, farmácias e profissionais: integre a Rede Saúde Verde e receba agendamentos com pagamento antecipado.",
    keywords: "parceria clínica médica, credenciamento laboratório saúde, rede parceira telemedicina, seja parceiro Planta y Raiz",
    canonical: `${BASE}/saude-verde/seja-parceiro`,
    h1: "Seja Parceiro da Rede Saúde Verde",
  },
  "/quiz-triagem": {
    title: `Quiz de Triagem em Cannabis Medicinal Online | ${BRAND}`,
    description:
      "Responda ao questionário inicial online para entender seu perfil de sintomas e iniciar o caminho com Orientação Técnica ou médico prescritor.",
    keywords: "quiz cannabis medicinal, teste indicação canabidiol, triagem dor crônica ansiedade insônia, avaliação inicial CBD",
    canonical: `${BASE}/quiz-triagem`,
    h1: "Quiz de Triagem Inicial em Cannabis Medicinal",
  },
  "/iomt": {
    title: `Dispositivos IoMT e Monitoramento Remoto | ${BRAND}`,
    description:
      "Integração de monitoramento remoto de sinais vitais, telecardiologia e acompanhamento contínuo entre consultas médicas.",
    keywords: "IoMT saúde digital, monitoramento remoto paciente, telecardiologia Brasil, dispositivos médicos conectados",
    canonical: `${BASE}/iomt`,
    h1: "Monitoramento Remoto de Saúde e Dispositivos IoMT",
  },
  "/compliance": {
    title: `Conformidade CFM, ANVISA e LGPD em Saúde | ${BRAND}`,
    description:
      "Conheça os pilares jurídicos, regulatórios e de segurança da informação da Planta y Raiz: CFM 2.314/2022, ANVISA RDC 327/660 e LGPD.",
    keywords: "compliance telemedicina CFM 2314, LGPD dados de saúde, conformidade ANVISA cannabis medicinal, segurança prontuário médico",
    canonical: `${BASE}/compliance`,
    h1: "Conformidade Regulatória CFM, ANVISA e LGPD",
  },
  "/lgpd": {
    title: `Direitos do Titular e Proteção de Dados (LGPD) | ${BRAND}`,
    description:
      "Saiba como a Planta y Raiz protege seus dados pessoais e clínicos conforme a Lei nº 13.709/2018 e como exercer seus direitos.",
    keywords: "LGPD telemedicina, proteção de dados clínicos, direitos do titular LGPD saúde, privacidade prontuário eletrônico",
    canonical: `${BASE}/lgpd`,
    h1: "LGPD e Direitos do Titular de Dados",
  },
  "/atendimento": {
    title: `Como Funciona o Atendimento na Plataforma | ${BRAND}`,
    description:
      "Veja o passo a passo completo do atendimento: Orientação Técnica por R$ 30, consulta médica por vídeo ou chat e emissão de receita digital.",
    keywords: "como funciona consulta cannabis medicinal, passo a passo telemedicina, atendimento online médico prescritor, receita digital Brasil",
    canonical: `${BASE}/atendimento`,
    h1: "Fluxo de Atendimento Médico e Orientação Técnica",
  },
};

export const DOCTOR_SEO_MAP: Record<string, { name: string; crm: string; category: string }> = {
  // Fora da vitrine (03/12/2026): "med-victor-fonseca": { name: "Dr. Victor Henrique Bueno da Fonseca", crm: "CRM 206873/SP", category: "Médico Prescritor" },
  "med-milton-urban": { name: "Dr. Milton Dimas Tadeu Urban", crm: "CRM 58169/SP", category: "Médico Prescritor" },
  "med-barbara-matos": { name: "Dra. Barbara Eliane Matos", crm: "CRM 12361/SC", category: "Médico Prescritor" },
  "med-geovana-torres": { name: "Dra. Geovana Torres Mozaner", crm: "CRM 98083/MG • 247790/SP", category: "Médico Prescritor" },
  "med-daniel-kobayashi": { name: "Dr. Daniel Kobayashi Colombo", crm: "CRM 5460/RO • 10346/MT", category: "Médico Prescritor" },
  "med-jose-geraldo": { name: "Dr. José Geraldo Barbugli Abbade Filho", crm: "CRM 32584/MG", category: "Médico Prescritor" },
  "med-geraldo-abreu": { name: "Dr. Geraldo Natividade de Abreu Júnior", crm: "CRM 119072/MG", category: "Médico Prescritor" },
  "med-alexandre-castro": { name: "Dr. Alexandre Ribeiro de Castro", crm: "CRM 17099/PB • RQE 10752", category: "Médico Prescritor" },
  "psi-peterson-tavares": { name: "Psic. Peterson Merlugo Tavares", crm: "CRP 06/142840/SP", category: "Psicologia & Terapias" },
  "dent-franceane-castanheira": { name: "Dra. Franceane Britto Castanheira", crm: "CRO-RS 25238", category: "Dentista Prescritor" },
  "dent-isabella-araujo": { name: "Dra. Isabella Araújo Soares da Silva", crm: "CRO-MT 11370", category: "Dentista Prescritor" },
  "med-leonardo-magalhaes": { name: "Dr. Leonardo Alves de Magalhães", crm: "CRMV-BA 02281", category: "Médico Veterinário Prescritor" },
  "med-ana-karoliny": { name: "Dra. Ana Karoliny Martins", crm: "CRM 13942/RN", category: "Médico Prescritor" },
  "med-albert-machado": { name: "Dr. Albert Machado Tenorio", crm: "CRM 34660/PE", category: "Médico Prescritor" },
  "med-sadi-menta": { name: "Dr. Sadi Roberto Menta", crm: "CRM 16301/SC", category: "Médico Prescritor" },
  "med-mariana-alves": { name: "Dra. Mariana Alves Rezende", crm: "CRM 135012-9/RJ", category: "Médico Prescritor" },
  "med-breno-boueri": { name: "Dr. Breno Boueri Affonso", crm: "CRM 75492/SP", category: "Médico Prescritor" },
  "med-joao-pedro": { name: "Dr. João Pedro Girardello Detoni", crm: "CRM 42912/RS", category: "Médico Prescritor" },
  "med-grace-conceicao": { name: "Dra. Grace Adriana Lopes Conceição", crm: "CRM 190386/SP • 10372/BA", category: "Médico Prescritor" },
  "med-raissa-chagas": { name: "Dra. Raíssa Ruperto Souza das Chagas", crm: "CRM 26470/DF", category: "Médico Prescritor" },
  "med-diego-cartaxo": { name: "Dr. Diego Cartaxo Jacome", crm: "CRM 14828/PB", category: "Médico Prescritor" },
  // Paused at the doctor's request (2026-11-19): "med-gustavo-nobre": { name: "Dr. Gustavo Nobre Damiani Pereira", crm: "CRM 35632/PR", category: "Médico Prescritor" },
  "med-luiz-medina": { name: "Prof. Dr. Luiz Roberto Medina dos Santos", crm: "CRM 11496/SC", category: "Médico Prescritor" },
  // Fora da vitrine (03/12/2026): "med-adeonis-oliveira": { name: "Dr. Adeonis Oliveira Lima", crm: "CRM 9060/SE", category: "Médico Prescritor" },
  // Fora da vitrine (03/12/2026): "med-alexandre-stramandinoli": { name: "Dr. Alexandre Stramandinoli Correa da Silva", crm: "CRM 17266/PB", category: "Médico Prescritor" },
  // Fora da vitrine (03/12/2026): "med-0": { name: "Enfª Brisa", crm: "Supervisão técnica: Dra. Suelen Naves Rodrigues (CRM 49354/PR)", category: "Orientação Técnica com a Enfª Brisa, assistente virtual" },
  // Fora da vitrine (03/12/2026): "med-guilherme-campos": { name: "Dr. Guilherme Campos Silva", crm: "CRM 49694/PR", category: "Médico Prescritor" },
  // Fora da vitrine (03/12/2026): "med-gustavo-simoes": { name: "Dr. Gustavo Simoes Llivi Ibanez", crm: "CRM 7684/RO", category: "Médico Prescritor" },
  // Fora da vitrine (03/12/2026): "med-jose-roberto": { name: "Dr. José Roberto Silva Coutinho", crm: "CRM 5266864-8/RJ", category: "Médico Prescritor" },
  // Fora da vitrine (03/12/2026): "med-angela-beatriz": { name: "Dra. Angela Beatriz Mercado Acevedo", crm: "CRM 5258084-6/RJ", category: "Médico Prescritor" },
  "med-ingrid-chiullo": { name: "Dra. Ingrid Chiullo Miranda", crm: "CRM 216629/SP", category: "Médico Prescritor" },
  // Fora da vitrine (03/12/2026): "med-marianna": { name: "Dra. Marianna Coimbra Arzamendia", crm: "CRM 12110/MS", category: "Médico Prescritor" },
  // Fora da vitrine (03/12/2026): "mock-olivia": { name: "Dra. Olivia Zimeri", crm: "CRM Z-4466260", category: "Médico Prescritor" },
  // Fora da vitrine (03/12/2026): "mock-suelen": { name: "Dra. Suelen Naves Rodrigues", crm: "CRM 49354/PR", category: "Médico Prescritor" },
  "med-arthur-barretto": { name: "Dr. Arthur de Vasconcelos Paes Barretto", crm: "CRMV-SP 06871", category: "Médico Veterinário Prescritor" },
  "med-rafaella-soletti": { name: "Dra. Rafaella da Rocha Soletti", crm: "CRMV-SC 13542", category: "Médico Veterinário Prescritor" },
  "med-otavio-bassete": { name: "Dr. Otávio Paiva Bassete", crm: "CRMV 21907/PR", category: "Médico Veterinário Prescritor" },
  // Fora da vitrine (03/12/2026): "med-eduardo-correa": { name: "Dr. Eduardo Migueis Correa", crm: "CRMV 19333 - SP", category: "Médico Veterinário Prescritor" },
};

/**
 * Get SEO config for a given pathname, with fallback
 */
export function getPageSEO(pathname: string): PageSEO {
  // Exact match
  if (routeSEOMap[pathname]) return routeSEOMap[pathname];

  // Match professional direct profile
  if (pathname.startsWith("/profissionais/")) {
    const slug = pathname.replace("/profissionais/", "").trim();
    const doc = DOCTOR_SEO_MAP[slug];
    if (doc) {
      return {
        title: `${doc.name} - ${doc.category} (${doc.crm}) | ${BRAND}`.slice(0, 60),
        description: `${doc.name} (${doc.crm}) é ${doc.category} de Cannabis Medicinal na ${BRAND}. Agende telemedicina e atendimento online.`.slice(0, 158),
        keywords: `${doc.name}, ${doc.crm}, ${doc.category}, médico cannabis medicinal, prescritor cannabis medicinal, telemedicina, Planta y Raiz`,
        canonical: `${BASE}/profissionais/${slug}`,
        h1: `${doc.name} — ${doc.category} (${doc.crm})`,
      };
    }
  }

  // Match base route (e.g. /tratamentos/ansiedade → /tratamentos)
  const base = "/" + pathname.split("/").filter(Boolean)[0];
  const parent = routeSEOMap[base];

  const segments = pathname.split("/").filter(Boolean);
  const label = segments
    .map((s) => s.replace(/[-_]+/g, " "))
    .join(" · ")
    .replace(/\b\w/g, (c) => c.toUpperCase());

  // Derived, unique metadata for sub-routes of a mapped parent
  if (parent) {
    return {
      title: `${label} | ${BRAND}`.slice(0, 60),
      description: `${label} — ${parent.description}`.slice(0, 158),
      keywords: parent.keywords,
      canonical: `${BASE}${pathname}`,
    };
  }

  // Default fallback — unique per route
  return {
    title: label ? `${label} | ${BRAND}`.slice(0, 60) : `Cannabis Medicinal Online | ${BRAND}`,
    description: label
      ? `${label} na Planta y Raiz: cannabis medicinal com telemedicina 24/7, orientação técnica a partir de R$30 e conformidade ANVISA, CFM e LGPD.`.slice(0, 158)
      : "Cannabis medicinal com telemedicina 24/7, orientação técnica a partir de R$30 e conformidade ANVISA, CFM e LGPD na Planta y Raiz.",
    keywords: "cannabis medicinal, telemedicina, CBD, THC, ANVISA, consulta online",
    canonical: `${BASE}${pathname}`,
  };
}
