-- Enfª Brisa no celular espelhado (28/12/2026): autorização própria no celular, saldo pré-pago e cobrança por uso.
--
-- A Brisa olha a tela espelhada e age nela pelo computador. Quem pensa é o Gemini, chamado por
-- supabase/functions/_shared/brisa-celular.ts dentro da função ai-gateway: o projeto está no limite de 100 funções.
-- Aqui ficam só a autorização e o dinheiro. Imagem, pedido e resposta nunca são gravados.
-- Dinheiro em milionésimos de real: R$ 1,00 = 1000000.
-- Nasce desligada (access = 'off'): aplicar esta migração não liga nada nem cobra ninguém.
-- Migração somente aditiva: uma coluna, quatro tabelas e funções novas. Três funções do espelhamento são refeitas para
-- responder também sobre a Brisa. Nenhum dado, política ou permissão que já existe muda.

ALTER TABLE public.phone_mirror_sessions
  -- Autorização dada no celular para a Brisa ver a tela e agir. Transmitir a tela não a concede, e a do Claude é outra.
  ADD COLUMN IF NOT EXISTS brisa_consent_at timestamptz;

CREATE TABLE IF NOT EXISTS public.brisa_credit_settings (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  -- Quem vê a Brisa: ninguém, só administradores (para testar) ou todos os que podem espelhar.
  access text NOT NULL DEFAULT 'off' CHECK (access IN ('off', 'admins', 'all')),
  -- Dólar de venda do Banco Central (PTAX) e o dia dele.
  dollar numeric(8, 4) NOT NULL CHECK (dollar BETWEEN 1 AND 50),
  dollar_on date NOT NULL,
  dollar_checked_at timestamptz NOT NULL DEFAULT 'epoch',
  -- Ganho da Planta y Raiz sobre o custo da IA.
  margin numeric(5, 4) NOT NULL DEFAULT 0.10 CHECK (margin BETWEEN 0 AND 5),
  -- Imposto que vier por cima na fatura do Google. Zero enquanto a fatura mostrar o preço com tudo incluído.
  tax numeric(5, 4) NOT NULL DEFAULT 0 CHECK (tax BETWEEN 0 AND 1),
  -- Tarifa do Mercado Pago sobre o Pix da recarga.
  pix_fee numeric(5, 4) NOT NULL DEFAULT 0.0099 CHECK (pix_fee BETWEEN 0 AND 0.2),
  -- Se a Brisa avalia que uma mensagem é grave e toca o alarme. Desligado, ela não avalia: só diz de quem é a mensagem.
  -- Para a Anvisa, avisar de emergência de saúde pode ser função de dispositivo médico (RDC 657/2022 e 751/2022): ligar é
  -- decisão do proprietário, depois de consultar a agência.
  health_alarm boolean NOT NULL DEFAULT false
);
INSERT INTO public.brisa_credit_settings (dollar, dollar_on) VALUES (5.6779, '2026-12-24') ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS public.brisa_credit_accounts (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  balance bigint NOT NULL DEFAULT 0 CHECK (balance >= 0),
  -- O passo em andamento. Um por conta: duas janelas não gastam o mesmo saldo ao mesmo tempo.
  step_id uuid UNIQUE,
  step_until timestamptz
);

-- Extrato. Só cresce: corrigir é lançar outra linha. Sobrevive à exclusão da conta, sem dizer de quem era.
CREATE TABLE IF NOT EXISTS public.brisa_credit_entries (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  kind text NOT NULL CHECK (kind IN ('recarga', 'uso', 'estorno', 'ajuste')),
  amount bigint NOT NULL,
  balance bigint NOT NULL,
  -- De onde veio. Único: o mesmo pagamento ou o mesmo passo nunca conta duas vezes.
  ref text NOT NULL UNIQUE,
  -- Modelo, tokens, custo em dólar e cotação do dia. Nunca conteúdo.
  details jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS brisa_credit_entries_user ON public.brisa_credit_entries (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.brisa_credit_topups (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  amount_cents int NOT NULL CHECK (amount_cents BETWEEN 1000 AND 100000),
  -- Número do pagamento no Mercado Pago.
  payment_id text UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  paid_at timestamptz
);
CREATE INDEX IF NOT EXISTS brisa_credit_topups_user ON public.brisa_credit_topups (user_id, created_at DESC);

ALTER TABLE public.brisa_credit_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.brisa_credit_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.brisa_credit_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.brisa_credit_topups ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "brisa_credit_settings_no_direct_client" ON public.brisa_credit_settings;
CREATE POLICY "brisa_credit_settings_no_direct_client" ON public.brisa_credit_settings FOR ALL USING (false) WITH CHECK (false);
DROP POLICY IF EXISTS "brisa_credit_accounts_no_direct_client" ON public.brisa_credit_accounts;
CREATE POLICY "brisa_credit_accounts_no_direct_client" ON public.brisa_credit_accounts FOR ALL USING (false) WITH CHECK (false);
DROP POLICY IF EXISTS "brisa_credit_entries_no_direct_client" ON public.brisa_credit_entries;
CREATE POLICY "brisa_credit_entries_no_direct_client" ON public.brisa_credit_entries FOR ALL USING (false) WITH CHECK (false);
DROP POLICY IF EXISTS "brisa_credit_topups_no_direct_client" ON public.brisa_credit_topups;
CREATE POLICY "brisa_credit_topups_no_direct_client" ON public.brisa_credit_topups FOR ALL USING (false) WITH CHECK (false);
REVOKE ALL ON public.brisa_credit_settings, public.brisa_credit_accounts, public.brisa_credit_entries, public.brisa_credit_topups
  FROM PUBLIC, anon, authenticated;

-- ───────────────────────────── Funções internas ─────────────────────────────

CREATE OR REPLACE FUNCTION public._brisa_open_for(p_user uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.brisa_credit_settings c
                  WHERE c.access = 'all' OR (c.access = 'admins' AND public.has_role(p_user, 'admin'::public.app_role)));
$$;

-- Quantos reais se cobra por dólar de custo: descontada a tarifa do Pix, sobra o custo mais o ganho.
CREATE OR REPLACE FUNCTION public._brisa_rate()
RETURNS numeric
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT c.dollar * (1 + c.tax) * (1 + c.margin) / (1 - c.pix_fee) FROM public.brisa_credit_settings c;
$$;

-- Único caminho que mexe no saldo: trava a conta, lança no extrato e devolve o saldo novo.
CREATE OR REPLACE FUNCTION public._brisa_move(p_user uuid, p_kind text, p_ref text, p_amount bigint, p_details jsonb)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_balance bigint;
  v_amount bigint;
BEGIN
  INSERT INTO public.brisa_credit_accounts (user_id) VALUES (p_user) ON CONFLICT DO NOTHING;
  SELECT a.balance INTO v_balance FROM public.brisa_credit_accounts a WHERE a.user_id = p_user FOR UPDATE;
  IF EXISTS (SELECT 1 FROM public.brisa_credit_entries e WHERE e.ref = p_ref) THEN
    RETURN v_balance;
  END IF;
  -- O saldo para no zero: o que faltar é perda da plataforma, nunca dívida da pessoa.
  v_amount := greatest(p_amount, -v_balance);
  v_balance := v_balance + v_amount;
  UPDATE public.brisa_credit_accounts SET balance = v_balance WHERE user_id = p_user;
  INSERT INTO public.brisa_credit_entries (user_id, kind, amount, balance, ref, details)
  VALUES (p_user, p_kind, v_amount, v_balance, p_ref, coalesce(p_details, '{}'::jsonb));
  RETURN v_balance;
END;
$$;

-- ───────────────────────────── Espelhamento: as mesmas funções, agora com a Brisa ─────────────────────────────

CREATE OR REPLACE FUNCTION public._phone_mirror_end(p_id uuid, p_reason text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  UPDATE public.phone_mirror_sessions
     SET status = 'ended', end_reason = p_reason, ended_at = now(), pair_hash = NULL, assist_consent_at = NULL, brisa_consent_at = NULL
   WHERE id = p_id AND status <> 'ended';
  DELETE FROM public.phone_mirror_signals WHERE session_id = p_id;
END;
$$;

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
  v_brisa boolean := public._brisa_open_for(s.owner_id);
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
    'brisa', s.brisa_consent_at IS NOT NULL AND v_brisa,
    'brisa_available', v_brisa,
    'expires_in', greatest(0, floor(extract(epoch FROM s.expires_at - now())))::int
  ) || CASE WHEN p_side = 'host' AND s.status = 'paired' AND v_signals @> '[{"kind":"offer"}]'
            THEN jsonb_build_object('ice', public._phone_mirror_ice(s, 'host')) ELSE '{}'::jsonb END
    -- O computador só conhece a ponte enquanto o consentimento vale.
    || CASE WHEN p_side = 'host' AND s.assist_consent_at IS NOT NULL AND v_assist_url IS NOT NULL
            THEN jsonb_build_object('assist_url', v_assist_url) ELSE '{}'::jsonb END;
END;
$$;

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
    'brisa_available', public._brisa_open_for(s.owner_id),
    'ice', public._phone_mirror_ice(s, 'device')
  );
END;
$$;

-- ───────────────────────────── Celular (sem conta, com chave própria) ─────────────────────────────

-- Só o celular autoriza a Brisa. Retirar vale na hora: o próximo passo é recusado.
CREATE OR REPLACE FUNCTION public.phone_mirror_device_brisa(p_session uuid, p_secret text, p_granted boolean)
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
  IF p_granted IS TRUE AND NOT public._brisa_open_for(s.owner_id) THEN
    RETURN jsonb_build_object('error', 'brisa_off');
  END IF;
  UPDATE public.phone_mirror_sessions SET brisa_consent_at = CASE WHEN p_granted IS TRUE THEN now() END WHERE id = s.id;
  RETURN jsonb_build_object('brisa', p_granted IS TRUE);
END;
$$;

-- ───────────────────────────── Computador (autenticado) ─────────────────────────────

-- Porta única de cada passo da Brisa: celular pareado, autorização ainda ligada nele e saldo para o mínimo do passo.
-- Devolve quanto este passo pode custar, em dólar, e se o alarme de saúde está ligado. A conta fica ocupada até
-- brisa_step_end, ou por 3 minutos.
CREATE OR REPLACE FUNCTION public.brisa_step_begin(p_session uuid, p_least_cost numeric)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  s public.phone_mirror_sessions := public._phone_mirror_as_host(p_session);
  a public.brisa_credit_accounts;
  v_rate numeric := public._brisa_rate();
  v_step uuid := gen_random_uuid();
BEGIN
  IF s.id IS NULL THEN RETURN jsonb_build_object('error', 'not_found'); END IF;
  IF s.status <> 'paired' THEN RETURN jsonb_build_object('error', 'not_paired'); END IF;
  IF NOT public._brisa_open_for(s.owner_id) THEN RETURN jsonb_build_object('error', 'brisa_off'); END IF;
  IF s.brisa_consent_at IS NULL THEN RETURN jsonb_build_object('error', 'brisa_not_authorized'); END IF;
  IF p_least_cost IS NULL OR p_least_cost < 0 THEN RETURN jsonb_build_object('error', 'invalid_request'); END IF;

  INSERT INTO public.brisa_credit_accounts (user_id) VALUES (s.owner_id) ON CONFLICT DO NOTHING;
  SELECT * INTO a FROM public.brisa_credit_accounts WHERE user_id = s.owner_id FOR UPDATE;
  IF a.step_until > now() THEN RETURN jsonb_build_object('error', 'step_running'); END IF;
  IF a.balance = 0 OR a.balance < p_least_cost * v_rate * 1000000 THEN
    RETURN jsonb_build_object('error', 'no_credit', 'balance', a.balance);
  END IF;
  UPDATE public.brisa_credit_accounts SET step_id = v_step, step_until = now() + interval '3 minutes' WHERE user_id = s.owner_id;
  RETURN jsonb_build_object('step', v_step, 'budget', round(a.balance / (v_rate * 1000000), 6),
    'health_alarm', (SELECT c.health_alarm FROM public.brisa_credit_settings c));
END;
$$;

-- Modo noite: a pessoa descansa e a Brisa confere as mensagens. Só com a Brisa autorizada no celular, a transmissão vai até
-- 10 horas depois do pareamento. Desligado, volta o limite de sempre, contado de agora.
CREATE OR REPLACE FUNCTION public.phone_mirror_host_night(p_session uuid, p_on boolean)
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
  IF p_on IS TRUE AND (s.brisa_consent_at IS NULL OR NOT public._brisa_open_for(s.owner_id)) THEN
    RETURN jsonb_build_object('error', 'brisa_not_authorized');
  END IF;
  UPDATE public.phone_mirror_sessions
     SET expires_at = CASE WHEN p_on IS TRUE THEN paired_at + interval '10 hours' ELSE least(expires_at, now() + interval '60 minutes') END
   WHERE id = s.id
  RETURNING * INTO s;
  RETURN jsonb_build_object('expires_in', floor(extract(epoch FROM s.expires_at - now()))::int);
END;
$$;

-- Saldo, preço do dia, Pix à espera de pagamento e o extrato por dia, só da própria pessoa.
CREATE OR REPLACE FUNCTION public.brisa_wallet()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
  c public.brisa_credit_settings;
BEGIN
  IF v_user IS NULL THEN RETURN jsonb_build_object('error', 'sign_in_required'); END IF;
  SELECT * INTO c FROM public.brisa_credit_settings;
  RETURN jsonb_build_object(
    'open', public._brisa_open_for(v_user),
    'health_alarm', c.health_alarm,
    'balance', coalesce((SELECT a.balance FROM public.brisa_credit_accounts a WHERE a.user_id = v_user), 0),
    'rate', round(public._brisa_rate(), 6),
    'margin', c.margin,
    'dollar', c.dollar,
    'dollar_on', c.dollar_on,
    'dollar_old', c.dollar_checked_at < now() - interval '6 hours',
    'pending', (SELECT jsonb_build_object('topup', t.id, 'payment', t.payment_id, 'cents', t.amount_cents)
                  FROM public.brisa_credit_topups t
                 WHERE t.user_id = v_user AND t.paid_at IS NULL AND t.payment_id IS NOT NULL AND t.created_at > now() - interval '1 day'
                 ORDER BY t.created_at DESC LIMIT 1),
    'statement', (SELECT coalesce(jsonb_agg(jsonb_build_object('day', d.day, 'kind', d.kind, 'amount', d.amount, 'count', d.count) ORDER BY d.day DESC, d.kind), '[]'::jsonb)
                    FROM (SELECT (e.created_at AT TIME ZONE 'America/Sao_Paulo')::date AS day, e.kind, sum(e.amount) AS amount, count(*) AS count
                            FROM public.brisa_credit_entries e
                           WHERE e.user_id = v_user AND e.created_at > now() - interval '90 days'
                           GROUP BY 1, 2 ORDER BY 1 DESC, 2 LIMIT 60) d)
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.brisa_topup_open(p_cents int)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_id uuid;
BEGIN
  IF v_user IS NULL THEN RETURN jsonb_build_object('error', 'sign_in_required'); END IF;
  IF NOT public._brisa_open_for(v_user) THEN RETURN jsonb_build_object('error', 'brisa_off'); END IF;
  IF p_cents IS NULL OR p_cents NOT BETWEEN 1000 AND 100000 THEN RETURN jsonb_build_object('error', 'invalid_amount'); END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended('brisa_topup:' || v_user::text, 0));
  IF (SELECT count(*) FROM public.brisa_credit_topups t WHERE t.user_id = v_user AND t.created_at > now() - interval '1 hour') >= 10 THEN
    RETURN jsonb_build_object('error', 'too_many_topups');
  END IF;
  INSERT INTO public.brisa_credit_topups (user_id, amount_cents) VALUES (v_user, p_cents) RETURNING id INTO v_id;
  RETURN jsonb_build_object('topup', v_id, 'email', (SELECT u.email FROM auth.users u WHERE u.id = v_user));
END;
$$;

-- ───────────────────────────── Servidor (chave de serviço) ─────────────────────────────

-- Fim do passo. `p_cost` é o custo em dólar que o Gemini informou; zero quando ele falhou, e aí nada é cobrado.
CREATE OR REPLACE FUNCTION public.brisa_step_end(p_step uuid, p_cost numeric, p_details jsonb DEFAULT '{}')
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  a public.brisa_credit_accounts;
  v_balance bigint;
BEGIN
  SELECT * INTO a FROM public.brisa_credit_accounts WHERE step_id = p_step FOR UPDATE;
  IF a.user_id IS NULL THEN RETURN jsonb_build_object('error', 'not_found'); END IF;
  UPDATE public.brisa_credit_accounts SET step_id = NULL, step_until = NULL WHERE user_id = a.user_id;
  v_balance := a.balance;
  IF p_cost > 0 THEN
    v_balance := public._brisa_move(a.user_id, 'uso', 'uso:' || p_step::text, -ceil(p_cost * public._brisa_rate() * 1000000)::bigint,
      coalesce(p_details, '{}'::jsonb) || jsonb_build_object('cost_usd', p_cost, 'dollar', (SELECT c.dollar FROM public.brisa_credit_settings c)));
  END IF;
  RETURN jsonb_build_object('charged', a.balance - v_balance, 'balance', v_balance);
END;
$$;

CREATE OR REPLACE FUNCTION public.brisa_topup_attach(p_topup uuid, p_payment text)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  UPDATE public.brisa_credit_topups SET payment_id = p_payment WHERE id = p_topup AND payment_id IS NULL;
$$;

CREATE OR REPLACE FUNCTION public.brisa_topup_known(p_payment text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (SELECT 1 FROM public.brisa_credit_topups t WHERE t.payment_id = p_payment);
$$;

-- Pix pago, conferido no Mercado Pago por quem chama. Repetir o aviso não credita de novo.
CREATE OR REPLACE FUNCTION public.brisa_topup_pay(p_topup uuid, p_payment text, p_cents int)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  t public.brisa_credit_topups;
BEGIN
  SELECT * INTO t FROM public.brisa_credit_topups WHERE id = p_topup FOR UPDATE;
  IF t.user_id IS NULL OR p_payment IS NULL OR t.amount_cents IS DISTINCT FROM p_cents OR coalesce(t.payment_id, p_payment) <> p_payment THEN
    RETURN jsonb_build_object('error', 'topup_mismatch');
  END IF;
  UPDATE public.brisa_credit_topups SET payment_id = p_payment, paid_at = coalesce(paid_at, now()) WHERE id = t.id;
  RETURN jsonb_build_object('paid', true, 'balance',
    public._brisa_move(t.user_id, 'recarga', 'recarga:' || p_payment, t.amount_cents::bigint * 10000, '{}'::jsonb));
END;
$$;

-- Pix devolvido por inteiro no Mercado Pago: sai do saldo o que ainda houver dele.
CREATE OR REPLACE FUNCTION public.brisa_topup_refund(p_payment text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  t public.brisa_credit_topups;
BEGIN
  SELECT * INTO t FROM public.brisa_credit_topups WHERE payment_id = p_payment AND paid_at IS NOT NULL FOR UPDATE;
  IF t.user_id IS NULL THEN RETURN jsonb_build_object('error', 'topup_mismatch'); END IF;
  RETURN jsonb_build_object('refunded', true, 'balance',
    public._brisa_move(t.user_id, 'estorno', 'estorno:' || p_payment, -t.amount_cents::bigint * 10000, '{}'::jsonb));
END;
$$;

-- Cotação nova do Banco Central. Sem cotação (fim de semana), só marca que conferiu. Um salto de mais de 20% não entra
-- sozinho: pode ser erro da fonte.
CREATE OR REPLACE FUNCTION public.brisa_set_dollar(p_dollar numeric, p_on date)
RETURNS void
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  -- O "WHERE c.id" vale para a única linha: pela API, o Supabase recusa UPDATE sem WHERE.
  UPDATE public.brisa_credit_settings c SET dollar_checked_at = now() WHERE c.id;
  UPDATE public.brisa_credit_settings c SET dollar = p_dollar, dollar_on = p_on
   WHERE p_on > c.dollar_on AND p_on <= current_date AND p_dollar BETWEEN c.dollar * 0.8 AND c.dollar * 1.2;
$$;

-- Crédito de teste, cortesia ou correção, com o motivo no extrato. Só a administração do banco chama.
CREATE OR REPLACE FUNCTION public.brisa_credit_adjust(p_user uuid, p_cents int, p_note text)
RETURNS bigint
LANGUAGE sql
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT public._brisa_move(p_user, 'ajuste', 'ajuste:' || gen_random_uuid()::text, p_cents::bigint * 10000, jsonb_build_object('note', p_note));
$$;

-- ───────────────────────────── Permissões ─────────────────────────────
-- O projeto concede EXECUTE a anon/authenticated por padrão em toda função nova: revogar tudo e liberar uma a uma.
-- As três funções refeitas acima conservam as permissões que já tinham.

REVOKE ALL ON FUNCTION
  public._brisa_open_for(uuid),
  public._brisa_rate(),
  public._brisa_move(uuid, text, text, bigint, jsonb),
  public.phone_mirror_device_brisa(uuid, text, boolean),
  public.phone_mirror_host_night(uuid, boolean),
  public.brisa_step_begin(uuid, numeric),
  public.brisa_wallet(),
  public.brisa_topup_open(int),
  public.brisa_step_end(uuid, numeric, jsonb),
  public.brisa_topup_attach(uuid, text),
  public.brisa_topup_known(text),
  public.brisa_topup_pay(uuid, text, int),
  public.brisa_topup_refund(text),
  public.brisa_set_dollar(numeric, date),
  public.brisa_credit_adjust(uuid, int, text)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION public.phone_mirror_device_brisa(uuid, text, boolean) TO anon, authenticated;

GRANT EXECUTE ON FUNCTION
  public.phone_mirror_host_night(uuid, boolean),
  public.brisa_step_begin(uuid, numeric),
  public.brisa_wallet(),
  public.brisa_topup_open(int)
TO authenticated;

GRANT EXECUTE ON FUNCTION
  public.brisa_step_end(uuid, numeric, jsonb),
  public.brisa_topup_attach(uuid, text),
  public.brisa_topup_known(text),
  public.brisa_topup_pay(uuid, text, int),
  public.brisa_topup_refund(text),
  public.brisa_set_dollar(numeric, date),
  public.brisa_credit_adjust(uuid, int, text)
TO service_role;
