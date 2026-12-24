-- Espelhamento da tela do Android (24/12/2026): pareamento por QR Code, sinalização WebRTC e revogação.
--
-- Por que funções SQL e não uma Edge Function: o projeto está no limite de 100 funções.
-- O computador fala como usuário autenticado (médico ou administrador). O celular não tem conta: recebe uma
-- chave própria, de uso exclusivo desta sessão, no momento em que consome o QR Code.
-- O vídeo vai direto do celular para o navegador (ou por TURN, cifrado) e nunca passa por este banco.
-- Migração somente aditiva: não altera tabelas, políticas ou dados existentes.

CREATE TABLE IF NOT EXISTS public.phone_mirror_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  -- Sessão de login que abriu o espelhamento: sair da conta apaga a linha em auth.sessions e encerra tudo.
  auth_session_id uuid NOT NULL,
  -- Só resumos (SHA-256): nem o código do QR nem a chave do celular ficam gravados.
  pair_hash bytea,
  device_hash bytea,
  verify_code text NOT NULL,
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'paired', 'ended')),
  end_reason text,
  created_at timestamptz NOT NULL DEFAULT now(),
  pair_expires_at timestamptz NOT NULL,
  expires_at timestamptz NOT NULL,
  paired_at timestamptz,
  ended_at timestamptz,
  host_seen_at timestamptz NOT NULL DEFAULT now(),
  device_seen_at timestamptz,
  -- Consentimento dado no celular para enviar imagens ao Claude. Transmitir a tela não o concede.
  assist_consent_at timestamptz,
  assist_count int NOT NULL DEFAULT 0
);
-- Uma sessão aberta por conta; um código de QR nunca se repete.
CREATE UNIQUE INDEX IF NOT EXISTS phone_mirror_one_open ON public.phone_mirror_sessions (owner_id) WHERE status <> 'ended';
CREATE UNIQUE INDEX IF NOT EXISTS phone_mirror_pair_hash ON public.phone_mirror_sessions (pair_hash) WHERE pair_hash IS NOT NULL;
CREATE INDEX IF NOT EXISTS phone_mirror_created ON public.phone_mirror_sessions (created_at);

CREATE TABLE IF NOT EXISTS public.phone_mirror_signals (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  session_id uuid NOT NULL REFERENCES public.phone_mirror_sessions(id) ON DELETE CASCADE,
  sender text NOT NULL CHECK (sender IN ('host', 'device')),
  kind text NOT NULL CHECK (kind IN ('offer', 'answer', 'ice')),
  payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS phone_mirror_signals_session ON public.phone_mirror_signals (session_id, id);

ALTER TABLE public.phone_mirror_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.phone_mirror_signals ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "phone_mirror_sessions_no_direct_client" ON public.phone_mirror_sessions;
CREATE POLICY "phone_mirror_sessions_no_direct_client" ON public.phone_mirror_sessions FOR ALL USING (false) WITH CHECK (false);
DROP POLICY IF EXISTS "phone_mirror_signals_no_direct_client" ON public.phone_mirror_signals;
CREATE POLICY "phone_mirror_signals_no_direct_client" ON public.phone_mirror_signals FOR ALL USING (false) WITH CHECK (false);
REVOKE ALL ON public.phone_mirror_sessions, public.phone_mirror_signals FROM PUBLIC, anon, authenticated;

-- ───────────────────────────── Funções internas ─────────────────────────────

-- Encerra e apaga a sinalização (o SDP contém endereços de rede dos dois aparelhos).
CREATE OR REPLACE FUNCTION public._phone_mirror_end(p_id uuid, p_reason text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.phone_mirror_sessions
     SET status = 'ended', end_reason = p_reason, ended_at = now(), pair_hash = NULL, assist_consent_at = NULL
   WHERE id = p_id AND status <> 'ended';
  DELETE FROM public.phone_mirror_signals WHERE session_id = p_id;
END;
$$;

-- Motivo pelo qual uma sessão aberta já não vale, ou NULL se continua válida.
CREATE OR REPLACE FUNCTION public._phone_mirror_stale_reason(s public.phone_mirror_sessions)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT CASE
    WHEN s.expires_at <= now() THEN 'time_limit'
    WHEN NOT EXISTS (SELECT 1 FROM auth.sessions a WHERE a.id = s.auth_session_id AND a.user_id = s.owner_id) THEN 'signed_out'
    WHEN s.status = 'waiting' AND s.pair_expires_at <= now() THEN 'qr_expired'
    WHEN s.host_seen_at < now() - interval '30 seconds' THEN 'computer_lost'
    WHEN s.status = 'paired' AND s.device_seen_at < now() - interval '30 seconds' THEN 'phone_lost'
  END;
$$;

-- STUN sempre; TURN só quando os segredos existem no cofre. A credencial TURN é temporária (RFC do coturn:
-- usuário = validade, senha = HMAC-SHA1) e vence junto com a sessão. O segredo nunca sai do servidor.
CREATE OR REPLACE FUNCTION public._phone_mirror_ice(s public.phone_mirror_sessions, p_side text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_ice jsonb := jsonb_build_array(jsonb_build_object('urls', jsonb_build_array('stun:stun.l.google.com:19302')));
  v_secret text;
  v_urls text;
  v_user text;
BEGIN
  SELECT decrypted_secret INTO v_secret FROM vault.decrypted_secrets WHERE name = 'MIRROR_TURN_SECRET' LIMIT 1;
  SELECT decrypted_secret INTO v_urls FROM vault.decrypted_secrets WHERE name = 'MIRROR_TURN_URLS' LIMIT 1;
  IF coalesce(v_secret, '') = '' OR coalesce(v_urls, '') = '' THEN
    RETURN v_ice;
  END IF;
  v_user := floor(extract(epoch FROM s.expires_at))::bigint::text || ':' || p_side || '-' || s.id::text;
  RETURN v_ice || jsonb_build_array(jsonb_build_object(
    'urls', to_jsonb(regexp_split_to_array(btrim(v_urls), '\s*,\s*')),
    'username', v_user,
    'credential', encode(extensions.hmac(v_user, v_secret, 'sha1'), 'base64')
  ));
END;
$$;

-- A assistência do Claude só existe quando o proprietário, depois de definir conta e custo, grava no cofre o
-- endereço da ponte (supabase/functions/mirror-assist). Sem ele, NULL: recurso desligado.
CREATE OR REPLACE FUNCTION public._phone_mirror_assist_url()
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT decrypted_secret FROM vault.decrypted_secrets
   WHERE name = 'MIRROR_ASSIST_URL' AND decrypted_secret LIKE 'https://%' LIMIT 1;
$$;

-- Valida e grava uma mensagem de sinalização. Só guarda os campos conhecidos.
CREATE OR REPLACE FUNCTION public._phone_mirror_store_signal(p_id uuid, p_sender text, p_kind text, p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_clean jsonb;
  v_id bigint;
BEGIN
  IF p_kind IS NULL OR p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object'
     OR octet_length(p_payload::text) > 65536
     OR NOT ((p_sender = 'device' AND p_kind IN ('offer', 'ice')) OR (p_sender = 'host' AND p_kind IN ('answer', 'ice'))) THEN
    RETURN jsonb_build_object('error', 'invalid_signal');
  END IF;

  IF p_kind = 'ice' THEN
    IF jsonb_typeof(p_payload -> 'candidates') IS DISTINCT FROM 'array'
       OR jsonb_array_length(p_payload -> 'candidates') NOT BETWEEN 1 AND 20 THEN
      RETURN jsonb_build_object('error', 'invalid_signal');
    END IF;
    IF EXISTS (
      SELECT 1 FROM jsonb_array_elements(p_payload -> 'candidates') c
       WHERE jsonb_typeof(c) <> 'object'
          OR jsonb_typeof(c -> 'candidate') IS DISTINCT FROM 'string'
          OR length(c ->> 'candidate') > 1000
          OR coalesce(length(c ->> 'sdpMid'), 0) > 64
          OR coalesce(c ->> 'sdpMLineIndex', '0') !~ '^[0-9]{1,2}$'
    ) THEN
      RETURN jsonb_build_object('error', 'invalid_signal');
    END IF;
    SELECT jsonb_build_object('candidates', jsonb_agg(jsonb_build_object(
             'candidate', c ->> 'candidate',
             'sdpMid', c ->> 'sdpMid',
             'sdpMLineIndex', coalesce(c ->> 'sdpMLineIndex', '0')::int)))
      INTO v_clean FROM jsonb_array_elements(p_payload -> 'candidates') c;
  ELSE
    IF jsonb_typeof(p_payload -> 'sdp') IS DISTINCT FROM 'string'
       OR left(p_payload ->> 'sdp', 3) <> 'v=0'
       OR (p_kind = 'answer' AND coalesce(p_payload ->> 'offer', '') !~ '^[0-9]{1,18}$') THEN
      RETURN jsonb_build_object('error', 'invalid_signal');
    END IF;
    v_clean := jsonb_build_object('sdp', p_payload ->> 'sdp');
    IF p_kind = 'answer' THEN
      v_clean := v_clean || jsonb_build_object('offer', (p_payload ->> 'offer')::bigint);
    END IF;
  END IF;

  IF (SELECT count(*) FROM public.phone_mirror_signals WHERE session_id = p_id AND sender = p_sender) >= 200 THEN
    RETURN jsonb_build_object('error', 'too_many_signals');
  END IF;
  INSERT INTO public.phone_mirror_signals (session_id, sender, kind, payload)
  VALUES (p_id, p_sender, p_kind, v_clean) RETURNING id INTO v_id;
  RETURN jsonb_build_object('id', v_id);
END;
$$;

-- Resposta comum às consultas periódicas dos dois lados.
CREATE OR REPLACE FUNCTION public._phone_mirror_view(s public.phone_mirror_sessions, p_side text, p_after bigint)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_signals jsonb;
  v_assist_url text := public._phone_mirror_assist_url();
BEGIN
  SELECT coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'kind', x.kind, 'payload', x.payload) ORDER BY x.id), '[]'::jsonb)
    INTO v_signals
    FROM (SELECT id, kind, payload FROM public.phone_mirror_signals
           WHERE session_id = s.id AND sender <> p_side AND id > coalesce(p_after, 0)
           ORDER BY id LIMIT 50) x;
  RETURN jsonb_build_object(
    'status', s.status,
    'signals', v_signals,
    'assist', s.assist_consent_at IS NOT NULL AND v_assist_url IS NOT NULL,
    'assist_available', v_assist_url IS NOT NULL,
    'expires_in', greatest(0, floor(extract(epoch FROM s.expires_at - now())))::int
  ) || CASE WHEN p_side = 'host' AND s.status = 'paired' AND v_signals @> '[{"kind":"offer"}]'
            THEN jsonb_build_object('ice', public._phone_mirror_ice(s, 'host')) ELSE '{}'::jsonb END
    -- O computador só conhece a ponte enquanto o consentimento vale.
    || CASE WHEN p_side = 'host' AND s.assist_consent_at IS NOT NULL AND v_assist_url IS NOT NULL
            THEN jsonb_build_object('assist_url', v_assist_url) ELSE '{}'::jsonb END;
END;
$$;

-- Sessão do computador: exige a mesma conta E o mesmo login que a criou. Trava a linha.
CREATE OR REPLACE FUNCTION public._phone_mirror_as_host(p_session uuid)
RETURNS public.phone_mirror_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  s public.phone_mirror_sessions;
  v_reason text;
BEGIN
  SELECT * INTO s FROM public.phone_mirror_sessions
   WHERE id = p_session AND owner_id = auth.uid() AND auth_session_id::text = (auth.jwt() ->> 'session_id')
   FOR UPDATE;
  IF s.id IS NOT NULL AND s.status <> 'ended' THEN
    v_reason := public._phone_mirror_stale_reason(s);
    IF v_reason IS NOT NULL THEN
      PERFORM public._phone_mirror_end(s.id, v_reason);
      SELECT * INTO s FROM public.phone_mirror_sessions WHERE id = p_session;
    END IF;
  END IF;
  RETURN s;
END;
$$;

-- Sessão do celular: exige a chave entregue a ele quando consumiu o QR. Trava a linha.
CREATE OR REPLACE FUNCTION public._phone_mirror_as_device(p_session uuid, p_secret text)
RETURNS public.phone_mirror_sessions
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  s public.phone_mirror_sessions;
  v_reason text;
BEGIN
  IF p_secret IS NULL OR p_secret !~ '^[a-f0-9]{64}$' THEN
    RETURN s;
  END IF;
  SELECT * INTO s FROM public.phone_mirror_sessions
   WHERE id = p_session AND device_hash = sha256(convert_to(p_secret, 'UTF8'))
   FOR UPDATE;
  IF s.id IS NOT NULL AND s.status <> 'ended' THEN
    v_reason := public._phone_mirror_stale_reason(s);
    IF v_reason IS NOT NULL THEN
      PERFORM public._phone_mirror_end(s.id, v_reason);
      SELECT * INTO s FROM public.phone_mirror_sessions WHERE id = p_session;
    END IF;
  END IF;
  RETURN s;
END;
$$;

-- ───────────────────────────── Computador (autenticado) ─────────────────────────────

CREATE OR REPLACE FUNCTION public.phone_mirror_create()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_login text := auth.jwt() ->> 'session_id';
  v_code text;
  v_bytes bytea;
  s public.phone_mirror_sessions;
BEGIN
  IF v_user IS NULL OR v_login IS NULL OR v_login !~ '^[0-9a-f-]{36}$'
     OR NOT EXISTS (SELECT 1 FROM auth.sessions a WHERE a.id = v_login::uuid AND a.user_id = v_user) THEN
    RETURN jsonb_build_object('error', 'sign_in_required');
  END IF;
  IF NOT (public.has_role(v_user, 'admin'::public.app_role)
          OR EXISTS (SELECT 1 FROM public.doctors d WHERE d.user_id = v_user AND d.suspended_at IS NULL)) THEN
    RETURN jsonb_build_object('error', 'not_allowed');
  END IF;

  -- Duas abas pedindo QR ao mesmo tempo: uma espera a outra.
  PERFORM pg_advisory_xact_lock(hashtextextended('phone_mirror:' || v_user::text, 0));
  DELETE FROM public.phone_mirror_sessions WHERE created_at < now() - interval '1 day';
  IF (SELECT count(*) FROM public.phone_mirror_sessions WHERE owner_id = v_user AND created_at > now() - interval '1 hour') >= 40 THEN
    RETURN jsonb_build_object('error', 'too_many_sessions');
  END IF;
  PERFORM public._phone_mirror_end(o.id, 'replaced')
     FROM public.phone_mirror_sessions o WHERE o.owner_id = v_user AND o.status <> 'ended';

  v_code := encode(extensions.gen_random_bytes(16), 'hex');
  v_bytes := extensions.gen_random_bytes(3);
  INSERT INTO public.phone_mirror_sessions (owner_id, auth_session_id, pair_hash, verify_code, pair_expires_at, expires_at)
  VALUES (v_user, v_login::uuid, sha256(convert_to(v_code, 'UTF8')),
          lpad(((get_byte(v_bytes, 0) * 65536 + get_byte(v_bytes, 1) * 256 + get_byte(v_bytes, 2)) % 10000)::text, 4, '0'),
          now() + interval '5 minutes', now() + interval '60 minutes')
  RETURNING * INTO s;
  RETURN jsonb_build_object('session', s.id, 'code', v_code, 'verify_code', s.verify_code, 'pair_expires_in', 300);
END;
$$;

CREATE OR REPLACE FUNCTION public.phone_mirror_host_poll(p_session uuid, p_after bigint DEFAULT 0)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  s public.phone_mirror_sessions := public._phone_mirror_as_host(p_session);
BEGIN
  IF s.id IS NULL THEN RETURN jsonb_build_object('error', 'not_found'); END IF;
  IF s.status = 'ended' THEN RETURN jsonb_build_object('status', 'ended', 'reason', s.end_reason); END IF;
  UPDATE public.phone_mirror_sessions SET host_seen_at = now() WHERE id = s.id;
  RETURN public._phone_mirror_view(s, 'host', p_after);
END;
$$;

CREATE OR REPLACE FUNCTION public.phone_mirror_host_send(p_session uuid, p_kind text, p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  s public.phone_mirror_sessions := public._phone_mirror_as_host(p_session);
BEGIN
  IF s.id IS NULL THEN RETURN jsonb_build_object('error', 'not_found'); END IF;
  IF s.status <> 'paired' THEN RETURN jsonb_build_object('status', s.status, 'reason', s.end_reason, 'error', 'not_paired'); END IF;
  RETURN public._phone_mirror_store_signal(s.id, 'host', p_kind, p_payload);
END;
$$;

CREATE OR REPLACE FUNCTION public.phone_mirror_host_end(p_session uuid, p_reason text DEFAULT 'computer_stopped')
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  s public.phone_mirror_sessions := public._phone_mirror_as_host(p_session);
BEGIN
  IF s.id IS NULL THEN RETURN jsonb_build_object('error', 'not_found'); END IF;
  PERFORM public._phone_mirror_end(s.id, CASE WHEN p_reason IN ('computer_stopped', 'signed_out', 'connection_lost', 'phone_stopped', 'capture_revoked', 'phone_error') THEN p_reason ELSE 'computer_stopped' END);
  RETURN jsonb_build_object('status', 'ended');
END;
$$;

-- Porta única para enviar UMA imagem ao Claude: a ponte chama isto a cada pedido, com o login do computador.
-- Exige recurso ligado, celular pareado e consentimento ainda válido no aparelho; conta o uso (30 por sessão, 100 por dia).
CREATE OR REPLACE FUNCTION public.phone_mirror_host_assist(p_session uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  s public.phone_mirror_sessions := public._phone_mirror_as_host(p_session);
BEGIN
  IF s.id IS NULL THEN RETURN jsonb_build_object('error', 'not_found'); END IF;
  IF s.status <> 'paired' THEN RETURN jsonb_build_object('error', 'not_paired'); END IF;
  IF public._phone_mirror_assist_url() IS NULL THEN RETURN jsonb_build_object('error', 'assist_unavailable'); END IF;
  IF s.assist_consent_at IS NULL THEN RETURN jsonb_build_object('error', 'assist_not_authorized'); END IF;
  IF s.assist_count >= 30
     OR (SELECT coalesce(sum(x.assist_count), 0) FROM public.phone_mirror_sessions x
          WHERE x.owner_id = s.owner_id AND x.created_at > now() - interval '1 day') >= 100 THEN
    RETURN jsonb_build_object('error', 'assist_limit');
  END IF;
  UPDATE public.phone_mirror_sessions SET assist_count = assist_count + 1 WHERE id = s.id;
  RETURN jsonb_build_object('ok', true, 'remaining', 29 - s.assist_count);
END;
$$;

-- ───────────────────────────── Celular (sem conta, com chave própria) ─────────────────────────────

-- Consumo atômico do QR: a mesma instrução confere, consome e vincula. Dois celulares ao mesmo tempo disputam a
-- mesma linha e só um recebe a chave; o código usado, vencido ou desconhecido dá sempre a mesma resposta.
CREATE OR REPLACE FUNCTION public.phone_mirror_claim(p_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_secret text := encode(extensions.gen_random_bytes(32), 'hex');
  v_email text;
  s public.phone_mirror_sessions;
BEGIN
  IF p_code IS NULL OR p_code !~ '^[a-f0-9]{32}$' THEN
    RETURN jsonb_build_object('error', 'qr_invalid');
  END IF;
  UPDATE public.phone_mirror_sessions m
     SET status = 'paired', pair_hash = NULL, paired_at = now(), device_seen_at = now(),
         device_hash = sha256(convert_to(v_secret, 'UTF8'))
   WHERE m.pair_hash = sha256(convert_to(p_code, 'UTF8'))
     AND m.status = 'waiting'
     AND public._phone_mirror_stale_reason(m) IS NULL
  RETURNING * INTO s;
  IF s.id IS NULL THEN
    RETURN jsonb_build_object('error', 'qr_invalid');
  END IF;
  SELECT u.email INTO v_email FROM auth.users u WHERE u.id = s.owner_id;
  RETURN jsonb_build_object(
    'session', s.id,
    'secret', v_secret,
    'verify_code', s.verify_code,
    -- Quem vai receber a tela, mascarado: permite recusar um QR mostrado por outra pessoa.
    'owner', left(coalesce(v_email, ''), 2) || '***@' || split_part(coalesce(v_email, ''), '@', 2),
    'expires_in', greatest(0, floor(extract(epoch FROM s.expires_at - now())))::int,
    'assist_available', public._phone_mirror_assist_url() IS NOT NULL,
    'ice', public._phone_mirror_ice(s, 'device')
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.phone_mirror_device_poll(p_session uuid, p_secret text, p_after bigint DEFAULT 0)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  s public.phone_mirror_sessions := public._phone_mirror_as_device(p_session, p_secret);
BEGIN
  IF s.id IS NULL THEN RETURN jsonb_build_object('error', 'not_found'); END IF;
  IF s.status = 'ended' THEN RETURN jsonb_build_object('status', 'ended', 'reason', s.end_reason); END IF;
  UPDATE public.phone_mirror_sessions SET device_seen_at = now() WHERE id = s.id;
  RETURN public._phone_mirror_view(s, 'device', p_after);
END;
$$;

CREATE OR REPLACE FUNCTION public.phone_mirror_device_send(p_session uuid, p_secret text, p_kind text, p_payload jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  s public.phone_mirror_sessions := public._phone_mirror_as_device(p_session, p_secret);
BEGIN
  IF s.id IS NULL THEN RETURN jsonb_build_object('error', 'not_found'); END IF;
  IF s.status <> 'paired' THEN RETURN jsonb_build_object('status', s.status, 'reason', s.end_reason, 'error', 'not_paired'); END IF;
  RETURN public._phone_mirror_store_signal(s.id, 'device', p_kind, p_payload);
END;
$$;

CREATE OR REPLACE FUNCTION public.phone_mirror_device_end(p_session uuid, p_secret text, p_reason text DEFAULT 'phone_stopped')
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  s public.phone_mirror_sessions := public._phone_mirror_as_device(p_session, p_secret);
BEGIN
  IF s.id IS NULL THEN RETURN jsonb_build_object('error', 'not_found'); END IF;
  PERFORM public._phone_mirror_end(s.id, CASE WHEN p_reason IN ('phone_stopped', 'capture_revoked', 'permission_denied', 'connection_lost', 'phone_error') THEN p_reason ELSE 'phone_stopped' END);
  RETURN jsonb_build_object('status', 'ended');
END;
$$;

-- Consentimento separado para a assistência do Claude. Só o celular concede; retirar vale na hora.
CREATE OR REPLACE FUNCTION public.phone_mirror_device_assist(p_session uuid, p_secret text, p_granted boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  s public.phone_mirror_sessions := public._phone_mirror_as_device(p_session, p_secret);
BEGIN
  IF s.id IS NULL THEN RETURN jsonb_build_object('error', 'not_found'); END IF;
  IF s.status <> 'paired' THEN RETURN jsonb_build_object('status', s.status, 'reason', s.end_reason, 'error', 'not_paired'); END IF;
  IF p_granted IS TRUE AND public._phone_mirror_assist_url() IS NULL THEN
    RETURN jsonb_build_object('error', 'assist_unavailable');
  END IF;
  UPDATE public.phone_mirror_sessions SET assist_consent_at = CASE WHEN p_granted IS TRUE THEN now() END WHERE id = s.id;
  RETURN jsonb_build_object('assist', p_granted IS TRUE);
END;
$$;

-- ───────────────────────────── Permissões ─────────────────────────────
-- O projeto concede EXECUTE a anon/authenticated por padrão em toda função nova: revogar tudo e liberar uma a uma.

REVOKE ALL ON FUNCTION
  public._phone_mirror_end(uuid, text),
  public._phone_mirror_stale_reason(public.phone_mirror_sessions),
  public._phone_mirror_ice(public.phone_mirror_sessions, text),
  public._phone_mirror_assist_url(),
  public._phone_mirror_store_signal(uuid, text, text, jsonb),
  public._phone_mirror_view(public.phone_mirror_sessions, text, bigint),
  public._phone_mirror_as_host(uuid),
  public._phone_mirror_as_device(uuid, text),
  public.phone_mirror_create(),
  public.phone_mirror_host_poll(uuid, bigint),
  public.phone_mirror_host_send(uuid, text, jsonb),
  public.phone_mirror_host_end(uuid, text),
  public.phone_mirror_host_assist(uuid),
  public.phone_mirror_claim(text),
  public.phone_mirror_device_poll(uuid, text, bigint),
  public.phone_mirror_device_send(uuid, text, text, jsonb),
  public.phone_mirror_device_end(uuid, text, text),
  public.phone_mirror_device_assist(uuid, text, boolean)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
  public.phone_mirror_create(),
  public.phone_mirror_host_poll(uuid, bigint),
  public.phone_mirror_host_send(uuid, text, jsonb),
  public.phone_mirror_host_end(uuid, text),
  public.phone_mirror_host_assist(uuid)
TO authenticated;

GRANT EXECUTE ON FUNCTION
  public.phone_mirror_claim(text),
  public.phone_mirror_device_poll(uuid, text, bigint),
  public.phone_mirror_device_send(uuid, text, text, jsonb),
  public.phone_mirror_device_end(uuid, text, text),
  public.phone_mirror_device_assist(uuid, text, boolean)
TO anon, authenticated;
