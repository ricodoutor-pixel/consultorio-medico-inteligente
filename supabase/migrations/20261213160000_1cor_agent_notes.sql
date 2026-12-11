-- Enfª Brisa por voz: mais informações sobre a 1Cor para responder pacientes (page.agent_notes,
-- só para a assistente, não aparece na página). Fonte: site da UMCOR/1Cor e Doctoralia, lidos em 11/12/2026.
-- Sem preços novos e sem telefone, WhatsApp ou e-mail da clínica.
update public.partner_clinics
set page = coalesce(page, '{}'::jsonb) || jsonb_build_object('agent_notes', jsonb_build_array(
  'História: a 1Cor (UMCOR) foi fundada em 2010 por profissionais formados no Incor, um dos principais centros de cardiologia de alta complexidade de São Paulo. Em 2012 passou a fazer avaliação cardiológica e acompanhamento de atletas; depois chegaram as vacinas e a estética.',
  'Diretor técnico da clínica: Dr. Joezer Duarte Carvalho, CRM-SP 137467. Não cite outros médicos da equipe pelo nome.',
  'Avaliação dos pacientes no Doctoralia: média 5 de 5 estrelas.',
  'Pela Planta y Raiz o atendimento é particular, com pagamento antecipado por Pix ou cartão. Não fale de convênio ou plano de saúde.',
  'Doppler: a 1Cor faz o ecocardiograma transtorácico com Doppler colorido, que é o ultrassom do coração (às vezes chamado de ecodoppler do coração). A clínica não faz Doppler vascular, como o das carótidas, das veias ou das artérias das pernas. Se pedirem esse exame, explique com gentileza que ele não é feito na 1Cor e que o médico pode indicar onde fazer.',
  'Ecocardiograma transtorácico: ajuda o médico a ver o músculo do coração, as válvulas, o pericárdio, sopros, alterações de nascença e a aorta, e a acompanhar quem já tem doença do coração.',
  'Teste ergométrico: avalia o coração antes, durante e depois do esforço na esteira. Ajuda o médico a investigar arritmias, pressão que sobe demais no esforço e falta de sangue no coração (isquemia), e a liberar treinos com segurança.',
  'Ergoespirometria (teste ergoespirométrico): é o teste de esforço com máscara que mede a respiração. Mostra a capacidade física e o condicionamento, muito usado por atletas e na reabilitação para definir a intensidade do treino.',
  'Holter 24 horas: aparelho ligado ao peito por fios que grava a atividade elétrica do coração por um dia inteiro; ajuda a entender palpitações e desmaios.',
  'MAPA 24 horas: aparelho no braço que mede a pressão sozinho a cada 20 ou 30 minutos, de dia e de noite; ajuda a confirmar ou acompanhar pressão alta.',
  'Eletrocardiograma de repouso: mostra se há falha na condução elétrica do coração, como arritmia, coração acelerado ou lento. É um exame inicial: pode levar o médico a pedir outros.',
  'Cardiologia da 1Cor: consultas, check-up, liberação para treinos, acompanhamento de atletas e programas para quem operou o coração, teve infarto, fez transplante, tem angina, pressão alta, doença de válvula, arritmia, marca-passo, colesterol alto, diabetes ou obesidade. Horário e valor da consulta de cardiologia são combinados pela Planta y Raiz.',
  'Clínica médica da 1Cor: check-up, consultas de rotina, pressão alta, diabetes, colesterol e triglicérides, obesidade e emagrecimento, doenças crônicas e respiratórias comuns, pedido e leitura de exames de sangue. Horário e valor combinados pela Planta y Raiz.',
  'Vacinas na 1Cor: meningocócica B, meningocócica C, meningocócica ACWY, rotavírus, varicela, hexavalente, febre tifoide, HPV, dengue, pneumocócica 23, hepatite A, hepatite B, febre amarela e imunoglobulina anti-Rh. Também vacina contra gripe em empresas e condomínios, com a equipe indo até o local. Disponibilidade e valores combinados pela Planta y Raiz.',
  'Enfermagem na 1Cor: medida de pressão, oximetria, glicemia, aplicação de injeções e insulina, colocação do sensor de glicose FreeStyle Libre, curativos de ferimentos e queimaduras, cuidado de feridas (estomaterapia), bioimpedância e colocação de brincos. Valores combinados pela Planta y Raiz.',
  'Estética na 1Cor: toxina botulínica, preenchimentos, laser de CO2, peelings e fios de sustentação. Valores combinados pela Planta y Raiz; não prometa resultado.',
  'Ecocardiograma pediátrico: feito em bebês, crianças e adolescentes; horário e valor combinados pela Planta y Raiz.'
))
where slug = '1cor-umcor-barueri-alphaville';
