-- Contrato da clínica V4: prestação de serviços entre empresas (B2B), 90 dias, renovação só por acordo, sem vínculo. V1 a V3 ficam guardadas. Não apaga dados.
insert into public.b2b_contracts (version, kind, title, body)
select 'B2B-PRESENCIAL-CLINICA-V4', kind,
  'CONTRATO DE PRESTAÇÃO DE SERVIÇOS ENTRE EMPRESAS (B2B): TECNOLOGIA, MARKETING DIGITAL E ATENDIMENTO PRESENCIAL',
  replace(replace(replace(replace(replace(replace(replace(body,
    'CONTRATANTE: 30.740.319 EDILSON', 'CONTRATADA (prestadora dos serviços): 30.740.319 EDILSON'),
    'CONTRATADA: {{PARTE}}', 'CONTRATANTE: {{PARTE}}'),
    'A PLATAFORMA fornece tecnologia, agendamento, cobrança e coordenação, e não exerce medicina.',
    'A PLATAFORMA fornece tecnologia, agendamento, cobrança e coordenação, e não exerce medicina.
1.2. Este é um contrato de prestação de serviços entre empresas (B2B). A PLATAFORMA presta à CLÍNICA serviços de tecnologia para gestão e automação com inteligência artificial e, quando contratados na forma da cláusula 6, de marketing digital.'),
    '6.1. A gestão digital (Instagram',
    '6.1. O marketing digital com automação por inteligência artificial (gestão de Instagram'),
    'A assinatura deste contrato não gera essa cobrança.',
    'A assinatura deste contrato não gera essa cobrança.
6.2. As publicações dependem da aprovação da CLÍNICA e seguem as regras de publicidade médica. A automação não faz diagnóstico nem prescrição.'),
    '11.1. Não há sociedade, franquia, vínculo de emprego ou exclusividade entre as partes.',
    '11.1. As partes são empresas independentes. Não há sociedade, franquia ou exclusividade entre elas.
11.2. Não há vínculo empregatício, subordinação, salário ou controle de jornada entre uma parte e a outra, nem com os sócios, empregados e prestadores da outra. Cada parte responde pela própria equipe, com seus encargos trabalhistas, previdenciários e tributários.'),
    '12.1. O prazo é de 12 meses a partir da aprovação, renovado por períodos iguais.',
    '12.1. O prazo é de 90 dias (3 meses) a partir da aprovação. Não há renovação automática: o contrato só é renovado, por novos períodos de 90 dias, com acordo das duas partes por escrito, inclusive por e-mail ou WhatsApp. Sem acordo, termina no fim do prazo, sem multa, respeitados os pacientes já agendados e os repasses devidos.')
  from public.b2b_contracts where version = 'B2B-PRESENCIAL-CLINICA-V3'
on conflict (version) do nothing;
do $$ begin
  if not exists (select 1 from public.b2b_contracts where version = 'B2B-PRESENCIAL-CLINICA-V4'
    and body like 'CONTRATADA (prestadora%' and body like '%CONTRATANTE: {{PARTE}}%' and body like '%1.2. Este é%' and body like '%gestão de Instagram%'
    and body like '%6.2. As%' and body like '%11.2. Não há vínculo%' and body like '%12.1. O prazo é de 90 dias%' and body not like '%12 meses%') then
    raise exception 'contract_v4_incomplete';
  end if;
end $$;
update public.b2b_contracts set active = (version = 'B2B-PRESENCIAL-CLINICA-V4') where version like 'B2B-PRESENCIAL-CLINICA-%';
