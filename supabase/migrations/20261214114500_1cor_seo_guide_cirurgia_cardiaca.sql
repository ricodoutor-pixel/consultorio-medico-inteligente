-- Adiciona o guia "Vida depois da cirurgia cardíaca" em partner_clinics.page.guide
-- para a Clínica 1Cor (UMCOR) — Barueri / Alphaville (reforço de conteúdo e SEO local).

UPDATE public.partner_clinics
   SET page = jsonb_set(
     coalesce(page, '{}'::jsonb),
     '{guide}',
     $guide${
       "heading": "Vida depois da cirurgia cardíaca: reabilitação na Clínica 1Cor (UMCOR)",
       "intro": "Guia educativo para pacientes e familiares que passaram por cirurgia do coração (ponte de safena, troca de válvula ou procedimentos cardíacos) e buscam recuperação segura em Barueri e Alphaville.",
       "items": [
         {
           "title": "As primeiras semanas pós-cirurgia",
           "text": "O corpo utiliza muita energia na cicatrização e o cansaço é esperado. Caminhadas curtas, sono regular e alimentação leve ajudam na recuperação. Quem passou por esternotomia deve evitar carregar peso e forçar os braços pelo prazo orientado pelo cirurgião."
         },
         {
           "title": "Reabilitação cardíaca supervisionada",
           "text": "Após liberação do cardiologista, o retorno aos exercícios é feito de forma gradual na 1Cor (UMCOR), com pressão arterial, batimentos e sintomas monitorados. O teste ergométrico ou a ergoespirometria definem a zona segura de esforço."
         },
         {
           "title": "Trabalho, direção, viagens e rotina",
           "text": "Cada atividade tem seu momento certo, conforme o tipo de cirurgia e a evolução clínica. A volta ao trabalho, à direção e à vida ativa acontece de maneira progressiva e alinhada com o cardiologista."
         },
         {
           "title": "Cuidados diários e saúde emocional",
           "text": "Controlar pressão, colesterol e diabetes, não fumar e manter os medicamentos exatamente como receitados protegem o resultado da cirurgia. Medo, ansiedade ou tristeza no pós-operatório são frequentes e merecem acolhimento médico e psicológico."
         }
       ],
       "alert": "Sinais de alerta: dor no peito, falta de ar intensa, desmaio, febre ou secreção na cicatriz exigem atendimento imediato — ligue 192 (SAMU) ou procure o pronto-socorro.",
       "note": "Conteúdo educativo da Clínica 1Cor (UMCOR) + Planta y Raíz. Não substitui a consulta nem as orientações do seu cirurgião cardiovascular."
     }$guide$::jsonb,
     true
   )
 WHERE slug = '1cor-umcor-barueri-alphaville';
