-- Página da 1Cor: pergunta frequente de quem pesquisa "depois da cirurgia cardíaca, para onde eu vou?".
-- Aparece na página, no FAQPage da busca e é lida pela Enfª Brisa. Sem promessa de resultado.
update public.partner_clinics
set page = jsonb_set(page, '{faq}', coalesce(page->'faq', '[]'::jsonb) || jsonb_build_array(jsonb_build_object(
  'q', 'Depois da cirurgia cardíaca, para onde eu vou?',
  'a', 'Logo depois da cirurgia, o paciente fica alguns dias na UTI, depois vai para o quarto e, com a alta, volta para casa. Em casa, a recuperação continua com o cardiologista e, quando ele liberar, com a reabilitação cardíaca: exercícios acompanhados que ajudam a recuperar a força e a confiança com segurança. Em Barueri, a 1Cor tem programa de reabilitação cardíaca com cardiologista, educador físico, fisioterapeuta, psicólogo e nutricionista, além de ecocardiograma, Holter e teste de esforço para o acompanhamento. Siga sempre as orientações da equipe que fez a cirurgia; dor no peito, falta de ar forte ou desmaio pedem o 192.'
)))
where slug = '1cor-umcor-barueri-alphaville'
  and not exists (select 1 from jsonb_array_elements(coalesce(page->'faq', '[]'::jsonb)) f where f->>'q' = 'Depois da cirurgia cardíaca, para onde eu vou?');
