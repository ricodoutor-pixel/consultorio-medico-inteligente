# Runbook — Migração Zero-Perdas para Supabase Próprio (Planta y Raíz)

Este runbook guia a transferência definitiva do banco **Lovable Cloud (`shmbwdjuddvquszwkvuq`)** para o **Supabase próprio** da Planta y Raíz, mantendo **100% dos usuários, senhas, médicos, documentos KYC, consultas, receitas, relatórios de Orientação Técnica e pagamentos intactos**, sem dividir dados entre dois bancos ativos.

> **REGRA DE OURO (Anti Split-Brain):** Nunca editar `src/integrations/supabase/client.ts` nem `supabase/config.toml` antes da **Fase 5 (Virada Controlada)**, após 100% da paridade de dados, Auth e Storage ser validada na Fase 4.

---

## Pré-requisitos do Proprietário (Dr. Edilson)

1. **Projeto Supabase definitivo** criado na região **South America (São Paulo — `sa-east-1`)** no plano **Pro (US$ 25/mês)** (evita pausa automática e garante backups nativos + limite de 500 Edge Functions).
2. **Chaves do projeto definitivo** (guardadas apenas em `.env` local / cofre na VPS — **NUNCA no GitHub**, pois o repositório é público):
   - `TARGET_PROJECT_REF`
   - `TARGET_SUPABASE_URL` (`https://<ref>.supabase.co`)
   - `TARGET_SUPABASE_ANON_KEY` (publishable key)
   - `TARGET_SUPABASE_SERVICE_KEY` (service_role key)
   - `TARGET_DB_URL` (Direct/Session Postgres connection string)
   - `SUPABASE_ACCESS_TOKEN` (Personal Access Token da conta `plantayraizadm@gmail.com`)
3. **Chave direta do Google Gemini (`GEMINI_API_KEY`)** do Google AI Studio (elimina 100% da dependência do Lovable AI Gateway).
4. **SMTP Brevo configurado no Supabase Auth** (`Authentication → Notifications → SMTP Settings`):
   - Host: `smtp-relay.brevo.com`, Porta: `587`, Remetente: `contato@plantayraiz.com.br`.

---

## Fase 2 — Preparação do Banco Destino (Ainda sem virar produção)

1. Gerar o pacote SQL consolidado (`supabase/migrations` + `drizzle/migrations` sem duplicatas, reescrevendo todas as URLs de `pg_cron` para `<TARGET_REF>`):
   ```bash
   node scripts/migration/prepare-schema.mjs --target-ref <TARGET_REF>
   ```
2. Aplicar extensões, 10 buckets de Storage e todas as migrações no banco destino:
   ```bash
   TARGET_DB_URL="<postgres-url>" bash scripts/migration/.generated/<TARGET_REF>/apply-all.sh
   ```
3. Configurar os segredos obrigatórios nas Edge Functions do projeto destino (`scripts/migration/core-functions.json -> required_secrets`), incluindo `GEMINI_API_KEY`, `BREVO_API_KEY`, `MERCADO_PAGO_ACCESS_TOKEN`, `MERCADO_PAGO_WEBHOOK_SECRET`, `EVOLUTION_API_URL`, `EVOLUTION_API_KEY`, `CRON_SECRET`.
4. Publicar as Edge Functions ativas (Tier 1 primeiro, depois Tier 2 no plano Pro):
   ```bash
   SUPABASE_ACCESS_TOKEN="<pat>" node scripts/migration/deploy-core-functions.mjs --project-ref <TARGET_REF> --tier all
   ```

---

## Fase 3 — Exportação Integral da Lovable Cloud & Importação no Destino

1. Dr. Edilson reativa temporariamente a Lovable Cloud (`shmbwdjuddvquszwkvuq`) apenas durante a janela de exportação (~30–60 min).
2. Rodar a exportação completa na VPS (`/root/pyr-migration-export/`):
   ```bash
   SOURCE_SUPABASE_URL="https://shmbwdjuddvquszwkvuq.supabase.co" \
   SOURCE_SUPABASE_SERVICE_KEY="<source-service-key>" \
   SOURCE_DB_URL="<optional-source-pg-url>" \
   node scripts/migration/export-lovable-cloud.mjs --out /root/pyr-migration-export
   ```
3. Importar Auth + Tabelas (com reescrita automática de URLs de avatar/storage) + 10 buckets de Storage e rodar a auditoria de paridade 100%:
   ```bash
   TARGET_PROJECT_REF="<TARGET_REF>" \
   TARGET_SUPABASE_URL="https://<TARGET_REF>.supabase.co" \
   TARGET_SUPABASE_SERVICE_KEY="<target-service-key>" \
   TARGET_DB_URL="<target-pg-url>" \
   node scripts/migration/import-independent-supabase.mjs --in /root/pyr-migration-export
   ```
4. Somente avançar para a Fase 4 quando o script retornar `PARITY CHECK PASSED 100%!`.

---

## Fase 4 — Homologação Ponta a Ponta

Validar no projeto novo antes de virar o domínio público:
- Login de paciente, médico e admin (`/admin` LiveCommandCenter sem zeros falsos).
- Vitrine (`/profissionais`) exibindo todos os profissionais + fotos + status real.
- Orientação Técnica (`/orientacao-tecnica`) respondendo via **Gemini direto** (sem `LOVABLE_API_KEY`).
- Kit do Assinante (`clinical-copilot`, `doctor-scribe`, `doctor-legal-assistant`, `doctor-pro-tools`) via **Gemini direto**.
- Consulta paga, chat, vídeo Jitsi, assinatura/download de receita assinada, download de KYC privado.

---

## Fase 5 — Virada Controlada (Cutover) & Backup Diário Automático

1. Atualizar **Mercado Pago Webhook** para `https://<TARGET_REF>.supabase.co/functions/v1/mercadopago-webhook`.
2. Atualizar `src/integrations/supabase/client.ts`, `supabase/config.toml` e variáveis de build na **Hostinger** (`VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`), rodar `tsc`, `vitest`, `vite build` e publicar.
3. Atualizar `.env` na **VPS `srv2036020`** (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`) e reiniciar os robôs autorizados no PM2 (`brevo-whatsapp-inviter`, `brevo-multi-pipeline`, `evolution-brisa-responder`).
4. Ativar o cron diário de backup na VPS (`03:30 BRT`):
   ```cron
   30 6 * * * /opt/plantayraiz/scripts/migration/daily-supabase-backup.sh >> /var/log/pyr-db-backup.log 2>&1
   ```
5. Atualizar `docs/ORIENTACAO_ATUAL_AGENTES.md` e `AGENTS.md` registrando o novo projeto Supabase próprio como única fonte operacional oficial.
