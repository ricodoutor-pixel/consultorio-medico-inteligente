-- Adiciona o link do Instagram oficial da 1Cor no jsonb page.instagram_url (14/12/2026)
UPDATE public.partner_clinics
   SET page = jsonb_set(coalesce(page, '{}'::jsonb), '{instagram_url}', '"https://www.instagram.com/umcor_/"'::jsonb, true)
 WHERE slug = '1cor-umcor-barueri-alphaville';
