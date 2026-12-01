# Migração e independência — verificação de 30/11/2026

## Veredito

**Não é seguro pausar ou remover o Lovable Cloud. A migração não terminou.**

O proprietário escolheu manter o plano atual do banco independente. Não houve contratação, alteração de plano, exclusão de funções, pausa do Cloud ou exclusão de dados.

## Executado nesta verificação

- Os acessos pelo domínio oficial, endereço publicado do Lovable e localhost abriram o pagamento da Orientação e fizeram requisições ao destino independente oficial. O checkout foi conferido a 390 × 844 pixels, sem erro de execução; nenhum Pix foi criado.
- Foram sincronizados **17 segredos adicionais**, com confirmação de seus nomes no destino: ClickSign (API e webhook), webhook Evolution, Google TTS, PubMed, três configurações VAPID, três Twilio, Discord, webhooks ManyChat/n8n/WAHA e identificação/segredo do aplicativo Mercado Pago. Nenhum valor foi mostrado ou gravado em arquivos. Nenhuma chave Lovable foi copiada.
- Google foi habilitado com as credenciais próprias já guardadas. O início do login passou a redirecionar ao Google (HTTP 302), mas **o Google bloqueou a continuação com `redirect_uri_mismatch`**. Habilitar o provedor não conclui o login: falta autorizar o retorno do destino oficial na configuração do aplicativo Google. Não houve entrada em conta real.
- `checkout-express` retornou **400 / “Informe nome e sobrenome.”** com corpo vazio. Pagamento, download de receita e vídeo recusaram acesso não autenticado (401).
- **30 testes existentes passaram**: migração, IA, checkout expresso e jornada do paciente. Compilação da prévia confirmada como OK. Esses testes não comprovam pagamento real ou atendimento.

## Inventário atual — não confundir com paridade

| Conjunto | Cloud | Destino independente |
|---|---:|---:|
| Contas | 90 | 89 |
| Perfis | 86 | 85 |
| Registros médicos | 55 | 54 |
| Pedidos de Orientação | 19 | 20 |
| Agendamentos | 1 | 1 |
| Arquivos operacionais dos seis buckets com conteúdo | 509 | 509 |

O último cadastro no Cloud foi em **29/11/2026, 22:15 UTC**. O último cadastro no destino foi em **27/11/2026, 12:29 UTC**; seu último login foi em **30/11/2026, 19:41 UTC**. Os números diferentes demonstram ausência de cópia final; o destino também tem um pedido adicional. **Não restaurar por cima do destino indiscriminadamente:** isso pode perder registros já criados nele.

Arquivos operacionais existentes em ambos: 258 KYC médicos, 12 documentos jurídicos, 4 receitas, 1 Orientação, 67 avatares e 167 publicações sociais. Esta rodada conferiu contagens, não repetiu a comparação de conteúdo de cada arquivo. As comparações de conteúdo anteriores são evidência histórica, não garantia de que nenhum arquivo mudou depois.

**O Cloud também tem um arquivo de exportação em um bucket separado**, que não aparece no inventário de arquivos operacionais do destino. Sua presença não comprova o momento exato de corte, integridade, importação ou cobertura das gravações posteriores. Não foi baixado nem restaurado nesta rodada.

## Bloqueios comprovados e o que falta

### 1. Capacidade das funções — bloqueado pelo plano atual

O repositório tem **219 funções**, e o destino tem **100**; faltam **119**, não 149 nesta nova contagem. O provedor recusou publicação com **HTTP 402 / limite de funções atingido**. Uma tentativa de atualizar oito funções existentes também foi recusada pelo mesmo limite; nenhuma atualização desse lote foi confirmada.

Como o proprietário decidiu manter o plano, não foram removidas funções para abrir espaço nem reorganizada a arquitetura. Concluir todas as funções mantendo essa capacidade exigiria uma reorganização expressamente aprovada e testada ou outra capacidade de execução autorizada. Não existe garantia de independência com as funções ausentes.

### 2. E-mail e Google — dependem de configuração válida do proprietário

O envio de autenticação está configurado para a Hostinger, **não para Brevo**, mas o servidor SMTP recusou a autenticação (`SMTPAuthenticationError`). Não foram enviados e-mails reais. Redefinição de senha e confirmação por e-mail não estão homologadas. Não trocamos o provedor nem inventamos credenciais.

A confirmação automática de e-mail continua habilitada como já estava no destino; não foi alterada para bloquear novos cadastros enquanto o envio está quebrado. Google continua precisando do ajuste do endereço de retorno descrito acima.

### 3. Rotinas automáticas e Brisa — não homologadas

Foram encontradas 15 tarefas ativas no destino. Nas últimas 24 horas, o registro de execução mostrou **291 falhas** e **1.757 execuções SQL concluídas**. Uma execução SQL concluída não comprova sucesso da função chamada: os retornos HTTP retidos no mesmo intervalo foram **360 respostas 401 e 78 respostas 404**.

As falhas SQL concentram-se em `meta_capi_scheduler` (288), `auto_renewal_daily`, `prescription_expiry_notify` e `revenue_tracker_daily` (uma cada). Há tarefas chamando funções ausentes. Não foram reativados robôs legados nem alterados horários de atendimento.

Os testes diretos de `chat-brisa` retornaram **401**, inclusive com a credencial administrativa interna obtida pelo acesso autorizado do destino. As credenciais administrativas consultaram o banco e a autenticação com 200; isso não resolveu a recusa da função. Não foi afirmado que a Brisa funciona nem enviado WhatsApp real. A revisão da função publicada permanece bloqueada pela capacidade.

### 4. Hostinger — acesso remoto indisponível

A chave SSH existente não pôde ser carregada por um cliente seguro. Não houve conexão, alteração de processos, atualização remota ou verificação do backup da VPS. Código no repositório não comprova aplicação na Hostinger.

### 5. Cópia final e pagamento — dependem de exportação/aceite reais

É necessária uma exportação oficial atualizada do Cloud e reconciliação cuidadosa com os registros novos do destino, preservando contas, senhas, documentos e pagamentos. A exportação oficial é iniciada em **Mais → Database → Manage → Settings → Export data** e baixada pelo link enviado por e-mail ou pela área de Storage. Não foi criado um extrator alternativo de contas/senhas.

O destino tem **zero registros em `payment_webhooks`**. Essa tabela vazia não prova sozinha ausência de todo evento de pagamento, mas **não há homologação nesta rodada de Pix real, aviso do Mercado Pago, confirmação e liberação do atendimento**. Não foram criadas cobranças, receitas, consultas ou aprovações artificiais.

## Atualização de 01/12/2026 — pagamento e rotinas (projeto oficial)

- **Webhook do Mercado Pago:** o painel passou a apontar para o projeto oficial e o segredo foi atualizado às 17:43 UTC. A simulação assinada foi registrada em `webhook_events`. Prova pendente: o próximo Pix real precisa aparecer em `payment_webhooks`.
- **Segurança:** `private_get_brisa_cron_secret` e `sync_brisa_vault_secret` estavam executáveis por anon/authenticated. Agora só o servidor (service_role) as executa (migration `20261201180000`).
- **Fila de consultas:** `BRISA_CEO_SECRET_KEY` foi gerado na VPS e gravado nos segredos das funções e no Vault, sem exibição. `consultation_queue_sweep` passou de 401 para 200 a cada minuto desde 17:55 UTC.
- **Rotinas pausadas, não apagadas:**
  - `meta_capi_scheduler` gravava "cron_log" no livro financeiro e falhava na regra de tipos.
  - Outras dez chamam funções inexistentes no projeto oficial: `alert-monitor-5min`, `auto_renewal_daily`, `brisa-ig-auto-post-hourly`, `brisa-image-pool-refresh-weekly`, `dou-anvisa-daily`, `hostinger-sync-daily`, `prescriptions-expiry-check`, `pubmed-autonomous-learning`, `pubmed-weekly-import` e `revenue_tracker_daily`.
  - Cópia anterior das rotinas: `/root/pyr-migration-export/backups/cron-before-20261201.txt` na VPS.
- **`prescription_expiry_notify`:** agora usa o endereço completo e o segredo do Vault. Ainda não foi executada depois da troca (roda às 09:00 UTC).
- **Não agendadas no projeto oficial:** `consultation-reminders`, `consultation-guardian` e `doctor-free-alerts`. Elas enviam WhatsApp e só devem ser ligadas com aprovação do proprietário.

## Condições para desligamento seguro

1. Resolver a capacidade para todas as funções necessárias sem apagar funcionalidades reais.
2. Corrigir o SMTP e o retorno Google; verificar cadastro, login e recuperação com titulares consentidos.
3. Corrigir e conferir respostas das tarefas automáticas e uma resposta real da Brisa pelo WhatsApp.
4. Reconciliar a exportação final com o destino já em uso, sem sobrescrever seus registros novos.
5. Verificar Pix real aprovado, aviso do pagamento, triagem, atendimento e documentos pelo celular.
6. Apenas depois pedir pausa controlada, observar o funcionamento e considerar remoção com cópia completa preservada.

**Independência de créditos Lovable não significa operação sem custos:** o banco independente, a Hostinger, IA, e-mail e mensageria têm limites e condições próprios. Nenhuma migração garante funcionamento 24×7 sem recursos financeiros.