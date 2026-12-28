-- Espelhamento da tela do Android (27/12/2026): o Wi-Fi pode cair por até 2 minutos sem pedir outro QR Code.
--
-- O celular e o computador esperam 2 minutos pela volta da rede, mas o servidor desistia deles em 30 segundos. Com um
-- celular pareado, ele passa a esperar 2 minutos e meio: quem desiste primeiro são os dois aparelhos, que sabem dizer por quê.
-- O QR Code que ninguém leu continua valendo só enquanto o computador dá notícia.
-- Troca só o corpo desta função: nenhuma tabela, dado, política ou permissão muda. Para voltar atrás, basta criar de novo a
-- função como está em 20261224200000_phone_mirror.sql.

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
    WHEN s.status = 'waiting' AND s.host_seen_at < now() - interval '30 seconds' THEN 'computer_lost'
    WHEN s.host_seen_at < now() - interval '150 seconds' THEN 'computer_lost'
    WHEN s.status = 'paired' AND s.device_seen_at < now() - interval '150 seconds' THEN 'phone_lost'
  END;
$$;
