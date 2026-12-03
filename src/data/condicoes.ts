// Páginas /tratamentos/* — textos revisados em 03/12/2026 (autorizado pelo Dr. Edilson).
// Regras CFM/Anvisa: sem promessa de cura ou de resultado, sem percentuais de melhora, sem nomes de
// variedades, marcas ou produtos, sem estudos não conferidos e sem "especialista" sem RQE.
// Texto anterior guardado em docs/historico/SEOCondicoes_textos_ate_2026-12-03.tsx.txt.

export interface ConditionPage {
  title: string;
  h1: string;
  description: string;
  cid: string;
  content: string[];
  /** Só nas páginas de normas: documentos e normas oficiais citados. */
  documents?: string[];
  references?: string[];
}

const AVALIACAO =
  "A indicação de qualquer tratamento, inclusive com canabidiol, depende de avaliação médica individual. O médico pode indicar, não indicar ou sugerir outras opções, e o tratamento já em curso não deve ser interrompido sem orientação.";
const COMO_AGENDAR =
  "Na Planta y Raiz, a consulta é online, de qualquer lugar do Brasil: por vídeo (R$ 150) ou por chat (R$ 100). Quando há prescrição, a receita é digital, com assinatura ICP-Brasil.";

export const CONDITIONS: Record<string, ConditionPage> = {
  ansiedade: {
    title: "Cannabis medicinal e ansiedade | Planta y Raiz",
    h1: "Ansiedade e cannabis medicinal: o que saber antes da consulta",
    description: "Informações sobre o uso de canabidiol na ansiedade e como agendar avaliação médica online. Consulta por vídeo R$ 150, por chat R$ 100.",
    cid: "F41",
    content: [
      "A ansiedade em excesso pode atrapalhar o sono, o trabalho e as relações. Ela tem várias causas e várias formas de cuidado, com ou sem medicamentos.",
      "O canabidiol (CBD) é estudado em alguns quadros de ansiedade. As pesquisas ainda são limitadas e a resposta varia de pessoa para pessoa.",
      AVALIACAO,
      COMO_AGENDAR,
    ],
  },
  "dor-cronica": {
    title: "Cannabis medicinal e dor crônica | Planta y Raiz",
    h1: "Dor crônica e cannabis medicinal: o que saber antes da consulta",
    description: "Informações sobre o uso de canabinoides na dor crônica e como agendar avaliação médica online. Consulta por vídeo R$ 150, por chat R$ 100.",
    cid: "G89.4",
    content: [
      "Dor crônica é a dor que dura mais de três meses. Ela pode vir de causas diferentes, e o cuidado costuma combinar várias abordagens.",
      "Os canabinoides são estudados no manejo de alguns tipos de dor crônica. Os resultados variam conforme o tipo de dor e a pessoa, e há efeitos colaterais e interações com outros remédios a considerar.",
      AVALIACAO,
      COMO_AGENDAR,
    ],
  },
  epilepsia: {
    title: "Cannabis medicinal e epilepsia | Planta y Raiz",
    h1: "Epilepsia e cannabis medicinal: o que saber antes da consulta",
    description: "Informações sobre o uso de canabidiol em algumas epilepsias e como agendar avaliação médica online. Consulta por vídeo R$ 150, por chat R$ 100.",
    cid: "G40",
    content: [
      "O canabidiol tem uso estudado em algumas formas de epilepsia, principalmente as de difícil controle. Ele não substitui o acompanhamento com o médico que trata a epilepsia.",
      "O ajuste de qualquer remédio para crises deve ser feito com cuidado, porque mudanças sem orientação podem desencadear crises.",
      "Em caso de crise que dura mais de 5 minutos, crises seguidas ou dificuldade para respirar, ligue 192 (SAMU).",
      AVALIACAO,
      COMO_AGENDAR,
    ],
  },
  insonia: {
    title: "Cannabis medicinal e insônia | Planta y Raiz",
    h1: "Insônia e cannabis medicinal: o que saber antes da consulta",
    description: "Informações sobre canabinoides e sono e como agendar avaliação médica online. Consulta por vídeo R$ 150, por chat R$ 100.",
    cid: "G47.0",
    content: [
      "A insônia tem muitas causas: estresse, dor, uso de telas, horários irregulares, outros problemas de saúde e alguns remédios. Entender a causa é o primeiro passo.",
      "Hábitos de sono ajudam: horário regular, quarto escuro e fresco, e evitar telas e cafeína à noite.",
      "Os canabinoides são estudados em distúrbios do sono. As evidências ainda são limitadas e a resposta varia de pessoa para pessoa.",
      AVALIACAO,
      COMO_AGENDAR,
    ],
  },
  depressao: {
    title: "Cannabis medicinal e depressão | Planta y Raiz",
    h1: "Depressão e cannabis medicinal: o que saber antes da consulta",
    description: "Informações sobre canabidiol e depressão e como agendar avaliação médica online. Consulta por vídeo R$ 150, por chat R$ 100.",
    cid: "F32",
    content: [
      "A depressão é uma doença que tem tratamento e merece acompanhamento médico contínuo.",
      "O canabidiol é estudado como possível apoio em alguns casos, mas as pesquisas ainda são iniciais. Ele não substitui os tratamentos já indicados pelo seu médico.",
      "Se você pensa em se machucar ou em tirar a própria vida, ligue 188 (CVV, 24 horas, gratuito) ou 192 (SAMU).",
      AVALIACAO,
      COMO_AGENDAR,
    ],
  },
  fibromialgia: {
    title: "Cannabis medicinal e fibromialgia | Planta y Raiz",
    h1: "Fibromialgia e cannabis medicinal: o que saber antes da consulta",
    description: "Informações sobre canabinoides na fibromialgia e como agendar avaliação médica online. Consulta por vídeo R$ 150, por chat R$ 100.",
    cid: "M79.7",
    content: [
      "A fibromialgia causa dor espalhada pelo corpo, cansaço e alterações do sono. O cuidado costuma combinar atividade física orientada, sono, acompanhamento emocional e, quando indicado, remédios.",
      "Os canabinoides são estudados no alívio de sintomas da fibromialgia. Os resultados variam e ainda há poucas pesquisas de longo prazo.",
      AVALIACAO,
      COMO_AGENDAR,
    ],
  },
  parkinson: {
    title: "Cannabis medicinal e Parkinson | Planta y Raiz",
    h1: "Parkinson e cannabis medicinal: o que saber antes da consulta",
    description: "Informações sobre canabinoides no Parkinson e como agendar avaliação médica online. Consulta por vídeo R$ 150, por chat R$ 100.",
    cid: "G20",
    content: [
      "Na doença de Parkinson, além dos sintomas motores, podem aparecer alterações do sono, dor e ansiedade.",
      "Os canabinoides são estudados para alguns desses sintomas, como apoio ao tratamento principal. Eles não substituem os remédios do Parkinson nem tratam a causa da doença.",
      AVALIACAO,
      COMO_AGENDAR,
    ],
  },
  autismo: {
    title: "Cannabis medicinal e autismo (TEA) | Planta y Raiz",
    h1: "Autismo (TEA) e cannabis medicinal: o que saber antes da consulta",
    description: "Informações sobre canabidiol no Transtorno do Espectro Autista e como agendar avaliação médica online. Consulta por vídeo R$ 150, por chat R$ 100.",
    cid: "F84.0",
    content: [
      "O Transtorno do Espectro Autista (TEA) se manifesta de formas muito diferentes em cada pessoa. O cuidado envolve família, escola e equipe de saúde.",
      "O canabidiol é estudado para alguns sintomas associados, como irritabilidade e alterações do sono. As pesquisas ainda são limitadas e a resposta varia.",
      "Em crianças e adolescentes, qualquer indicação exige avaliação cuidadosa e acompanhamento próximo.",
      AVALIACAO,
      COMO_AGENDAR,
    ],
  },
  "esclerose-multipla": {
    title: "Cannabis medicinal e esclerose múltipla | Planta y Raiz",
    h1: "Esclerose múltipla e cannabis medicinal: o que saber antes da consulta",
    description: "Informações sobre canabinoides na esclerose múltipla e como agendar avaliação médica online. Consulta por vídeo R$ 150, por chat R$ 100.",
    cid: "G35",
    content: [
      "Na esclerose múltipla, sintomas como rigidez muscular (espasticidade) e dor podem afetar o dia a dia.",
      "Medicamentos à base de canabinoides são estudados para alguns desses sintomas, como apoio ao tratamento principal com o neurologista.",
      AVALIACAO,
      COMO_AGENDAR,
    ],
  },
  tdah: {
    title: "Cannabis medicinal e TDAH | Planta y Raiz",
    h1: "TDAH e cannabis medicinal: o que saber antes da consulta",
    description: "Informações sobre canabinoides e TDAH e como agendar avaliação médica online. Consulta por vídeo R$ 150, por chat R$ 100.",
    cid: "F90",
    content: [
      "O TDAH tem tratamentos com boa base de estudos. O uso de canabinoides no TDAH ainda é pouco estudado e considerado experimental.",
      "Por isso, qualquer indicação exige avaliação completa e acompanhamento próximo.",
      AVALIACAO,
      COMO_AGENDAR,
    ],
  },
  "dor-neuropatica": {
    title: "Dor neuropática e cannabis medicinal | Planta y Raiz",
    h1: "Dor neuropática e cannabis medicinal: o que saber antes da consulta",
    description: "Informações sobre canabinoides na dor neuropática e como agendar avaliação médica online. Consulta por vídeo R$ 150, por chat R$ 100.",
    cid: "M79.2 / G62",
    content: [
      "A dor neuropática vem de lesão ou alteração dos nervos e costuma causar queimação, choque ou formigamento. Exemplos são a neuropatia diabética e algumas neuralgias.",
      "Os canabinoides são estudados no manejo de alguns tipos de dor neuropática. Os resultados variam e é preciso considerar efeitos colaterais e interações com outros remédios.",
      AVALIACAO,
      COMO_AGENDAR,
    ],
  },
  alzheimer: {
    title: "Cannabis medicinal e Alzheimer: como funciona a avaliação | Planta y Raiz",
    h1: "Alzheimer e cannabis medicinal: o que saber antes da consulta",
    description: "Informações sobre o uso de canabidiol em pessoas com Alzheimer e como agendar avaliação médica online. Consulta por vídeo R$ 150, por chat R$ 100.",
    cid: "G30",
    content: [
      "A doença de Alzheimer é a causa mais comum de demência. Além da perda de memória, muitas famílias convivem com agitação, alterações do sono e mudanças de comportamento.",
      "Pesquisas estudam o uso de canabinoides, como o canabidiol (CBD), para alguns desses sintomas. Os resultados ainda são limitados e variam de pessoa para pessoa. O canabidiol não trata a causa da doença e não substitui o acompanhamento com o médico de referência do paciente.",
      "Como funciona a avaliação: o médico conversa com o paciente e a família, revê os remédios em uso (importante, por causa de interações) e avalia se há indicação. Ele pode indicar, não indicar ou sugerir outras opções. Quando há prescrição, a receita é digital, com assinatura ICP-Brasil.",
      "Valores: consulta por vídeo R$ 150, por chat R$ 100. Antes, se preferir, a Orientação Técnica (R$ 30) ajuda a organizar as informações; ela é só o início do cuidado e não substitui a consulta.",
      "Importante: em caso de piora súbita, confusão intensa, queda ou febre, procure atendimento presencial ou ligue 192 (SAMU).",
    ],
  },
  "renovacao-receita-especial": {
    title: "Renovação de receita de controle especial online | Planta y Raiz",
    h1: "Renovação de receita de controle especial online: passo a passo",
    description: "Como funciona a renovação de receita de controle especial por telemedicina, com assinatura digital ICP-Brasil. Consulta por vídeo R$ 150, por chat R$ 100.",
    cid: "Z76.0",
    content: [
      "A renovação de receita é uma nova consulta: o médico reavalia o tratamento antes de decidir se renova, ajusta ou suspende. Nenhuma consulta garante a emissão de receita.",
      "Prescrições digitais com certificado ICP-Brasil são previstas na regulamentação da telessaúde e da prescrição de controlados.",
      "Na Planta y Raiz, você escolhe o médico, envia seu histórico e a receita anterior e é atendido online. Quando o médico emite a receita, ela fica disponível para download na sua conta, com validação digital.",
      COMO_AGENDAR,
    ],
    documents: ["Receita de controle especial", "Notificação de receita (quando aplicável)", "Assinatura digital ICP-Brasil"],
    references: [
      "Conselho Federal de Medicina — Resolução CFM nº 2.314/2022 (telemedicina)",
      "Ministério da Saúde — Portaria SVS/MS nº 344/1998 (substâncias sujeitas a controle especial)",
      "Lei nº 14.510/2022 (telessaúde)",
    ],
  },
  "regulamentacao-anvisa-rdc-660": {
    title: "RDC 660/2022 da Anvisa: o que o paciente precisa saber | Planta y Raiz",
    h1: "RDC 660/2022 da Anvisa: o que o paciente precisa saber",
    description: "Como funciona a autorização da Anvisa para importação de produto de cannabis por pessoa física, com prescrição médica.",
    cid: "RDC 660",
    content: [
      "A RDC nº 660/2022 da Anvisa define como a pessoa física pode importar produto derivado de cannabis para uso próprio, com prescrição médica.",
      "O pedido é feito pelo próprio paciente no portal Gov.br, com a receita médica e os documentos pedidos pela Anvisa. O prazo de análise é definido pela Anvisa.",
      "Também existem produtos regularizados pela Anvisa vendidos em farmácias com receita (RDC 327/2019). O médico explica qual caminho se aplica ao seu caso.",
      COMO_AGENDAR,
    ],
    documents: ["Receita médica", "Documento de identificação", "Cadastro no Gov.br"],
    references: [
      "Anvisa — RDC nº 660, de 30 de março de 2022",
      "Anvisa — RDC nº 327, de 9 de dezembro de 2019",
    ],
  },
};
