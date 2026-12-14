-- Salva o Contrato de Parceria Operacional, Gestão Digital e Disponibilização de Espaço Clínico
-- no registro da 1Cor (partner_clinics.page.partnership_contract) para consulta e download em PDF
-- no painel da clínica (/clinica/painel), sem alterar contratos B2B históricos em b2b_contracts.

UPDATE public.partner_clinics
   SET page = jsonb_set(
     coalesce(page, '{}'::jsonb),
     '{partnership_contract}',
     $contract${
       "title": "CONTRATO DE PARCERIA OPERACIONAL, GESTÃO DIGITAL E DISPONIBILIZAÇÃO DE ESPAÇO CLÍNICO",
       "updated_at": "2026-12-14",
       "preamble": [
         "Pelo presente instrumento particular de consulta e parceria operacional, de um lado:",
         "UNIDADE CLÍNICA PARCEIRA: 1COR (UMCOR) — UNIDADE BARUERI / ALPHAVILLE, com endereço na Av. Henriqueta Mendes Guerra, 616 – Vila São João, Barueri – SP, CEP 06402-215 (e eventuais referências operacionais locais), doravante denominada CLÍNICA PARCEIRA; e",
         "OPERADORA DA PLATAFORMA E INFRAESTRUTURA: 30.740.319 EDILSON BEZERRA DA SILVA, inscrita no CNPJ sob o nº 30.740.319/0001-14, representada por seu titular Edilson Bezerra da Silva, doravante denominada PLATAFORMA / OPERADORA.",
         "As partes têm entre si justo e acordado o presente contrato, disponibilizado para consulta na página da clínica, que se regerá pelas cláusulas abaixo:"
       ],
       "clauses": [
         {
           "heading": "Cláusula 1ª — Objeto e Início das Operações Presenciais",
           "paragraphs": [
             "O presente instrumento regula a parceria operacional para atendimentos médicos presenciais na CLÍNICA PARCEIRA, com disponibilização de estrutura/espaço clínico da unidade, sistema de agendamento, atendimento/triagem e infraestrutura digital fornecidos pela PLATAFORMA / OPERADORA.",
             "Os atendimentos presenciais programados com o Dr. Pedro Moreira têm início previsto a partir de 05 de janeiro de 2027, conforme grade de dias e horários alinhada entre as partes."
           ]
         },
         {
           "heading": "Cláusula 2ª — Justificativa do Pacote Mensal de R$ 3.500,00 (Custos Operacionais e Tecnológicos)",
           "paragraphs": [
             "Quando contratado ou aplicado no âmbito da gestão operacional e tecnológica da unidade, o valor mensal de R$ 3.500,00 (três mil e quinhentos reais) corresponde à cobertura de custos operacionais, tecnológicos e de presença da operação, assim distribuídos como referência de composição:",
             "• Serviços de IA e automações (R$ 650,00): consumo de APIs de inteligência artificial, processamento do agente/assistente da unidade (incluindo o fluxo vinculado à Enfª Clara e automações de acompanhamento) e manutenção das rotinas automatizadas;",
             "• Hospedagem de aplicação e ambiente web (R$ 300,00): servidores, hospedagem da página da clínica e do painel de gestão/agendamento, certificados de segurança e estabilidade do ambiente;",
             "• Banco de dados e armazenamento (R$ 250,00): persistência de dados operacionais, registros de agendamento/CRM, cópias de segurança e armazenamento de arquivos;",
             "• Gestão de redes sociais e presença digital (R$ 700,00): planejamento editorial, criação de arte e copy e publicação nas redes e perfil local da clínica;",
             "• Deslocamento e operação presencial (R$ 1.600,00): transporte/passagens e alimentação nas agendas presenciais e alinhamentos na unidade em Barueri/Alphaville (ex.: R$ 550,00 de deslocamento e R$ 1.050,00 de alimentação, ajustáveis conforme a frequência presencial).",
             "Mídia paga: eventual orçamento de anúncios patrocinados (Meta Ads / Google Ads) não se confunde com os custos técnicos e operacionais acima, sendo definido à parte quando aplicável."
           ]
         },
         {
           "heading": "Cláusula 3ª — Regra de Partilha (60 / 40) e Percentual de 5% sobre Serviços da Clínica",
           "paragraphs": [
             "Partilha 60 / 40 nas consultas presenciais: Salvo ajuste específico em contrário, o valor bruto das consultas presenciais intermediadas pela parceria será repartido na proporção de 60% (sessenta por cento) para o Médico Atendente (Dr. Pedro Moreira) e 40% (quarenta por cento) destinados à estrutura operacional/clínica e à PLATAFORMA / OPERADORA (conforme quadro de distribuição acordado entre a unidade e a plataforma, sem prejuízo da regra geral de transparência de repasses).",
             "Percentual de 5% sobre serviços da clínica: Sobre os serviços da CLÍNICA PARCEIRA integrados ao fluxo/agendamento ou intermediação da parceria (exames, procedimentos ou serviços clínicos da unidade, observada a regulamentação aplicável), incidirá o percentual de 5% (cinco por cento) a título de taxa de intermediação/operação tecnológica e administrativa da PLATAFORMA / OPERADORA, respeitando-se rigorosamente a vedação ética a pagamento por simples indicação ou encaminhamento.",
             "Prazo de repasse: Os repasses apurados serão liquidados conforme o calendário financeiro acordado entre as partes (com referência de repasse até o 10º dia útil do mês subsequente ao atendimento/competência, mediante conferência)."
           ]
         },
         {
           "heading": "Cláusula 4ª — Atuação e Responsabilidades do Dr. Pedro Moreira",
           "paragraphs": [
             "Compete ao Dr. Pedro Moreira prestar os atendimentos médicos presenciais com inscrição ativa no CRM, observando estritamente o Código de Ética Médica, as resoluções do CFM e as normas sanitárias vigentes.",
             "O Dr. Pedro Moreira detém plena autonomia profissional, diagnóstica e terapêutica, não sofrendo ingerência da PLATAFORMA / OPERADORA ou da CLÍNICA PARCEIRA quanto às suas condutas médicas, diagnósticos ou prescrições.",
             "Compete ao médico cumprir os horários agendados confirmados na grade, registrar adequadamente as informações clínicas pertinentes ao atendimento e comunicar com antecedência eventuais impossibilidades de agenda."
           ]
         },
         {
           "heading": "Cláusula 5ª — Responsabilidades da Clínica Parceira (1Cor / UMCOR)",
           "paragraphs": [
             "Disponibilizar espaço físico/consultório adequado, limpo e em condições sanitárias regulares para os atendimentos presenciais, bem como suporte de recepção local nos dias e horários combinados.",
             "Manter atualizadas no painel/página da unidade as informações de endereço, horários, serviços, especialidades e regras de atendimento presencial.",
             "Respeitar o sigilo profissional, a LGPD (Lei nº 13.709/2018) e as diretrizes éticas aplicáveis à atividade médica e de saúde."
           ]
         },
         {
           "heading": "Cláusula 6ª — Responsabilidades da Planta y Raíz (Operadora)",
           "paragraphs": [
             "Manter disponível a página da unidade, o fluxo de agendamento, o painel da clínica (/clinica/painel), a infraestrutura de IA/automação (incluindo o assistente/Enfª Clara) e os registros de acompanhamento/financeiro conforme o plano ativo.",
             "Gestão de Redes Sociais (2 postagens por semana por canal): Realizar a gestão de conteúdo da unidade com 2 (duas) postagens por semana em cada rede contemplada — Facebook, Instagram e Google (Perfil da Empresa / atualizações) — contendo peça visual (imagem) e texto (copy) elaborados dentro do nicho e especialidades da clínica, observando as boas práticas de comunicação em saúde.",
             "Tratar os dados pessoais e operacionais em conformidade com a LGPD, sem exposição indevida de informações sensíveis."
           ]
         },
         {
           "heading": "Cláusula 7ª — Consulta no Painel, Vigência, Rescisão e Foro",
           "paragraphs": [
             "Este documento permanecerá acessível para consulta na página/painel da clínica sempre que necessário para conferência das regras operacionais e financeiras aqui previstas.",
             "A vigência segue o prazo ajustado entre as partes, podendo ser encerrada mediante aviso prévio por escrito de 30 (trinta) dias, quitando-se os valores pendentes relativos ao período de efetiva execução.",
             "Fica eleito o foro da comarca de Barueri / SP para dirimir questões decorrentes deste instrumento."
           ]
         }
       ]
     }$contract$::jsonb,
     true
   )
 WHERE slug = '1cor-umcor-barueri-alphaville';
