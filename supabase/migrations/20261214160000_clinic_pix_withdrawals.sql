-- Saque Pix instantâneo das clínicas parceiras (decisão do proprietário, 14/12/2026).
-- Saldo = parte da clínica nas divisões já confirmadas pelo Mercado Pago (comissão da plataforma
-- já descontada em clinic_booking_splits). Sem taxa de saque. Mesmo envio do saque dos médicos
-- (Mercado Pago Payouts, ligado por MP_PIX_PAYOUT_ENABLED; recusa devolve o saldo; timeout fica em
-- processamento para conciliar, sem pagar duas vezes).

CREATE TABLE IF NOT EXISTS public.clinic_payout_accounts (
  clinic_id uuid PRIMARY KEY REFERENCES public.partner_clinics(id) ON DELETE CASCADE,
  pix_key text NOT NULL CHECK (char_length(pix_key) BETWEEN 4 AND 140),
  holder_name text NOT NULL CHECK (char_length(holder_name) BETWEEN 2 AND 160),
  holder_document text CHECK (holder_document IS NULL OR char_length(holder_document) <= 20),
  updated_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.clinic_payout_accounts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "clinic_payout_accounts_no_direct_client" ON public.clinic_payout_accounts;
CREATE POLICY "clinic_payout_accounts_no_direct_client" ON public.clinic_payout_accounts FOR ALL USING (false) WITH CHECK (false);

CREATE TABLE IF NOT EXISTS public.clinic_withdrawals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  clinic_id uuid NOT NULL REFERENCES public.partner_clinics(id),
  amount numeric NOT NULL CHECK (amount > 0),
  pix_key text NOT NULL,
  holder_name text NOT NULL,
  status text NOT NULL DEFAULT 'requested'
    CHECK (status IN ('requested', 'processing', 'paid', 'failed', 'simulado')),
  reason text,
  requested_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_clinic_withdrawals_clinic ON public.clinic_withdrawals (clinic_id, created_at DESC);
ALTER TABLE public.clinic_withdrawals ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "clinic_withdrawals_no_direct_client" ON public.clinic_withdrawals;
CREATE POLICY "clinic_withdrawals_no_direct_client" ON public.clinic_withdrawals FOR ALL USING (false) WITH CHECK (false);
DROP POLICY IF EXISTS "Admins leem clinic_withdrawals" ON public.clinic_withdrawals;
CREATE POLICY "Admins leem clinic_withdrawals" ON public.clinic_withdrawals FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role));

-- Cada divisão fica presa ao saque que a levou (vazio = disponível).
ALTER TABLE public.clinic_booking_splits ADD COLUMN IF NOT EXISTS clinic_withdrawal_id uuid REFERENCES public.clinic_withdrawals(id);

CREATE OR REPLACE FUNCTION public._clinic_available_balance(_clinic uuid)
RETURNS numeric
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT coalesce(sum(s.clinic_amount), 0)
    FROM public.clinic_booking_splits s JOIN public.clinic_bookings b ON b.id = s.booking_id
   WHERE b.clinic_id = _clinic AND s.status = 'a_repassar' AND s.clinic_withdrawal_id IS NULL
     AND b.paid_at IS NOT NULL AND b.status IN ('paid', 'done');
$$;
REVOKE ALL ON FUNCTION public._clinic_available_balance(uuid) FROM PUBLIC, anon, authenticated;

-- Painel: saldo, chave mascarada e últimos saques.
CREATE OR REPLACE FUNCTION public.clinic_wallet(_clinic uuid)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_acc public.clinic_payout_accounts%ROWTYPE;
BEGIN
  IF NOT public._is_clinic_staff(_clinic) THEN RAISE EXCEPTION 'forbidden'; END IF;
  SELECT * INTO v_acc FROM public.clinic_payout_accounts WHERE clinic_id = _clinic;
  RETURN jsonb_build_object(
    'available', public._clinic_available_balance(_clinic),
    'processing', (SELECT coalesce(sum(amount), 0) FROM public.clinic_withdrawals WHERE clinic_id = _clinic AND status IN ('requested', 'processing')),
    'paid_total', (SELECT coalesce(sum(amount), 0) FROM public.clinic_withdrawals WHERE clinic_id = _clinic AND status = 'paid'),
    'account', CASE WHEN v_acc.clinic_id IS NULL THEN NULL ELSE jsonb_build_object(
      'masked_pix_key', CASE WHEN length(v_acc.pix_key) >= 8 THEN left(v_acc.pix_key, 4) || '****' || right(v_acc.pix_key, 4) ELSE '****' END,
      'holder_name', v_acc.holder_name, 'updated_at', v_acc.updated_at) END,
    'withdrawals', coalesce((SELECT jsonb_agg(jsonb_build_object('id', w.id, 'amount', w.amount, 'status', w.status, 'created_at', w.created_at) ORDER BY w.created_at DESC)
      FROM (SELECT * FROM public.clinic_withdrawals WHERE clinic_id = _clinic ORDER BY created_at DESC LIMIT 20) w), '[]'::jsonb)
  );
END;
$$;

-- Cadastro/troca da chave Pix de recebimento (equipe da clínica ou administrador da plataforma).
CREATE OR REPLACE FUNCTION public.clinic_set_payout_account(_clinic uuid, _pix_key text, _holder_name text, _holder_document text)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public._is_clinic_staff(_clinic) THEN RAISE EXCEPTION 'forbidden'; END IF;
  IF char_length(trim(coalesce(_pix_key, ''))) < 4 OR char_length(trim(coalesce(_holder_name, ''))) < 2 THEN
    RAISE EXCEPTION 'dados_invalidos';
  END IF;
  INSERT INTO public.clinic_payout_accounts (clinic_id, pix_key, holder_name, holder_document, updated_by, updated_at)
  VALUES (_clinic, trim(_pix_key), trim(_holder_name), nullif(regexp_replace(coalesce(_holder_document, ''), '\D', '', 'g'), ''), auth.uid(), now())
  ON CONFLICT (clinic_id) DO UPDATE SET pix_key = excluded.pix_key, holder_name = excluded.holder_name,
    holder_document = excluded.holder_document, updated_by = excluded.updated_by, updated_at = now();
  INSERT INTO public.audit_log (user_id, action, table_name, record_id, new_data)
  VALUES (auth.uid(), 'clinic_payout_account_set', 'clinic_payout_accounts', _clinic,
          jsonb_build_object('masked_pix_key', left(trim(_pix_key), 4) || '****', 'holder_name', trim(_holder_name)));
  RETURN true;
END;
$$;

-- Pedido de saque: separa todas as divisões disponíveis de uma vez (trava contra pedido duplo).
CREATE OR REPLACE FUNCTION public.request_clinic_pix_payout(_clinic uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_acc public.clinic_payout_accounts%ROWTYPE;
  v_amount numeric;
  v_id uuid;
BEGIN
  IF NOT public._is_clinic_staff(_clinic) THEN RAISE EXCEPTION 'forbidden'; END IF;
  PERFORM pg_advisory_xact_lock(hashtext('clinic_payout:' || _clinic::text));
  IF EXISTS (SELECT 1 FROM public.clinic_withdrawals WHERE clinic_id = _clinic AND status = 'requested') THEN
    RAISE EXCEPTION 'Já existe um saque sendo enviado. Aguarde alguns segundos.';
  END IF;
  SELECT * INTO v_acc FROM public.clinic_payout_accounts WHERE clinic_id = _clinic;
  IF v_acc.clinic_id IS NULL THEN RAISE EXCEPTION 'Cadastre a chave Pix de recebimento antes de sacar.'; END IF;
  v_amount := round(public._clinic_available_balance(_clinic), 2);
  IF v_amount < 1 THEN RAISE EXCEPTION 'Sem saldo disponível para saque.'; END IF;

  INSERT INTO public.clinic_withdrawals (clinic_id, amount, pix_key, holder_name, requested_by)
  VALUES (_clinic, v_amount, v_acc.pix_key, v_acc.holder_name, auth.uid()) RETURNING id INTO v_id;

  UPDATE public.clinic_booking_splits s SET clinic_withdrawal_id = v_id, updated_at = now()
    FROM public.clinic_bookings b
   WHERE b.id = s.booking_id AND b.clinic_id = _clinic AND s.status = 'a_repassar' AND s.clinic_withdrawal_id IS NULL
     AND b.paid_at IS NOT NULL AND b.status IN ('paid', 'done');

  RETURN jsonb_build_object('withdrawal_id', v_id, 'amount', v_amount, 'pix_key', v_acc.pix_key, 'holder_name', v_acc.holder_name);
END;
$$;

-- Resultado do envio (só o servidor): pago marca as divisões como repassadas; falha devolve ao saldo.
CREATE OR REPLACE FUNCTION public.settle_clinic_pix_payout(_withdrawal_id uuid, _status text, _reason text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF _status NOT IN ('processing', 'paid', 'failed', 'simulado') THEN RAISE EXCEPTION 'status_invalido'; END IF;
  UPDATE public.clinic_withdrawals SET status = _status, reason = left(coalesce(_reason, ''), 500), updated_at = now()
   WHERE id = _withdrawal_id AND status IN ('requested', 'processing', 'simulado');
  IF _status = 'paid' THEN
    UPDATE public.clinic_booking_splits SET status = 'repassado', updated_at = now()
     WHERE clinic_withdrawal_id = _withdrawal_id AND status = 'a_repassar';
  ELSIF _status = 'failed' THEN
    UPDATE public.clinic_booking_splits SET clinic_withdrawal_id = NULL, updated_at = now()
     WHERE clinic_withdrawal_id = _withdrawal_id AND status = 'a_repassar';
  END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.clinic_wallet(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.clinic_set_payout_account(uuid, text, text, text) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.request_clinic_pix_payout(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.settle_clinic_pix_payout(uuid, text, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.clinic_wallet(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.clinic_set_payout_account(uuid, text, text, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.request_clinic_pix_payout(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.settle_clinic_pix_payout(uuid, text, text) TO service_role;
