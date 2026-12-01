-- Registra quando o paciente pulou a avaliação da Orientação Técnica,
-- para o relatório não pedir as carinhas de novo. Somente aditiva.
alter table public.ot_web_sessions
  add column if not exists rating_skipped_at timestamptz;
