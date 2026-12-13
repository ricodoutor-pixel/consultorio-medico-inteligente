-- Bloqueio permanente de WhatsApp (LGPD / pedido de SAIR), auditoria de 13/12/2026.
-- A tabela existia só no projeto antigo; sem ela, consultation-reminders e a
-- recuperação de checkout falham fechados (não enviam WhatsApp).
-- Os números bloqueados são inseridos direto no banco, nunca neste repositório público.

CREATE TABLE IF NOT EXISTS public.whatsapp_optouts (
  jid_normalizado TEXT PRIMARY KEY,
  motivo TEXT NOT NULL DEFAULT 'solicitacao_direta_usuario',
  texto_solicitacao TEXT,
  ip_address TEXT,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_whatsapp_optouts_criado ON public.whatsapp_optouts(criado_em DESC);

ALTER TABLE public.whatsapp_optouts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Service role tem acesso total a whatsapp_optouts" ON public.whatsapp_optouts;
CREATE POLICY "Service role tem acesso total a whatsapp_optouts"
  ON public.whatsapp_optouts FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "Admins podem ler whatsapp_optouts" ON public.whatsapp_optouts;
CREATE POLICY "Admins podem ler whatsapp_optouts"
  ON public.whatsapp_optouts FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::public.app_role));

REVOKE ALL ON public.whatsapp_optouts FROM anon;
