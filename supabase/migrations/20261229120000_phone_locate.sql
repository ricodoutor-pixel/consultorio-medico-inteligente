-- Localização do celular (29/12/2026): a pessoa liga no próprio aparelho e vê, na conta dela, onde ele está, o trajeto das
-- últimas 24 horas, os passos e os andares subidos.
--
-- Por que funções SQL e não uma Edge Function: o projeto está no limite de 100 funções.
-- O celular não tem conta. Ele recebe uma chave própria quando a pessoa liga a localização com a tela espelhada, isto é,
-- depois de ler o QR Code da conta e conferir o número. Só essa conta lê o que ele manda: nenhuma outra função entrega a
-- localização, nem para administradores.
-- Trajeto e passos vencem em 7 dias. Desligar no celular para o envio e não apaga o trajeto: quem furta não esconde por onde
-- passou. Quem apaga é o dono, na página.
-- Migração somente aditiva: três tabelas e funções novas. Não altera tabelas, políticas ou dados existentes.

CREATE TABLE IF NOT EXISTS public.phone_trackers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  -- Só o resumo (SHA-256) da chave que fica no celular.
  device_hash bytea NOT NULL UNIQUE,
  name text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
  created_at timestamptz NOT NULL DEFAULT now(),
  seen_at timestamptz NOT NULL DEFAULT now(),
  -- Desligada no próprio celular.
  off_at timestamptz,
  battery smallint CHECK (battery BETWEEN 0 AND 100),
  -- A última vez que o dono olhou o mapa: enquanto olha, o celular manda a posição mais vezes.
  watched_at timestamptz,
  -- O dono pediu para o celular tocar, e ele ainda não respondeu.
  ring_at timestamptz
);
CREATE INDEX IF NOT EXISTS phone_trackers_owner ON public.phone_trackers (owner_id);

CREATE TABLE IF NOT EXISTS public.phone_tracker_points (
  tracker_id uuid NOT NULL REFERENCES public.phone_trackers(id) ON DELETE CASCADE,
  at timestamptz NOT NULL,
  lat double precision NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lon double precision NOT NULL CHECK (lon BETWEEN -180 AND 180),
  -- Raio de erro, em metros.
  accuracy real NOT NULL CHECK (accuracy >= 0),
  PRIMARY KEY (tracker_id, at)
);
CREATE INDEX IF NOT EXISTS phone_tracker_points_at ON public.phone_tracker_points (at);

CREATE TABLE IF NOT EXISTS public.phone_tracker_days (
  tracker_id uuid NOT NULL REFERENCES public.phone_trackers(id) ON DELETE CASCADE,
  -- O dia no fuso do celular.
  day date NOT NULL,
  steps int NOT NULL CHECK (steps BETWEEN 0 AND 200000),
  -- NULL: o aparelho não tem o sensor que percebe a subida.
  floors int CHECK (floors BETWEEN 0 AND 2000),
  PRIMARY KEY (tracker_id, day)
);

ALTER TABLE public.phone_trackers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.phone_tracker_points ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.phone_tracker_days ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "phone_trackers_no_direct_client" ON public.phone_trackers;
CREATE POLICY "phone_trackers_no_direct_client" ON public.phone_trackers FOR ALL USING (false) WITH CHECK (false);
DROP POLICY IF EXISTS "phone_tracker_points_no_direct_client" ON public.phone_tracker_points;
CREATE POLICY "phone_tracker_points_no_direct_client" ON public.phone_tracker_points FOR ALL USING (false) WITH CHECK (false);
DROP POLICY IF EXISTS "phone_tracker_days_no_direct_client" ON public.phone_tracker_days;
CREATE POLICY "phone_tracker_days_no_direct_client" ON public.phone_tracker_days FOR ALL USING (false) WITH CHECK (false);
REVOKE ALL ON public.phone_trackers, public.phone_tracker_points, public.phone_tracker_days FROM PUBLIC, anon, authenticated;

-- ───────────────────────────── Funções internas ─────────────────────────────

-- A conta de quem chama, só enquanto o login dela existir: sair da conta fecha o mapa na hora.
CREATE OR REPLACE FUNCTION public._phone_locate_owner()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT a.user_id FROM auth.sessions a WHERE a.user_id = auth.uid() AND a.id::text = (auth.jwt() ->> 'session_id');
$$;

-- Apaga o que passou de 7 dias e os celulares sem notícia há 90: um celular furtado pode voltar a ligar semanas depois.
CREATE OR REPLACE FUNCTION public._phone_locate_expire()
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  DELETE FROM public.phone_tracker_points WHERE at < now() - interval '7 days';
  DELETE FROM public.phone_tracker_days WHERE day < current_date - 7;
  DELETE FROM public.phone_trackers WHERE seen_at < now() - interval '90 days';
$$;

-- ───────────────────────────── Celular (com a chave dele) ─────────────────────────────

-- Liga a localização: só com a tela espelhada, que prova qual é a conta. [p_key] é a chave anterior, se havia: o mesmo
-- celular na mesma conta continua com o trajeto dele ("same"); em outra conta, a antiga deixa de receber.
CREATE OR REPLACE FUNCTION public.phone_locate_link(p_session uuid, p_secret text, p_name text, p_key text DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  s public.phone_mirror_sessions := public._phone_mirror_as_device(p_session, p_secret);
  v_key text := encode(extensions.gen_random_bytes(32), 'hex');
  v_hash bytea := sha256(convert_to(v_key, 'UTF8'));
  v_before bytea := sha256(convert_to(p_key, 'UTF8'));
  v_name text := left(btrim(regexp_replace(coalesce(p_name, ''), '[[:cntrl:]]', '', 'g')), 60);
  v_id uuid;
BEGIN
  IF s.id IS NULL THEN RETURN jsonb_build_object('error', 'not_found'); END IF;
  IF s.status <> 'paired' THEN RETURN jsonb_build_object('error', 'not_paired'); END IF;
  IF v_name = '' THEN v_name := 'Celular'; END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('phone_locate:' || s.owner_id::text, 0));

  UPDATE public.phone_trackers t SET device_hash = v_hash, name = v_name, seen_at = now(), off_at = NULL, ring_at = NULL
   WHERE t.device_hash = v_before AND t.owner_id = s.owner_id
  RETURNING t.id INTO v_id;
  IF v_id IS NULL THEN
    IF (SELECT count(*) FROM public.phone_trackers t WHERE t.owner_id = s.owner_id) >= 5 THEN
      RETURN jsonb_build_object('error', 'too_many');
    END IF;
    UPDATE public.phone_trackers t SET off_at = now() WHERE t.device_hash = v_before AND t.off_at IS NULL;
    INSERT INTO public.phone_trackers (owner_id, device_hash, name) VALUES (s.owner_id, v_hash, v_name);
  END IF;
  RETURN jsonb_build_object('key', v_key, 'same', v_id IS NOT NULL);
END;
$$;

-- O que o celular viu desde a última vez. A resposta diz se o dono está olhando o mapa e se pediu para ele tocar.
--   { "now": relógio do celular em ms, "points": [{ "at": ms, "lat", "lon", "accuracy" }], "battery": 0 a 100,
--     "days": { "2026-12-29": { "steps": 1200, "floors": 3 } }, "off": true quando a pessoa desligou }
CREATE OR REPLACE FUNCTION public.phone_locate_report(p_key text, p_report jsonb)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  t public.phone_trackers;
  v_late numeric;
BEGIN
  IF p_key IS NULL OR p_key !~ '^[a-f0-9]{64}$' THEN RETURN jsonb_build_object('error', 'removed'); END IF;
  IF p_report IS NULL OR jsonb_typeof(p_report) <> 'object' OR octet_length(p_report::text) > 65536 THEN
    RETURN jsonb_build_object('error', 'invalid');
  END IF;
  SELECT * INTO t FROM public.phone_trackers WHERE device_hash = sha256(convert_to(p_key, 'UTF8')) FOR UPDATE;
  IF t.id IS NULL THEN RETURN jsonb_build_object('error', 'removed'); END IF;

  BEGIN
    -- Relógio do celular muito errado: as horas do trajeto são corrigidas pela diferença.
    v_late := extract(epoch FROM now()) * 1000 - (p_report ->> 'now')::numeric;
    IF abs(v_late) < 120000 THEN v_late := 0; END IF;
    INSERT INTO public.phone_tracker_points (tracker_id, at, lat, lon, accuracy)
    SELECT t.id, to_timestamp((x.at + v_late) / 1000), x.lat, x.lon, least(x.accuracy, 100000)
      FROM jsonb_to_recordset(coalesce(p_report -> 'points', '[]'::jsonb)) AS x(at numeric, lat double precision, lon double precision, accuracy real)
     WHERE x.lat BETWEEN -90 AND 90 AND x.lon BETWEEN -180 AND 180 AND x.accuracy >= 0
       AND x.at + v_late BETWEEN extract(epoch FROM now() - interval '7 days') * 1000 AND extract(epoch FROM now() + interval '2 minutes') * 1000
     LIMIT 500
    ON CONFLICT DO NOTHING;

    -- O número só cresce durante o dia: o aplicativo reinstalado recomeça do zero.
    INSERT INTO public.phone_tracker_days (tracker_id, day, steps, floors)
    SELECT t.id, d.key::date, (d.value ->> 'steps')::int, CASE WHEN (d.value ->> 'floors')::int BETWEEN 0 AND 2000 THEN (d.value ->> 'floors')::int END
      FROM jsonb_each(coalesce(p_report -> 'days', '{}'::jsonb)) AS d
     WHERE d.key::date BETWEEN current_date - 7 AND current_date + 1 AND (d.value ->> 'steps')::int BETWEEN 0 AND 200000
    ON CONFLICT (tracker_id, day) DO UPDATE
      SET steps = greatest(phone_tracker_days.steps, excluded.steps), floors = greatest(phone_tracker_days.floors, excluded.floors);

    UPDATE public.phone_trackers
       SET seen_at = now(), ring_at = NULL,
           battery = CASE WHEN (p_report ->> 'battery')::int BETWEEN 0 AND 100 THEN (p_report ->> 'battery')::int END,
           off_at = CASE WHEN (p_report ->> 'off')::boolean THEN now() END
     WHERE id = t.id;
  EXCEPTION WHEN data_exception OR not_null_violation THEN
    RETURN jsonb_build_object('error', 'invalid');
  END;
  RETURN jsonb_build_object(
    'watched', coalesce(t.watched_at > now() - interval '1 minute', false),
    'ring', coalesce(t.ring_at > now() - interval '15 minutes', false)
  );
END;
$$;

-- ───────────────────────────── Dono (autenticado) ─────────────────────────────

-- Os celulares da conta. Horas como segundos atrás, para não depender do relógio do computador.
CREATE OR REPLACE FUNCTION public.phone_locate_view()
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_owner uuid := public._phone_locate_owner();
BEGIN
  IF v_owner IS NULL THEN RETURN jsonb_build_object('error', 'sign_in_required'); END IF;
  UPDATE public.phone_trackers SET watched_at = now() WHERE owner_id = v_owner;
  RETURN jsonb_build_object('phones', coalesce((
    SELECT jsonb_agg(jsonb_build_object(
      'id', t.id,
      'name', t.name,
      'seen', floor(extract(epoch FROM now() - t.seen_at))::int,
      'off', t.off_at IS NOT NULL,
      'battery', t.battery,
      'ringing', coalesce(t.ring_at > now() - interval '15 minutes', false),
      -- A última posição conhecida, mesmo de dias atrás.
      'last', (SELECT jsonb_build_array(floor(extract(epoch FROM now() - p.at))::int, p.lat, p.lon, round(p.accuracy))
                 FROM public.phone_tracker_points p WHERE p.tracker_id = t.id ORDER BY p.at DESC LIMIT 1),
      -- O trajeto de 24 horas, em até uns 500 pontos: com mais, fica um a cada tantos.
      'route', (SELECT coalesce(jsonb_agg(jsonb_build_array(floor(extract(epoch FROM now() - r.at))::int, r.lat, r.lon) ORDER BY r.at), '[]'::jsonb)
                  FROM (SELECT p.at, p.lat, p.lon, row_number() OVER (ORDER BY p.at DESC) AS n, count(*) OVER () AS total
                          FROM public.phone_tracker_points p
                         -- Posição com erro de quarteirões desenharia um trajeto que não houve.
                         WHERE p.tracker_id = t.id AND p.at > now() - interval '24 hours' AND p.accuracy <= 200) r
                 WHERE (r.n - 1) % ceil(r.total / 500.0)::int = 0),
      'days', (SELECT coalesce(jsonb_agg(jsonb_build_object('day', d.day, 'steps', d.steps, 'floors', d.floors) ORDER BY d.day DESC), '[]'::jsonb)
                 FROM public.phone_tracker_days d WHERE d.tracker_id = t.id)
    ) ORDER BY t.created_at)
    FROM public.phone_trackers t WHERE t.owner_id = v_owner), '[]'::jsonb));
END;
$$;

-- Faz o celular tocar na próxima vez que ele der notícia.
CREATE OR REPLACE FUNCTION public.phone_locate_ring(p_tracker uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.phone_trackers SET ring_at = now() WHERE id = p_tracker AND owner_id = public._phone_locate_owner() AND off_at IS NULL;
  RETURN CASE WHEN FOUND THEN '{}'::jsonb ELSE jsonb_build_object('error', 'not_found') END;
END;
$$;

-- Apaga o trajeto. Com [p_phone], tira o celular da conta, com tudo o que é dele: ele para de mandar na próxima tentativa.
CREATE OR REPLACE FUNCTION public.phone_locate_forget(p_tracker uuid, p_phone boolean)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_id uuid;
BEGIN
  SELECT t.id INTO v_id FROM public.phone_trackers t WHERE t.id = p_tracker AND t.owner_id = public._phone_locate_owner() FOR UPDATE;
  IF v_id IS NULL THEN RETURN jsonb_build_object('error', 'not_found'); END IF;
  DELETE FROM public.phone_tracker_points WHERE tracker_id = v_id;
  IF p_phone THEN DELETE FROM public.phone_trackers WHERE id = v_id; END IF;
  RETURN '{}'::jsonb;
END;
$$;

-- ───────────────────────────── Permissões e limpeza ─────────────────────────────
-- O projeto concede EXECUTE a anon/authenticated por padrão em toda função nova: revogar tudo e liberar uma a uma.

REVOKE ALL ON FUNCTION
  public._phone_locate_owner(),
  public._phone_locate_expire(),
  public.phone_locate_link(uuid, text, text, text),
  public.phone_locate_report(text, jsonb),
  public.phone_locate_view(),
  public.phone_locate_ring(uuid),
  public.phone_locate_forget(uuid, boolean)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
  public.phone_locate_link(uuid, text, text, text),
  public.phone_locate_report(text, jsonb)
TO anon, authenticated;

GRANT EXECUTE ON FUNCTION
  public.phone_locate_view(),
  public.phone_locate_ring(uuid),
  public.phone_locate_forget(uuid, boolean)
TO authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    PERFORM cron.schedule('phone-locate-expire', '20 * * * *', 'SELECT public._phone_locate_expire();');
  END IF;
END;
$$;
