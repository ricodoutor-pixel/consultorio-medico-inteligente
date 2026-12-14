import { BRISA_WHATSAPP } from "@/lib/whatsapp-brisa";

/** Clínicas da rede presencial. Fonte oficial: tabela partner_clinics; esta cópia só aparece se a leitura falhar. */
export interface ClinicService {
  id: string;
  name: string;
  /** Sem tipo = só informativo, sem agendamento online. */
  kind?: "consulta" | "exame";
  /** Sem médico com CRM ainda: aceita reserva sem cobrança. */
  prebook?: boolean;
  /** Primeiro dia de atendimento (AAAA-MM-DD). */
  from?: string;
  /** Valor de referência em reais; sem valor = "sob consulta". */
  price?: number | null;
  /** Preparo do exame, um item por linha. */
  prep?: string[];
  /** Uma linha para o cartão. */
  hint?: string;
  /** Resumo que abre ao tocar no cartão. */
  about?: { text: string; for?: string[]; how?: string[] };
}

/** srcset: versões menores em WebP; mobile: imagem própria para celular. */
export interface ClinicImage { src: string; alt: string; srcset?: string; mobile?: string; mobile_srcset?: string; /** Foto do médico: só aparece com nome e CRM cadastrados. */ doctor?: boolean }
/** Público em destaque, com os serviços indicados para ele. */
export interface ClinicAudience { title: string; text: string; service_ids: string[] }
export interface ClinicUnit { name: string; address: string; note?: string }

export interface ClinicContractClause {
  heading: string;
  paragraphs: string[];
}

export interface ClinicPartnershipContract {
  title: string;
  preamble: string[];
  clauses: ClinicContractClause[];
  updated_at?: string;
}

export interface ClinicGuideSection {
  heading: string;
  intro: string;
  items: { title: string; text: string }[];
  alert?: string;
  note?: string;
}

/** Conteúdo da página pública, cadastrado no painel. */
export interface ClinicPageContent {
  logo?: ClinicImage;
  /** Instagram oficial da clínica (abre ao clicar no logotipo no topo da página). */
  instagram_url?: string;
  /** Contrato operacional específico da unidade para consulta e download em PDF no painel da clínica. */
  partnership_contract?: ClinicPartnershipContract;
  /** Guia educativo estruturado da especialidade da unidade (ex.: vida depois da cirurgia cardíaca). */
  guide?: ClinicGuideSection;
  title?: string;
  badge?: string;
  /** Carrossel do topo; sem ele, entram as fotos da clínica. */
  slides?: ClinicImage[];
  gallery?: ClinicImage[];
  highlights?: string[];
  /** Programa em destaque (ex.: reabilitação). */
  program?: { service_id?: string; title: string; text: string; items?: string[]; note?: string };
  audiences?: ClinicAudience[];
  whatsapp_text?: string;
  faq?: { q: string; a: string }[];
  units?: ClinicUnit[];
  /** Origem do preparo dos exames. */
  prep_note?: string;
  /** Nome próprio da agente virtual desta clínica (ex.: "Clara", "Helena"). */
  agent_name?: string;
  /** O que a agente sabe a mais sobre a clínica (não aparece na página). Sem preços novos nem contatos. */
  agent_notes?: string[];
}

export interface ClinicPharmacy {
  name: string;
  address?: string;
  phone?: string;
}

/** Sem telefone, WhatsApp nem e-mail: o contato do paciente é pela Planta y Raiz. */
export interface ClinicContact { payment?: string; director?: string }

export interface PartnerClinic {
  id: string;
  name: string;
  slug: string;
  specialty: string;
  description: string;
  address: string;
  /** Papel da unidade na rede. */
  unit_label: string | null;
  public_contact: ClinicContact;
  /** Ponto de referência. */
  landmark: string | null;
  neighborhood: string;
  city: string;
  state: string;
  zip_code: string;
  latitude: number;
  longitude: number;
  opening_hours: string;
  photos: string[];
  services: ClinicService[];
  partner_pharmacies: ClinicPharmacy[];
  /** Sem CRM, o médico e a consulta não aparecem. */
  doctor_name: string | null;
  doctor_crm: string | null;
  doctor_photo: string | null;
  /** Áreas de atuação; "especialista" só com RQE (CFM). */
  doctor_areas: string | null;
  consultation_hours: string | null;
  consultation_price: number | null;
  /** Recesso, inclusive nas duas pontas (AAAA-MM-DD). */
  closed_from: string | null;
  closed_until: string | null;
  page: ClinicPageContent;
}

export const CLINIC_COLUMNS =
  "id,name,slug,unit_label,public_contact,specialty,description,address,landmark,neighborhood,city,state,zip_code,latitude,longitude,opening_hours,photos,services,partner_pharmacies,doctor_name,doctor_crm,doctor_photo,doctor_areas,consultation_hours,consultation_price,closed_from,closed_until,page";

/** Perguntas da página da 1Cor: aparecem na tela e nos dados estruturados. */
export const CLINIC_FAQ = [
  { q: "Onde fica a Clínica 1Cor (UMCOR) em Barueri?", a: "Na Av. Henriqueta Mendes Guerra, 616, Vila São João, Barueri, SP, CEP 06402-215, ao lado da estação Barueri da CPTM e perto de Alphaville e Tamboré." },
  { q: "Quais exames posso agendar e quanto custam?", a: "Eletrocardiograma R$ 75, teste ergométrico R$ 175, Holter 24h R$ 175, MAPA 24h R$ 175, ecocardiograma transtorácico com Doppler R$ 250 e ergoespirometria R$ 580. O horário é confirmado pela internet, com pagamento por Pix ou cartão." },
  { q: "A clínica atende aos sábados?", a: "Sim, das 8h30 às 13h. De segunda a sexta, das 7h às 17h." },
  { q: "A 1Cor tem unidade em Alphaville?", a: "Sim, um consultório na Alameda Madeira, 258, sala 308. Os exames são feitos na unidade da Av. Henriqueta Mendes Guerra, 616." },
  { q: "A 1Cor aceita plano de saúde?", a: "O atendimento é particular." },
  { q: "Como falo sobre o meu agendamento?", a: "Fale com a Planta y Raiz pelo WhatsApp (11) 99136-3154 ou pelo chat do site." },
  { q: "Depois da cirurgia cardíaca, para onde eu vou?", a: "Logo depois da cirurgia, o paciente fica alguns dias na UTI, depois vai para o quarto e, com a alta, volta para casa. Em casa, a recuperação continua com o cardiologista e, quando ele liberar, com a reabilitação cardíaca: exercícios acompanhados que ajudam a recuperar a força e a confiança com segurança. Em Barueri, a 1Cor tem programa de reabilitação cardíaca com cardiologista, educador físico, fisioterapeuta, psicólogo e nutricionista, além de ecocardiograma, Holter e teste de esforço para o acompanhamento. Siga sempre as orientações da equipe que fez a cirurgia; dor no peito, falta de ar forte ou desmaio pedem o 192." },
];

export const FALLBACK_CLINICS: PartnerClinic[] = [
  {
    id: "1cor-barueri",
    name: "1Cor (UMCOR) — Unidade Barueri / Alphaville",
    slug: "1cor-umcor-barueri-alphaville",
    unit_label: "Primeira unidade parceira de atendimento presencial.",
    public_contact: {"payment":"Atendimento particular (não aceita planos).","director":"Dr. Joezer Duarte Carvalho, CRM-SP 137467"},
    specialty: "Cardiologia clínica e esportiva",
    description: "Cardiologia e exames do coração em Barueri e Alphaville.",
    address: "Av. Henriqueta Mendes Guerra, 616",
    landmark: "Ao lado da estação Barueri da CPTM",
    neighborhood: "Vila São João",
    city: "Barueri",
    state: "SP",
    zip_code: "06402-215",
    latitude: -23.5113,
    longitude: -46.8763,
    opening_hours: "Segunda a sexta, das 7h às 17h; sábados, das 8h30 às 13h",
    photos: ["/clinicas/1cor-barueri-1.webp","/clinicas/1cor-barueri-2.webp","/clinicas/1cor-barueri-3.webp"],
    services: [
      { id: "consulta", name: "Consulta presencial com médico prescritor", price: 450, kind: "consulta", from: "2027-01-05", prebook: true, about: {"text":"Consulta presencial com médico prescritor, de segunda a sexta, das 7h às 17h, com acompanhamento humanizado.","for":["Idosos e adultos que querem avaliar, com um médico, se a cannabis medicinal é uma opção","Pessoas que já tentaram outros tratamentos e querem uma nova avaliação","Pacientes do coração e atletas, sempre com os exames em dia"],"how":["O médico ouve sua história e confere remédios, doenças e exames.","Ele explica as opções e os riscos. A decisão de receitar depende dessa avaliação.","Quando há indicação, a receita digital vale em todo o Brasil.","O acompanhamento segue nos retornos."]} },
      { id: "ecg", hint: "Sem preparo. Chegue 15 min antes", name: "Eletrocardiograma (ECG)", price: 75, kind: "exame", prep: ["Sem preparo especial. Chegue 15 minutos antes."], about: {"text":"Registra o ritmo elétrico do coração em poucos minutos, sem dor.","for":["Idosos em acompanhamento","Quem vai começar a treinar","Quem teve palpitação, tontura ou pressão alta"],"how":["Você deita e a equipe cola adesivos no peito, nos braços e nas pernas.","O aparelho registra os batimentos em alguns segundos.","O médico analisa o resultado."]} },
      { id: "ergometrico", hint: "Não venha em jejum. Use tênis", name: "Teste Ergométrico", price: 175, kind: "exame", prep: ["Não venha em jejum. De manhã: suco, leite, bolacha ou pão. À tarde: almoço leve.","No dia, até o exame: sem café, chá, refrigerante, muito açúcar, álcool e cigarro.","Use roupa confortável e tênis. Mulheres: sutiã firme ou top. Cabelo preso.","Traga toalha de rosto, exames anteriores (teste e ECG) e a lista dos remédios dos últimos 5 dias.","Não suspenda remédios sem orientação médica.","Remarque se tiver febre, gripe, infecção, diarreia ou problema ortopédico que impeça caminhar.","Limite do aparelho: 120 kg."], about: {"text":"Mostra como o coração e a pressão se comportam no esforço, na esteira.","for":["Atletas e quem vai começar uma atividade física","Quem já operou ou fez procedimento no coração, com liberação do cardiologista","Investigação de cansaço, palpitação ou dor no esforço"],"how":["Adesivos no peito acompanham o coração.","Você caminha na esteira, que acelera aos poucos.","A equipe acompanha tudo e pode parar a qualquer momento."]} },
      { id: "holter", hint: "24 horas com o aparelho", name: "Holter 24h", price: 175, kind: "exame", prep: ["Tome banho antes: não é possível tomar banho com o aparelho.","Evite café, chá verde, refrigerante e bebida alcoólica.","Não use creme ou pomada no peito.","Homens com muitos pelos no peito: depile a região.","Quem usa marca-passo: traga a carteirinha do aparelho."], about: {"text":"Grava os batimentos do coração por 24 horas, enquanto você segue sua rotina.","for":["Quem sente palpitação, tontura ou teve desmaio","Idosos e pacientes com arritmia","Acompanhamento depois de procedimento no coração"],"how":["A equipe coloca o aparelho na clínica.","Você volta para casa e anota o que sentir.","No dia seguinte, devolve o aparelho e o médico analisa."]} },
      { id: "mapa", hint: "24 horas com o aparelho", name: "MAPA 24h", price: 175, kind: "exame", prep: ["Tome banho antes: não é possível tomar banho com o aparelho.","Não pratique atividade física nas 24 horas antes nem durante o uso.","Use roupa confortável, de manga curta e larga.","Homens: camisa abotoada na frente. Mulheres: evite vestido; prefira saia ou calça com blusa."], about: {"text":"Mede a pressão várias vezes ao longo de 24 horas, de dia e de noite.","for":["Quem tem ou pode ter pressão alta","Idosos e pacientes que ajustam remédio da pressão","Quem tem pressão alta só no consultório"],"how":["A equipe coloca o aparelho no braço.","Ele mede a pressão sozinho durante o dia e a noite.","No dia seguinte, você devolve o aparelho e o médico analisa."]} },
      { id: "ergoespirometria", hint: "Refeição leve antes", name: "Ergoespirometria", price: 580, kind: "exame", prep: ["Não venha em jejum: faça uma refeição leve.","Nas 24 horas antes: sem atividade física, álcool e cigarro. Durma bem na véspera.","Sem cafeína nas 2 horas antes.","Não use creme, pomada ou óleo no peito. Homens com muitos pelos no peito: depile.","Não use esmalte nas unhas."], about: {"text":"Teste de esforço com análise da respiração. Mostra sua capacidade física e ajuda a definir a intensidade do treino.","for":["Atletas de todas as modalidades, amadores ou profissionais","Pacientes em reabilitação cardíaca","Investigação de falta de ar no esforço"],"how":["Você usa uma máscara que mede a respiração.","O esforço aumenta aos poucos, com o coração acompanhado.","O médico analisa o resultado para orientar o treino ou o tratamento."]} },
      { id: "cardiologia", name: "Cardiologia clínica e esportiva", about: {"text":"Avaliação do coração com cardiologista da clínica.","for":["Idosos, para prevenção e acompanhamento","Pessoas com pressão alta, colesterol ou doença do coração","Atletas e quem vai começar a treinar"],"how":["Fale com a Planta y Raiz para combinar o horário e o valor.","O cardiologista avalia e indica os exames necessários."]} },
      { id: "reabilitacao", hint: "Programa completo", name: "Programa de reabilitação cardíaca", price: 3060, about: {"text":"Programa de exercícios individualizado, com equipe de cardiologista, educador físico, fisioterapeuta, psicólogo e nutricionista.","for":["Depois de cirurgia ou procedimento no coração","Insuficiência cardíaca ou coronariana","Idosos com síndrome da fragilidade"],"how":["Começa com a liberação do cardiologista.","Os exames ajudam a definir uma intensidade segura.","A equipe acompanha pressão, batimentos e sintomas."]} },
      { id: "atleta", name: "Saúde do atleta", about: {"text":"Avaliação do coração antes de começar, voltar ou aumentar o treino.","for":["Atletas de todas as modalidades","Quem está parado e vai começar uma atividade física","Quem vai participar de prova ou competição"],"how":["O cardiologista conversa sobre sua história e seu treino.","Ele indica os exames, como eletrocardiograma e teste de esforço.","Com os resultados, orienta a intensidade."]} },
      { id: "vacinas", hint: "Também em empresas e condomínios", name: "Vacinas e imunização", about: {"text":"Aplicação de vacinas na clínica e também em empresas e condomínios.","for":["Idosos e pacientes do coração","Famílias","Empresas e condomínios"],"how":["Fale com a Planta y Raiz para saber as vacinas disponíveis e os valores.","A equipe confere a carteira de vacinação e aplica."]} },
      { id: "eco-transtoracico", hint: "Sem preparo. Chegue 15 min antes", name: "Ecocardiograma transtorácico com Doppler colorido", price: 250, kind: "exame", prep: ["Sem preparo especial. Chegue 15 minutos antes."], about: {"text":"Ultrassom do coração: mostra o tamanho, a força e as válvulas, sem dor e sem radiação.","for":["Quem operou o coração ou fez procedimento","Idosos com falta de ar, inchaço ou sopro","Atletas, quando o médico pede"],"how":["Você deita de lado e a equipe passa gel no peito.","O aparelho mostra o coração na tela.","O médico faz o laudo."]} },
      { id: "eco-pediatrico", hint: "Sem preparo", name: "Ecocardiograma pediátrico", prep: ["Sem preparo especial. Chegue 15 minutos antes."], about: {"text":"Ultrassom do coração para bebês, crianças e adolescentes, sem dor e sem radiação.","for":["Crianças com sopro, cansaço ou pedido do pediatra","Jovens atletas, quando o médico pede"],"how":["A criança fica deitada, com o responsável ao lado.","O aparelho mostra o coração na tela.","O médico faz o laudo."]} },
      { id: "clinica-medica", name: "Clínica médica", about: {"text":"Atendimento médico geral, para adultos e idosos.","for":["Check-up e acompanhamento","Queixas do dia a dia"],"how":["Fale com a Planta y Raiz para combinar o horário e o valor."]} },
      { id: "enfermagem", name: "Enfermagem", about: {"text":"Cuidados de enfermagem na clínica.","for":["Pacientes com orientação ou pedido de um profissional de saúde"],"how":["Fale com a Planta y Raiz para saber os procedimentos e os valores."]} },
      { id: "estetica", name: "Estética", about: {"text":"Serviços de estética na clínica.","for":["Adultos, depois de avaliação"],"how":["Fale com a Planta y Raiz para saber os serviços e os valores."]} },
    ],
    partner_pharmacies: [],
    doctor_name: "Dr. Pedro Moreira",
    // Enquanto o CRM estiver vazio, a consulta não aparece nem pode ser agendada.
    doctor_crm: null,
    doctor_photo: "/clinicas/1cor/dr-pedro-800.webp",
    doctor_areas: "clínica geral e medicina integrativa",
    consultation_hours: "Segunda a sexta, das 7h às 17h",
    consultation_price: 450,
    closed_from: "2026-12-21",
    closed_until: "2027-01-04",
    page: {
      logo: {
        src: "/clinicas/1cor/logo.webp",
        alt: "Logotipo da clínica 1Cor"
      },
      instagram_url: "https://www.instagram.com/umcor_/",
      title: "1Cor + Planta y Raiz: Cardiologia, Exames do Coração e Médico Prescritor de Cannabis Medicinal, de segunda a sexta, em Barueri e Alphaville, São Paulo",
      badge: "Ao lado da estação Barueri (CPTM)",
      slides: [
        {
          src: "/clinicas/1cor/banner-exames-1920.webp",
          srcset: "/clinicas/1cor/banner-exames-1280.webp 1280w, /clinicas/1cor/banner-exames-1920.webp 1920w",
          mobile: "/clinicas/1cor/banner-exames-celular-800.webp",
          mobile_srcset: "/clinicas/1cor/banner-exames-celular-480.webp 480w, /clinicas/1cor/banner-exames-celular-800.webp 800w",
          alt: "Profissional da 1Cor mede a pressão de paciente antes do teste na esteira"
        },
        {
          src: "/clinicas/1cor/banner-cardiologia-1920.webp",
          srcset: "/clinicas/1cor/banner-cardiologia-1280.webp 1280w, /clinicas/1cor/banner-cardiologia-1920.webp 1920w",
          mobile: "/clinicas/1cor/banner-cardiologia-celular-800.webp",
          mobile_srcset: "/clinicas/1cor/banner-cardiologia-celular-480.webp 480w, /clinicas/1cor/banner-cardiologia-celular-800.webp 800w",
          alt: "Casal correndo ao ar livre"
        },
        {
          src: "/clinicas/1cor/banner-reabilitacao-1920.webp",
          srcset: "/clinicas/1cor/banner-reabilitacao-1280.webp 1280w, /clinicas/1cor/banner-reabilitacao-1920.webp 1920w",
          mobile: "/clinicas/1cor/banner-reabilitacao-celular-800.webp",
          mobile_srcset: "/clinicas/1cor/banner-reabilitacao-celular-480.webp 480w, /clinicas/1cor/banner-reabilitacao-celular-800.webp 800w",
          alt: "Paciente com caneleiras faz exercício de reabilitação na 1Cor"
        },
        {
          src: "/clinicas/1cor/banner-vacinas-1920.webp",
          srcset: "/clinicas/1cor/banner-vacinas-1280.webp 1280w, /clinicas/1cor/banner-vacinas-1920.webp 1920w",
          mobile: "/clinicas/1cor/banner-vacinas-celular-800.webp",
          mobile_srcset: "/clinicas/1cor/banner-vacinas-celular-480.webp 480w, /clinicas/1cor/banner-vacinas-celular-800.webp 800w",
          alt: "Mãos com luvas preparam uma vacina"
        },
        {"src":"/clinicas/1cor/banner-medico-1920.webp","srcset":"/clinicas/1cor/banner-medico-1280.webp 1280w, /clinicas/1cor/banner-medico-1920.webp 1920w","mobile":"/clinicas/1cor/banner-medico-celular-800.webp","mobile_srcset":"/clinicas/1cor/banner-medico-celular-480.webp 480w, /clinicas/1cor/banner-medico-celular-800.webp 800w","alt":"Dr. Pedro Moreira no consultório","doctor":true}
      ],
      gallery: [
        {
          src: "/clinicas/1cor/fachada-960.webp",
          srcset: "/clinicas/1cor/fachada-320.webp 320w, /clinicas/1cor/fachada-640.webp 640w, /clinicas/1cor/fachada-960.webp 960w",
          alt: "Fachada da clínica 1Cor (UMCOR) em Barueri, com o coração vermelho na parede"
        },
        {
          src: "/clinicas/1cor/medico-consultorio-1600.webp",
          srcset: "/clinicas/1cor/medico-consultorio-480.webp 480w, /clinicas/1cor/medico-consultorio-960.webp 960w, /clinicas/1cor/medico-consultorio-1600.webp 1600w",
          alt: "Médico da 1Cor no consultório"
        },
        {
          src: "/clinicas/1cor/teste-ergometrico-800.webp",
          srcset: "/clinicas/1cor/teste-ergometrico-320.webp 320w, /clinicas/1cor/teste-ergometrico-480.webp 480w, /clinicas/1cor/teste-ergometrico-800.webp 800w",
          alt: "Sala do teste ergométrico da 1Cor em Barueri"
        },
        {
          src: "/clinicas/1cor/reabilitacao-800.webp",
          srcset: "/clinicas/1cor/reabilitacao-320.webp 320w, /clinicas/1cor/reabilitacao-480.webp 480w, /clinicas/1cor/reabilitacao-800.webp 800w",
          alt: "Sala de reabilitação cardíaca da 1Cor"
        },
        {
          src: "/clinicas/1cor/placa-702.webp",
          srcset: "/clinicas/1cor/placa-320.webp 320w, /clinicas/1cor/placa-480.webp 480w, /clinicas/1cor/placa-702.webp 702w",
          alt: "Placa da clínica 1Cor na Av. Henriqueta Mendes Guerra, 616"
        }
      ],
      audiences: [
        {
          "title": "Idosos",
          "text": "Cuidar do coração ajuda a manter a autonomia. A avaliação mostra como estão os batimentos e a pressão.",
          "service_ids": [
            "ecg",
            "mapa",
            "holter",
            "consulta"
          ]
        },
        {
          "title": "Depois de cirurgia ou procedimento no coração",
          "text": "Para quem operou, colocou stent ou marca-passo. Os exames e a reabilitação começam com a liberação do cardiologista.",
          "service_ids": [
            "eco-transtoracico",
            "holter",
            "reabilitacao",
            "consulta"
          ]
        },
        {
          "title": "Atletas de todas as modalidades",
          "text": "Avaliação do coração antes de começar, voltar ou aumentar o treino. Quem compete deve avisar o médico: produtos com THC são proibidos em competição.",
          "service_ids": [
            "ergometrico",
            "ergoespirometria",
            "ecg",
            "consulta"
          ]
        }
      ],
      highlights: [
        "Desde 2010 · equipe formada no Incor",
        "Particular · Pix ou cartão",
        "Sábados até 13h",
        "Responsável técnico: Dr. Joezer Duarte Carvalho (CRM-SP 137467)"
      ],
      program: {
        service_id: "reabilitacao",
        title: "Reabilitação cardíaca",
        text: "Programa de exercícios individualizado, com equipe de cardiologista, educador físico, fisioterapeuta, psicólogo e nutricionista.",
        items: [
          "Pessoas de risco cardiovascular moderado a alto",
          "Insuficiência coronariana ou cardíaca",
          "Pré e pós-transplante cardíaco e pós-operatório de cirurgia do coração",
          "Desmaio reflexo (disautonomia)",
          "Idosos com síndrome da fragilidade",
          "Pacientes oncológicos"
        ],
        note: "Início com liberação do cardiologista. Valor do programa: R$ 3.060."
      },
      guide: {
        heading: "Vida depois da cirurgia cardíaca: reabilitação na Clínica 1Cor (UMCOR)",
        intro: "Guia educativo para pacientes e familiares que passaram por cirurgia do coração (ponte de safena, troca de válvula ou procedimentos cardíacos) e buscam recuperação segura em Barueri e Alphaville.",
        items: [
          { title: "As primeiras semanas pós-cirurgia", text: "O corpo utiliza muita energia na cicatrização e o cansaço é esperado. Caminhadas curtas, sono regular e alimentação leve ajudam na recuperação. Quem passou por esternotomia deve evitar carregar peso e forçar os braços pelo prazo orientado pelo cirurgião." },
          { title: "Reabilitação cardíaca supervisionada", text: "Após liberação do cardiologista, o retorno aos exercícios é feito de forma gradual na 1Cor (UMCOR), com pressão arterial, batimentos e sintomas monitorados. O teste ergométrico ou a ergoespirometria definem a zona segura de esforço." },
          { title: "Trabalho, direção, viagens e rotina", text: "Cada atividade tem seu momento certo, conforme o tipo de cirurgia e a evolução clínica. A volta ao trabalho, à direção e à vida ativa acontece de maneira progressiva e alinhada com o cardiologista." },
          { title: "Cuidados diários e saúde emocional", text: "Controlar pressão, colesterol e diabetes, não fumar e manter os medicamentos exatamente como receitados protegem o resultado da cirurgia. Medo, ansiedade ou tristeza no pós-operatório são frequentes e merecem acolhimento médico e psicológico." },
        ],
        alert: "Sinais de alerta: dor no peito, falta de ar intensa, desmaio, febre ou secreção na cicatriz exigem atendimento imediato — ligue 192 (SAMU) ou procure o pronto-socorro.",
        note: "Conteúdo educativo da Clínica 1Cor (UMCOR) + Planta y Raíz. Não substitui a consulta nem as orientações do seu cirurgião cardiovascular.",
      },
      whatsapp_text: "Olá, vim pelo site da Planta y Raiz e quero agendar um exame",
      faq: CLINIC_FAQ,
      units: [
        {
          name: "Unidade Barueri (exames)",
          address: "Av. Henriqueta Mendes Guerra, 616 – Vila São João, Barueri – SP, 06402-215",
          note: "Ao lado da estação Barueri da CPTM. Os exames são feitos aqui."
        },
        {
          name: "Unidade Alphaville (consultório)",
          address: "Alameda Madeira, 258 – Sala 308, Alphaville, Barueri – SP, 06454-010"
        }
      ],
      prep_note: "Fonte: orientações da 1Cor. Em caso de dúvida, fale com a Planta y Raiz."
    },
  },
];

export const clinicFullAddress = (c: PartnerClinic) =>
  `${c.address} – ${c.neighborhood}, ${c.city} – ${c.state}, CEP ${c.zip_code}`;

/** "R$ 3.060" ou "R$ 75,50". */
export const clinicPrice = (v: number) => `R$ ${Number(v).toLocaleString("pt-BR", { minimumFractionDigits: Number.isInteger(Number(v)) ? 0 : 2 })}`;

/** Todo contato é pela Planta y Raiz (Enfª Brisa), nunca direto com a clínica. */
export const pyrWhatsapp = (text: string) => `https://wa.me/${BRISA_WHATSAPP}?text=${encodeURIComponent(text)}`;

const safeImage = (u: unknown): u is string => typeof u === "string" && /^(https:\/\/|\/[^/\\])/.test(u);

const list = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);

/** Conteúdo do painel: descarta imagem com endereço inseguro. */
function cleanPage(p: unknown): ClinicPageContent {
  if (!p || typeof p !== "object" || Array.isArray(p)) return {};
  const page = p as ClinicPageContent;
  const images = (v: unknown) => list<ClinicImage>(v).filter((i) => i && safeImage(i.src) && (!i.mobile || safeImage(i.mobile)));
  return {
    ...page, slides: images(page.slides), gallery: images(page.gallery), logo: safeImage(page.logo?.src) ? page.logo : undefined,
    highlights: list<string>(page.highlights), units: list<ClinicUnit>(page.units), faq: list<{ q: string; a: string }>(page.faq), audiences: list<ClinicAudience>(page.audiences).filter((a) => a?.title && Array.isArray(a.service_ids)),
  };
}

/** Converte as linhas do banco, descartando o que não dá para pôr no mapa. */
export function normalizeClinics(rows: unknown): PartnerClinic[] {
  if (!Array.isArray(rows)) return [];
  return (rows as Partial<PartnerClinic>[])
    .filter((r) => r && r.id && r.name && Number.isFinite(r.latitude) && Number.isFinite(r.longitude))
    .map((r) => ({
      id: String(r.id),
      name: String(r.name),
      slug: r.slug ?? String(r.id),
      unit_label: r.unit_label || null,
      public_contact: r.public_contact && typeof r.public_contact === "object" ? r.public_contact : {},
      specialty: r.specialty ?? "",
      description: r.description ?? "",
      address: r.address ?? "",
      landmark: r.landmark || null,
      neighborhood: r.neighborhood ?? "",
      city: r.city ?? "",
      state: r.state ?? "",
      zip_code: r.zip_code ?? "",
      latitude: Number(r.latitude),
      longitude: Number(r.longitude),
      opening_hours: r.opening_hours ?? "",
      photos: Array.isArray(r.photos) ? r.photos.filter(safeImage) : [],
      services: Array.isArray(r.services) ? r.services : [],
      partner_pharmacies: Array.isArray(r.partner_pharmacies) ? r.partner_pharmacies : [],
      doctor_name: r.doctor_name || null,
      doctor_crm: r.doctor_crm || null,
      doctor_photo: safeImage(r.doctor_photo) ? r.doctor_photo : null,
      doctor_areas: r.doctor_areas || null,
      consultation_hours: r.consultation_hours || null,
      consultation_price: r.consultation_price == null ? null : Number(r.consultation_price),
      closed_from: r.closed_from || null,
      closed_until: r.closed_until || null,
      page: cleanPage(r.page),
    }));
}
