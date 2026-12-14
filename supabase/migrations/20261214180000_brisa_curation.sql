-- Curadoria da Enfª Brisa (14/12/2026): perguntas sem boa resposta vão para uma caixa;
-- a direção escreve a resposta padrão em 1 clique e a Brisa passa a usá-la na hora (chat-brisa).
-- A pergunta é guardada sem telefone, e-mail ou CPF; caixa apagada sozinha após 180 dias.

CREATE TABLE IF NOT EXISTS public.brisa_curated_answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question text NOT NULL CHECK (char_length(question) BETWEEN 3 AND 500),
  answer text NOT NULL CHECK (char_length(answer) BETWEEN 3 AND 1500),
  active boolean NOT NULL DEFAULT true,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.brisa_question_inbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question_key text NOT NULL UNIQUE,
  question text NOT NULL,
  channel text NOT NULL DEFAULT 'whatsapp',
  reason text NOT NULL DEFAULT 'sem_resposta',
  occurrences int NOT NULL DEFAULT 1,
  status text NOT NULL DEFAULT 'aberta' CHECK (status IN ('aberta', 'respondida', 'ignorada')),
  curated_answer_id uuid REFERENCES public.brisa_curated_answers(id) ON DELETE SET NULL,
  first_seen timestamptz NOT NULL DEFAULT now(),
  last_seen timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_brisa_question_inbox_status ON public.brisa_question_inbox (status, last_seen DESC);

ALTER TABLE public.brisa_curated_answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.brisa_question_inbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.brisa_curated_answers FROM anon;
REVOKE ALL ON public.brisa_question_inbox FROM anon;
DROP POLICY IF EXISTS "Admins gerenciam respostas da Brisa" ON public.brisa_curated_answers;
CREATE POLICY "Admins gerenciam respostas da Brisa" ON public.brisa_curated_answers FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));
DROP POLICY IF EXISTS "Admins gerenciam caixa de perguntas da Brisa" ON public.brisa_question_inbox;
CREATE POLICY "Admins gerenciam caixa de perguntas da Brisa" ON public.brisa_question_inbox FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::public.app_role));

-- Tira telefone, e-mail, CPF e links antes de guardar.
CREATE OR REPLACE FUNCTION public._brisa_scrub(_t text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT left(trim(regexp_replace(regexp_replace(regexp_replace(regexp_replace(coalesce(_t, ''),
    '[[:alnum:]._%+-]+@[[:alnum:].-]+\.[[:alpha:]]{2,}', '[e-mail]', 'g'),
    'https?://\S+', '[link]', 'g'),
    '\d{3}\.?\d{3}\.?\d{3}-?\d{2}', '[cpf]', 'g'),
    '\+?\(?\d[\d ()-]{7,}\d', '[telefone]', 'g')), 500);
$$;

-- Só o servidor (chat-brisa) registra; perguntas iguais somam ocorrências.
CREATE OR REPLACE FUNCTION public.brisa_inbox_record(_question text, _channel text, _reason text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_q text := public._brisa_scrub(_question);
  v_key text;
BEGIN
  IF char_length(v_q) < 6 THEN RETURN; END IF;
  v_key := md5(lower(regexp_replace(v_q, '[^[:alnum:] ]', '', 'g')));
  DELETE FROM public.brisa_question_inbox WHERE last_seen < now() - interval '180 days';
  INSERT INTO public.brisa_question_inbox (question_key, question, channel, reason)
  VALUES (v_key, v_q, left(coalesce(_channel, 'whatsapp'), 20), left(coalesce(_reason, 'sem_resposta'), 40))
  ON CONFLICT (question_key) DO UPDATE SET occurrences = brisa_question_inbox.occurrences + 1, last_seen = now(),
    status = CASE WHEN brisa_question_inbox.status = 'ignorada' THEN 'ignorada' ELSE brisa_question_inbox.status END;
END;
$$;
REVOKE ALL ON FUNCTION public.brisa_inbox_record(text, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.brisa_inbox_record(text, text, text) TO service_role;

-- 1 clique no painel: grava a resposta padrão e marca a pergunta como respondida.
CREATE OR REPLACE FUNCTION public.brisa_answer_question(_inbox_id uuid, _question text, _answer text)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE v_id uuid;
BEGIN
  IF NOT public.has_role(auth.uid(), 'admin'::public.app_role) THEN RAISE EXCEPTION 'forbidden'; END IF;
  INSERT INTO public.brisa_curated_answers (question, answer, created_by)
  VALUES (left(trim(_question), 500), left(trim(_answer), 1500), auth.uid()) RETURNING id INTO v_id;
  IF _inbox_id IS NOT NULL THEN
    UPDATE public.brisa_question_inbox SET status = 'respondida', curated_answer_id = v_id WHERE id = _inbox_id;
  END IF;
  RETURN v_id;
END;
$$;
REVOKE ALL ON FUNCTION public.brisa_answer_question(uuid, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.brisa_answer_question(uuid, text, text) TO authenticated;
