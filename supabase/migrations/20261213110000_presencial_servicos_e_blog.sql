-- 11/12/2026 (pedido do Dr. Edilson): serviços que faltavam na ficha da 1Cor e blog assinado pela equipe.
-- Só acrescenta; nada é apagado e nenhum preço muda.

update public.partner_clinics c set services =
  (select jsonb_agg(case when s->>'id' = 'vacinas' then s || jsonb_build_object('hint', 'Também em empresas e condomínios') else s end order by o)
     from jsonb_array_elements(c.services) with ordinality e(s, o))
  || coalesce((select jsonb_agg(n) from jsonb_array_elements(
       $j$[{"id":"clinica-medica","name":"Clínica médica"},{"id":"enfermagem","name":"Enfermagem"},{"id":"estetica","name":"Estética"}]$j$::jsonb) n
     where not exists (select 1 from jsonb_array_elements(c.services) x where x->>'id' = n->>'id')), '[]'::jsonb)
 where c.slug = '1cor-umcor-barueri-alphaville';

-- Pendência interna, sem acesso pelo site.
insert into public.partner_clinic_contact_history (clinic_id, contact)
select c.id, jsonb_build_object('nota_interna', 'Conferir no contrato a autorização por escrito para usar as marcas 1Cor, UMCOR e Clínica Um Cor.')
  from public.partner_clinics c
 where c.slug = '1cor-umcor-barueri-alphaville'
   and not exists (select 1 from public.partner_clinic_contact_history h where h.clinic_id = c.id and h.contact ? 'nota_interna');

update public.blog_posts set author = 'Equipe Planta y Raíz';

-- Textos revisados em rascunho: o banco só publica artigo com revisor, CRM, data e fontes.
insert into public.blog_posts (title, slug, excerpt, content, author, category, image_url, tags, is_published)
select v.title, b.slug || '-revisado', v.excerpt, v.content, 'Equipe Planta y Raíz', b.category, b.image_url, b.tags, false
  from public.blog_posts b join (values
  ('cannabis-medicinal-brasil-guia-completo-2026', 'Cannabis medicinal no Brasil: como funciona',
   $t$Entenda as regras da ANVISA, o papel da avaliação médica e o que a ciência sabe até agora.$t$,
   $t$No Brasil, produtos de cannabis para uso medicinal seguem regras da ANVISA. A RDC 660/2022 trata da importação por pessoa física, para uso próprio, com prescrição de profissional habilitado. A RDC 327/2019 trata dos produtos vendidos em farmácia.

A evidência científica varia conforme a doença. Ela é mais forte para o canabidiol em algumas epilepsias raras e de difícil controle. Em dor crônica, ansiedade e insônia, os estudos ainda são limitados ou têm resultados diferentes entre si. Nem todo paciente tem indicação, e pode haver efeitos indesejados e interação com outros remédios.

A decisão é sempre do médico, depois de avaliar cada pessoa. A consulta não garante receita. Na Planta y Raiz, o paciente pode marcar uma consulta on-line com um médico cadastrado. Não comece, mude nem pare um tratamento por conta própria.$t$),
  ('ia-revolucionando-telemedicina-cannabis', 'Inteligência artificial na telemedicina: o que ela faz e o que não faz',
   $t$A tecnologia ajuda a organizar o atendimento. Diagnóstico, receita e dose são decisões do médico.$t$,
   $t$Na Planta y Raiz, a Enfª Brisa é uma assistente virtual. Ela acolhe o paciente, responde dúvidas gerais e organiza as informações antes da consulta, para o médico começar com o histórico em mãos.

A assistente não faz diagnóstico, não receita e não define nem ajusta doses. Essas decisões são do médico, que avalia cada pessoa e responde pelo atendimento. Sistemas de inteligência artificial podem errar, por isso o que eles escrevem precisa ser conferido.

Dados de saúde são protegidos pela LGPD. Em emergência, ligue 192 ou procure um pronto-socorro.$t$),
  ('cbd-ansiedade-estudos-recentes', 'CBD e ansiedade: o que os estudos mostram até agora',
   $t$Há pesquisas em andamento, mas ainda faltam estudos maiores. Veja o que conversar com o médico.$t$,
   $t$O canabidiol (CBD) é estudado em pessoas com ansiedade e problemas de sono. Parte dos estudos encontrou melhora, outra parte não. Muitos são pequenos, curtos ou usam doses diferentes, o que dificulta uma conclusão.

O CBD não é a primeira escolha para ansiedade. Psicoterapia e remédios já aprovados têm evidência mais sólida. O CBD pode causar sonolência, diarreia e alterações no fígado, e pode interagir com outros remédios.

Só o médico pode dizer se faz sentido no seu caso. Não pare o tratamento atual por conta própria. Se houver pensamentos de se machucar, ligue 188 (CVV), a qualquer hora, ou 192.$t$)
  ) v(slug, title, excerpt, content) on v.slug = b.slug
on conflict (slug) do nothing;
