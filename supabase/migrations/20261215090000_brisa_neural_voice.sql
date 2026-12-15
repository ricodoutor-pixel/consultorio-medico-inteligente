-- Voz neural das agentes (Enfª Brisa e Enfª Clara) pelo Google Cloud Text-to-Speech (Chirp 3 HD).
-- Só acréscimos: duas chaves do admin na configuração de áudio existente e uma pasta privada
-- para o áudio das frases fixas da plataforma (saudação), sem dado de paciente.

alter table public.brisa_audio_config
  add column if not exists neural_whatsapp_enabled boolean not null default false,
  add column if not exists web_listen_enabled boolean not null default true;

comment on column public.brisa_audio_config.neural_whatsapp_enabled is
  'Nota de voz neural (Google Chirp 3 HD) nas boas-vindas e respostas curtas sem termo clínico no WhatsApp. Padrão desligado.';
comment on column public.brisa_audio_config.web_listen_enabled is
  'Botão "Ouvir resposta" nos chats do site.';

-- Pasta privada: só o servidor (service role) lê e grava; guarda apenas frases institucionais.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('brisa-voice-cache', 'brisa-voice-cache', false, 1048576, array['audio/mpeg'])
on conflict (id) do nothing;
