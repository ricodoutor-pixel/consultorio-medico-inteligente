-- Libera o espelhamento de celular (/espelhamento e aba Espelhamento em /clinica/painel)
-- também para membros de clínicas parceiras ativas (ex.: 1Cor e demais clínicas da rede presencial),
-- mantendo todas as travas de sessão, limite de 40/h, QR de uso único e consentimento no aparelho.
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
  IF NOT (
    public.has_role(v_user, 'admin'::public.app_role)
    OR EXISTS (SELECT 1 FROM public.doctors d WHERE d.user_id = v_user AND d.suspended_at IS NULL)
    OR EXISTS (
      SELECT 1
        FROM public.clinic_members cm
        JOIN public.partner_clinics pc ON pc.id = cm.clinic_id
       WHERE cm.user_id = v_user
         AND pc.status = 'active'
    )
  ) THEN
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
