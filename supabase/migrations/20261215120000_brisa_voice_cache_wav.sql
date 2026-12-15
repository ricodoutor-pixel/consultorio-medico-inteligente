-- Voz humana do Gemini (WAV) também pode guardar as frases fixas (saudação, apresentação, aviso de emergência).
-- Só acrescenta o tipo audio/wav na pasta privada já existente; nada é apagado.
update storage.buckets
set allowed_mime_types = array['audio/mpeg', 'audio/wav'],
    file_size_limit = 2097152
where id = 'brisa-voice-cache';
