# Roadmap

## Três ajustes autorizados — 28/12/2026
- [x] Desmontar Dashboard da home e atualizar a faixa sem mudar visual; componente, cálculo, teste, view e migração preservados
- [x] Triagem grátis local antes do checkout, persistência no pedido e compatibilidade antiga; mp-checkout operacional atualizado (versão 20), sem mudanças de esquema
- [x] Atualizar regras e conferir navegador: emergência, cinco perguntas, retomada; serviço simulado para Pix pendente/aprovado e pedido antigo. Suíte: 754 aprovados, 1 externo omitido
- [ ] Confirmar os três ajustes no domínio oficial — aguarda implantação do site; pagamento real não realizado nesta tarefa

## Pausa da Dra. Ana Karoliny — 24/12/2026
- [x] Pausar divulgação por identidade e CRM/RN, preservando perfil-base, cadastro, documentos e históricos; retirar links de buscadores e recomendação do robô no código
- [x] Registrar retenção de 30 dias: revisão em 23/01/2027, sem republicação nem exclusão automática
- [ ] Confirmar aplicação da versão no domínio e na VPS — depende da publicação/implantação externa
- [ ] Exclusão definitiva após os 30 dias — depende de pedido da própria médica e revisão dos registros sujeitos a conservação; nenhuma resposta ou protocolo enviado

## Espelhamento assistido — 23/12/2026
- [x] Mover Abrir espelhamento para imediatamente depois do sino, conforme imagem do proprietário (24/12)
- [x] Criar página /espelhamento com janela quadrada, QR de instruções explicitamente sem pareamento e acesso ao lado do sino (24/12)
- [x] Explicar autorização: desbloqueio não concede acesso ao agente; exigir confirmação específica de compartilhamento e controle, com encerramento acessível
- [x] QR real de uso único (24/12): celular autoriza e transmite por WebRTC para a janela quadrada; testado com dois navegadores (conexão, segundo celular ignorado, encerramento, novo QR). No Android o Chrome não oferece tela inteira por página: transmite a câmera
- [ ] Tela inteira do Android e do iPhone e controle pelo agente: exigem aplicativo nativo; sem servidor TURN, redes móveis restritas podem não conectar
- [ ] (histórico) Conectar Android e iPhone reais: atualização autorizada pelo proprietário; preflight anterior falhou na configuração pública do blog. Transmissão nativa e controle pelo Claude continuam sem integração; QR atual abre apenas instruções e não concede acesso
- [x] Teste de 24/12: janela real isolada com captura simulada — abertura, prévia, ocultar/mostrar, encerramento e cancelamento aprovados; 6 testes de segurança passaram. Acesso automático à conta recusado pelo serviço, sem homologação no consultório autenticado
- [x] Adicionar primeira etapa local no Consultório, sem QR fictício, controle remoto, IA sobre imagens ou cobrança
- [x] Verificar autorização, cancelamento, fim da captura, autorização tardia, fechamento e saída simulada: 6 testes e navegador com stream de teste
- [x] Conferir compilação e salvar alterações
- A sessão real do consultório não foi testada: tentativa de acesso autorizado recusada por indisponibilidade do serviço. A janela foi exercitada isoladamente; celular e seletor nativo de tela não foram homologados.
- Integração entre celular e computador, localização e créditos ficam fora desta primeira etapa; dependem de projeto e permissões específicos.

## Otimização de visitas e presença no Google — 12/12/2026
- [x] Conferir Search Console: 123 URLs submetidas sem erros; Orientação e clínica 1Cor indexadas na inspeção individual
- [x] Remover segundo carregamento do GA4 após aceite de cookies e repetição manual da visita inicial
- [x] Alinhar metadados de início, Orientação, telemedicina e profissionais sem mudar visual ou preços
- [x] Histórico automático do GA4 confirmado ativo pelo proprietário; remover o disparo manual concorrente sem alterar eventos de conversão
- [x] Teste de 24/12: 5 regressões de Analytics aprovadas; navegador confirmou uma configuração inicial e zero page_view manuais após navegar ao cadastro (Google bloqueado no teste para não criar visitas fictícias)
- [x] Executar 25 regressões, conferir prévia móvel (entrada, aceite, cadastro e Orientação) e sincronizar 122 páginas do manifesto; compilação OK
- [ ] Confirmar atualização na Hostinger — depende da aplicação da nova versão; código local não comprova publicação

## Executar plano de divulgação — 11/12/2026
- [ ] Conferir contadores no domínio oficial e validar cadastro/checkout móvel sem criar pagamento ou conversão fictícia
- [x] Alinhar promessa do relatório na página inicial, preservando o visual
- [ ] Preparar mensagens e links de cinco profissionais existentes; não enviar nem reativar automações pausadas
- [ ] Preparar correção da ficha Guia Rápido e avaliar MedGarden; pedidos externos exigem acesso/autorização
- [ ] Registrar evidências, limitações e próximos passos no plano em Files

## Documentação e onboarding B2B/SaaS — 07/12/2026
- [x] Conferir o prompt enviado contra o commit `8d223055`: fluxo, carta de boas-vindas, cadastro e links já contêm consultório gratuito, 93/7, assinantes e transbordo online
- [x] Corrigir a liberação para depois da conferência e do deferimento, preservando aprovação profissional manual
- [x] Revisar o diff sem alterar credenciais, checkout ou webhooks; 31 regressões aprovadas e compilação da prévia OK

## Prioridade online e próxima conferência CFM — 07/12/2026
- [x] Confirmar a regra: assinantes primeiro, médicos com presença ON logo depois e retorno à posição documental ao ficar OFF
- [x] Sincronizar Brisa e robô do WhatsApp com os 47 cards visíveis, incluindo Psic. Silmara e os profissionais restaurados
- [x] Executar 28 regressões da prioridade, vitrine, robô e jornada do paciente; compilação da prévia OK
- [x] Cruzar o catálogo público oficial com os cards e identificar Dr. Frederico Menezes (CRM 54892/MG) como próximo médico sem card para conferência; CRM 61420/MG permanece descartado como duplicado inválido

## Dra. Rafaella Morais Santana — 06/12/2026
- [x] Criar card no padrão atual com foto fornecida, CRM regular e sem RQE inventado
- [ ] Confirmar boas-vindas no WhatsApp — provedor respondeu HTTP 500; resultado desconhecido, sem reenvio automático
- [ ] Liberar atendimento — documentos e aprovação ainda pendentes, contrato não assinado; preservar conferência humana
- [x] Executar regressões (25 testes), verificar card no celular e registrar resultado do envio

## Ajustes após teste real da Orientação — 01/12/2026
- [ ] Preservar a posição de leitura no chat e compactar controles no celular
- [ ] Mostrar avaliação ao abrir relatório, gerar somente após encerramento e revisar chamada para consulta
- [ ] Incluir foto da Brisa no relatório/PDF e mover aviso de IA para o final
- [ ] Executar regressões e conferir telas; distinguir código entregue de publicação na Hostinger

## Conclusão da migração independente — 30/11/2026
- [x] Conferir inventário atual: 100 funções no destino, 219 no repositório; os três endereços testados usam o destino oficial
- [x] Sincronizar 17 segredos operacionais adicionais e confirmar seus nomes no destino; nenhum segredo Lovable copiado
- [x] Habilitar Google com credenciais próprias e confirmar início OAuth (302); Google bloqueia com redirect_uri_mismatch, falta autorização do retorno pelo proprietário
- [ ] Implantar/atualizar funções — provedor recusa com HTTP 402 por limite de 100, inclusive atualizações; proprietário escolheu manter o plano atual em 30/11
- [x] Auditar automações: 15 tarefas, 291 falhas SQL/24h e retornos HTTP 401/404; nenhuma referência ao Cloud nas funções SQL verificadas
- [ ] Corrigir automações e Brisa — funções ausentes/desatualizadas bloqueadas pela capacidade e acesso SSH existente não carregável
- [x] Validar checkout vazio (400 e mensagem), proteções anônimas (401), layout móvel e 30 regressões; registrar relatório completo
- [ ] Validar cadastro/login completo, WhatsApp Brisa, documentos autenticados e confirmação real de Pix — exige funções operantes, titulares consentidos e pagamento real; manter Cloud até cópia final e aceite
- [ ] Reconciliar dados posteriores à exportação — exige exportação oficial atualizada antes de desligar o Cloud
- [ ] Recuperação de e-mail — SMTP Hostinger configurado, mas autenticação recusada pelo provedor; não ativar confirmação obrigatória sem envio funcional
- [x] Atualizar orientações operacionais com evidência atual e decisão de manter plano; não pausar, remover ou contratar serviços

## Correções do monitoramento de receitas e perfis — 29/11/2026
- [x] Remover leituras da coluna inexistente `profiles.email`, usando o e-mail autenticado no servidor quando necessário
- [x] Corrigir as duas consultas do médico no envio à ClickSign, sem a coluna inexistente `doctors.name`
- [x] Restaurar a imagem de assinatura do cadastro quando não houver imagem KYC utilizável
- [x] Executar regressões (449 aprovadas, 1 externa omitida), implantar as quatro funções afetadas e resolver somente os quatro achados verificados; nenhum envio, pagamento ou assinatura real disparado

## Orientação operacional da VPS — 27/11/2026
- [x] Registrar o acesso pelo GitHub com atualização automática da VPS e os três caminhos de operação
- [x] Alinhar as instruções permanentes sem religar robôs legados nem alterar a plataforma
- [x] Conferir a lista dos oito processos autorizados e validar as instruções antes do commit; estado remoto do auto-deploy não verificado por falta de acesso SSH

## Checkout consent and referral deployment — 26/11/2026
- [x] Apply corrected consent migration and verify table existence, RLS and server INSERT permission
- [x] Restrict both referral-payment functions to subscriptions and catalog purchases; consultations earn no referral commission
- [x] Run commission regressions (8 passing) and publish both functions; no real financial transaction exercised

## Selected security findings — 24/11/2026
- [x] Restrict prescription tools, clinical reports, alerts and ledger writes to authorized patients/doctors
- [x] Server-only signed file paths, paid appointment creation guards, and atomic administrative withdrawal rejection
- [x] Server-issued health-card tokens; public doctor badges/ranking separated from private subscription and registration facts
- [x] Signing-document ownership and verified prescriber email; hide ebook identifiers and contact-sync diagnostic payloads
- [x] Run full regressions (326 passing, 1 external test skipped), isolated database tests (rolled back), signed-in live authorization checks and public-directory verification; build OK
- [ ] Restrict seven public AI assistants — requires owner confirmation because visitors currently use them without login
- [ ] Rotate exposed messaging credential and deploy corrected scripts on Hostinger — requires secure provider/VPS access
- [ ] Recover previously created doctor accounts that shared a password — requires owner-approved recovery; no real passwords changed
- [x] Review selected public catalogs and update only selected scan statuses: 15 fixes verified, 6 intentional public catalogs documented/ignored, 9 selected issues remain active

## Correção dos acessos — 24/11/2026
- [x] Serviço oficial respondendo; Anderson aprovado, e-mail confirmado, sem bloqueio de autenticação ou suspensão profissional; nenhuma senha ou aprovação alterada
- [x] Classificação compartilhada nos quatro portais e login administrativo separado; diagnóstico mínimo persistido e conferido, sem e-mail, senha ou mensagem bruta
- [x] /redefinir-senha pública e retorno canônico configurado no código; /reset-password preservada; aviso neutro de recuperação
- [x] health-check e admin-access-support implantados; painel real conferido com administrador autorizado, lista da vitrine com contas reais, acesso anônimo recusado (401)
- [x] Reenvio real de recuperação para Anderson aceito pelo serviço pela tela; entrega do e-mail e troca da senha ainda não comprovadas
- [x] 34 testes automatizados aprovados; 503 simulado nos quatro portais e /admin-login, credencial explicitamente inválida distinta, recuperação indisponível com resposta neutra, compilação OK
- [ ] Alterar Site URL nas configurações de autenticação — exige ação do proprietário em Mais → Usuários → Configurações de autenticação → Avançado; retornos plantayraiz.com.br/** já autorizados
- [ ] Configurar e comprovar SMTP Brevo — ferramenta disponível não configura SMTP; aceitação do reset atual não comprova provedor nem recebimento
- [ ] Implantar alertas de indisponibilidade por e-mail/WhatsApp fora do Cloud — depende de monitor independente com envio configurado; Cloud pausado não consegue notificar a própria queda
- [ ] Validar login por senha de médico/paciente/admin e conclusão do reset pelo médico — depende dos titulares, sem solicitar ou mudar senhas reais
- [ ] Publicar alterações das telas no site oficial — não publicado nesta entrega

## Definição institucional SaaS — 19/11/2026
- [x] Integrar definição tecnológica nos Termos, Conformidade, Planos e rodapé, sem mudar aparência, preços ou contratos já assinados
- [x] Conferir páginas na prévia: definição SaaS presente, acordeão aberto, celular sem transbordamento, sem erros de execução; compilação OK
- [x] Completar custos e remuneração com preços e repasses atuais; Termos e Conformidade conferidos no computador/celular, link aos planos funcionando, 19 testes existentes aprovados; sem alterar cobranças

## Conferência solicitada — 18/11/2026
- [x] Consultar cadastros atuais: 49 registros profissionais, 31 aprovados, 17 pendentes, um rejeitado e seis novos nos últimos sete dias; lista não equivale à vitrine nem só a médicos humanos
- [x] Executar testes existentes: 277 passaram e um teste externo foi omitido
- [x] Conferir vitrine, Orientação, monitoramento e Produtos no navegador; site publicado usa fonte oficial, sem os nomes antigos nas páginas conferidas
- [x] Identificar resposta genérica da Brisa à pergunta sobre privacidade e avisos indevidos de supervisão da Dra. Suelen no monitoramento/rodapé; apenas diagnóstico, sem mudanças
- [x] Conferir horários atuais: fila a cada minuto, ofertas a cada dois, lembretes a cada dez e guardian a cada trinta; nenhum horário alterado
- [x] Entregar lista e limites da conferência: acesso admin indisponível para a conta própria; áudio físico, exames reais e consulta completa com pagamento/receita/repasse não comprovados

## Redução de rotinas automáticas — 17/11/2026
- [x] Saúde do sistema, Mercado Pago, uptime, alert-monitor e consultation_guardian espaçados para 30 min; listagem confirma 672 → 240 execuções programadas/dia (432 a menos)
- [x] email_queue_dispatch não existe no inventário atual; nenhuma rotina desativada foi reativada; hibernação não garantida enquanto persistirem rotinas frequentes
- [ ] Espaçar filas e rotinas de atendimento — aguarda confirmação do Dr. Edilson: consultation_queue_sweep usa rodízio de 5 min, e appointment-automation tem janela de confirmação de 10 min; não alterar para 15/30 min sem revisão desses prazos

## Selos e ordem da vitrine — 17/11/2026
- [x] Separar Premium pago e vigente de VIP por cadastro e documentos completos, sem conceder plano
- [x] Ordenar Premium, VIP e demais por anexos reais; retirar privilégios por nome; 15 testes aprovados e card de Caio conferido sem selo

## Implantação das consultas — 12/11/2026
- [ ] Aplicar migrações 0021–0026 em ordem e verificar os resultados no Cloud
- [ ] Confirmar consultation_queue_sweep ativo e consultation-files privado
- [ ] Implantar as seis funções solicitadas e confirmar META_APP_SECRET
- [ ] Conferir segurança e solicitar publicação do site

## Presença pública dos médicos — 11/11/2026
- [x] Publicar somente o batimento de presença no catálogo seguro e retirar a leitura privada da vitrine
- [x] Conferir sincronização e proteção dos cadastros; 12 testes aprovados e lista pública conferida em computador/celular, sem alterar presença real (zero batimentos recentes nesta verificação)

## Disponibilidade diária dos médicos — 11/11/2026
- [x] Pedido 06:53 UTC: desligar ON antigos sem presença ou atendimento ativo; conferidos zero ON e zero presença recente
- [x] Conferir destinatários da vitrine: dois avisos adicionais aceitos (Dra. Edna e Dr. Daniel), sem repetir os 20 aceitos hoje; entrega/leitura desconhecidas
- [ ] Avisar demais elegíveis sem telefone cadastrado — depende da confirmação dos contatos; pendentes/rejeitados e profissionais retirados não incluídos
- [x] WhatsApp: 20 avisos personalizados aceitos pelo provedor, cinco assinantes primeiro; entrega/leitura ainda não confirmadas
- [ ] Aviso de Luiz Roberto Medina — WhatsApp recusou o contato (HTTP 400); precisa de número válido
- [ ] Enviar por e-mail Hostinger — depende de canal de e-mail Hostinger disponível; não usar app emails para campanha coletiva
- [ ] Confirmar cinco médicos disponíveis diariamente — depende da adesão dos médicos; Analytics não identifica disponibilidade profissional

## Área jurídica — 10/11/2026
- [x] Criar categoria Advogados — Habeas corpus medicinal, cadastro OAB e aprovação manual, separada dos médicos
- [x] Disponibilizar agenda jurídica e honorários privados definidos pelo advogado, sem comissão automática
- [x] Conferir permissões no Cloud, nove testes e telas pública/autenticada no computador e celular; compilação OK
- [ ] Testar cadastro, revisão OAB e reserva com advogado participante real — depende do parceiro; nenhum cadastro ou caso fictício criado
- [ ] Publicar nova categoria no site oficial — não publicado nesta entrega
- [ ] Validar modelo comercial e publicidade com advogado responsável/OAB antes de habilitar cobranças jurídicas

## Vitrine — 09/11/2026
- [x] Foto correta da Dra. Ana Karoliny; Dr. Milton 1º e Dr. Victor 2º; fotos dos médicos 20 MB → 1,2 MB
- [ ] Publicar no site oficial

## Ativação automática do VIP médico — 09/11/2026
- [ ] Encerrar benefícios no vencimento, enviar oferta de renovação e analisar recorrência autorizada no Mercado Pago sem cobrança automática não consentida
- [ ] Reconciliar pagamento confirmado de Milton e identificar a segunda assinatura real, preservando vigência e KYC
- [ ] Unificar ativação automática e reconhecimento VIP no painel, vitrine, prontuário e copiloto
- [ ] Enviar boas-vindas com benefícios ao médico e aviso administrativo uma única vez
- [ ] Executar testes e conferir dados persistidos e acesso autenticado; registrar limites da entrega no celular

## Fechamento da Orientação e aviso de pagamento — 08/11/2026
- [x] Mostrar sucesso e continuação após confirmação real nos retornos compartilhados, Orientação, compras/planos em /pay e consulta; sem liberar serviço por retorno do checkout
- [x] Executar regressões: 90 testes e 1 consulta PubMed real aprovados; compilação OK; três funções implantadas
- [x] Conferir retomada autenticada disponível, parâmetros falsos bloqueados e aviso de Pix aprovado preexistente pela tela; sem criar atendimento ou pagamento artificial
- [ ] Publicação solicitada; versão oficial ainda não confirmada: /payment-success mostrou 404 após redirecionamento para domínio sem www. Fonte operacional oficial confirmada antes da publicação
- [ ] Concluir implantação Hostinger — bloqueio confirmado: sem acesso SSH/SFTP utilizável; roteiro preservado, nenhum processo remoto alterado
- [ ] Aceite integral com próximo pagamento e atendimento consentido; confirmar avisos no celular e Pix no banco

## Nomes personalizados dos pagamentos — 08/11/2026
- [x] Padronizar descrições nos criadores de pagamento identificados, incluindo produtos dos carrinhos, planos, carteira e renovações; 11 funções implantadas, sem alterar valores ou conta
- [x] Retirar recebedor fixo da Orientação; novos Pix exibem descrição retornada pelo pagamento, sem substituir titular bancário
- [x] 12 testes aprovados e compilação OK; consulta confirma 26 serviços existentes já com sufixo; nenhuma cobrança criada
- [ ] Conferir novo Pix na tela e no banco — conta autorizada não abriu tela de Pix pendente; depende do próximo Pix do usuário
- [ ] Publicar alteração da tela no site oficial — funções já implantadas; frontend ainda não publicado nesta entrega

## Citações — ajustes finais do teste 6 (08/11/2026)
- [x] Pedido reiterado às 14:10 UTC revalidado: 38 regressões + 1 consulta real PubMed aprovadas; teste adicional comprova exclusão do registro interno incorreto antes do prompt; funções reimplantadas; provas em docs/CITACOES_TESTE6_REVALIDACAO_2026-11-08.md
- [x] Remover parágrafos bibliográficos contraditórios antes de anexar metadados reais
- [x] Exigir relação com CBD/ansiedade e tipo randomizado quando solicitado; canonicalizar registros internos via PubMed
- [x] Corrigir tratamento "você" nos novos relatórios sem formas com barra
- [x] 37 regressões + 1 consulta real PubMed aprovadas; funções implantadas; provas em docs/CITACOES_TESTE6_2026-11-08.md; compilação OK
- [ ] Repetir pergunta e gerar relatório na sala paga pela tela — depende do próximo teste consentido do usuário; nenhum atendimento artificial criado

## Mensagens WhatsApp duplicadas — 08/11/2026
- [x] Concluir exclusão mútua durante retentativas dos avisos e impedir repetição em resultado incerto; 19 testes + 32 verificações passam; três funções implantadas, sem mensagens reais
- [x] Entregar passos da Hostinger em docs/WHATSAPP_ENVIO_UNICO_HOSTINGER_2026-11-08.md; caminho/processo previstos no projeto distinguem-se da VPS não acessada
- [x] Corrigir proteção ausente no Cloud: tabela de IDs não existia; agora somente uma inserção atômica inicia a resposta e falha de armazenamento bloqueia o envio. brisa-bot implantado; permissões servidor-only conferidas
- [x] Preparar trava de processo Hostinger, histórico canônico e checagem sem registrar envio antecipadamente; 11 testes + 32 verificações passam, sintaxe válida, compilação OK
- [ ] Implantar alterações Hostinger — API administrativa acessível (HTTP 200), mas SSH rejeita a chave armazenada por formato inválido; nenhum serviço remoto foi alterado
- [ ] Comprovar ausência de duplicação no WhatsApp real — logs antigos do bot não registram mensagens atuais; avisos recentes de pagamento/início/fim têm um único envio aceito por evento. Depende de implantação Hostinger e próximo evento real

## Copiloto e leituras protegidas — 08/11/2026
- [x] Copiloto implantado: resposta retida até conferir PMID; linhas bibliográficas substituídas por autoria/metadados PubMed, citações indisponíveis omitidas; SOAP sem citações preservado
- [x] Acesso anônimo bloqueado nos quatro conjuntos (HTTP 401); leitura autenticada dos catálogos preservada (HTTP 200); experiências somente do titular/admin, leitura de outro titular vazia
- [x] 37 testes passam; chamada autenticada ao copiloto HTTP 200 com três PMIDs e autoria reconferidos no PubMed; nova varredura sem os quatro achados anteriores, mantendo informações de catálogo compartilhado entre contas logadas
- [ ] Testar pela tela durante consulta real — depende de médico participante e atendimento consentido; não criados pagamentos, salas ou atendimentos artificiais

## Unificação da Orientação Técnica — 08/11/2026
- [x] Direcionar entradas de orientação da vitrine, menu de serviços, painel, ações rápidas, download, quiz e retorno de pagamento à página atual; retirar OrientacaoRapida, BrisaOrientacaoRedirect e OfertaEspecial
- [x] Endereços antigos redirecionam preservando pedidos, indicação e sessão; relatórios e dados reais intactos; atalhos do app e sitemap atualizados
- [x] 16 testes passam; sete endereços antigos e botão da vitrine testados em celular e computador, sem cobranças nem erros de execução; compilação OK
- [ ] Disponibilizar unificação no site oficial — depende de publicação; teste pago permanece aguardando aviso do Dr. Edilson

## PubMed e agente compartilhado — 07/11/2026
- [x] Verificar Gemini 3.8 na Orientação (logs reais) e pesquisa PubMed real (ESearch/EFetch, resumos e contagens medidas)
- [x] Compartilhar recuperação científica segura com copiloto médico Gemini 3.8, preservando supervisão humana; remover triagem simulada enviada ao agente no Workspace
- [x] 18 testes passam; funções implantadas; chamada autenticada real ao copiloto retornou HTTP 200, Gemini 3.8 e referências PubMed; compilação OK
- [ ] Validar pela tela durante consulta real com médico aprovado — bloqueado: não há atendimento ativo/consentido fornecido; nenhuma cobrança/sala criada artificialmente

## Correções finais do teste 18:12–18:22 — 07/11/2026
- [x] 1. Despedida independente da pergunta anterior; nova dúvida impede fechamento (testes)
- [x] 2. Avaliação com rolagem imediata, confirmação da nota lida no servidor e erro com retentativa; nota real 3/3 exibida
- [x] 3. Código do pedido persistido nos novos relatórios/avisos; código original do corpo usado no PDF histórico, sem reescrita
- [x] 4. Código oficial referral_links reutilizado: três recarregamentos e painel iguais, sem perda de vínculos
- [x] 5. Busca bilíngue CBD/ansiedade, DOI normalizado e PMID validado; 5.337 PMIDs existentes, 11 não encontrados (DOIs destes ainda não auditados)
- [x] 6. Histórico administrativo com tentativas, identificação e aceitação separada de entrega; consulta de recibos somente para admin
- [x] Relatório técnico em docs/CORRECOES_ORIENTACAO_2026-11-07.md; 25 testes passam, build OK, funções implantadas
- [ ] Novo Pix/teste de despedida ativa e avaliação nova — depende do pagamento pelo dono; sessão atual já encerrada, sem reabrir artificialmente
- [ ] Confirmar três entregas no celular em até 1 minuto — avisos antigos sem ID do provedor; novos recibos dependem de evento real e acesso admin
- [ ] Publicar frontend — aguarda autorização após entrega; funções já implantadas

## Melhorias do relatório final da Orientação — 07/11/2026
- [x] Encerramento automático: despedida após "posso ajudar em mais algo?" fecha a sala no servidor e mostra as três carinhas; fim dos 30 min também encerra com aviso; 14 testes passam
- [x] Citações verdadeiras: DOI validado no Crossref antes de virar link; sem link confirmado o agente diz "não consegui confirmar o link"; contagem sem "exatamente"; DOI 10.1177/15347354241292978 confirmado inexistente (Crossref 404, ausente da base)
- [x] Sem continuidade falsa: bloco de continuidade conta atendimentos anteriores reais; primeira conversa proíbe "desde nossa última conversa"
- [x] Despedida curta sem nova pergunta (mensagem fixa no encerramento automático + regra no prompt)
- [x] Relatório com nome do paciente, código OT-XXXXXXXX e data/hora; "você" no lugar de "senhor(a)" (prompt + saneador); PDF com código no nome do arquivo
- [x] Triagem: sala não inicia mais após a 4ª resposta — a pergunta opcional aparece antes
- [x] Persona/CRM: texto centralizado em `agents.ts`/`clinic-info.ts`; texto do CRM NÃO alterado — decisão do dono/jurídico pendente
- [x] Indicação: texto sem promessa de ganho garantido (25/15/10 do líquido); link da conta logada mostrado na tela com botão copiar
- [x] Avisos WhatsApp de início e encerramento (com nota e duração), dedup por pedido+evento, registro de tentativa — entrega real no celular não verificada
- [x] Layout: cabeçalho da sala compacto; botão "Gerar relatório" dentro da sala com "Gerando… Ns" e "Baixar PDF"
- [ ] Conta de paciente de teste separada + acesso QA somente leitura — bloqueado: criação de usuário de autenticação exige ação do dono no cadastro
- [ ] Teste integral com pagamento real das novas regras + publicar

## Instalação direta pelo QR Code — 07/11/2026
- [x] Abrir a opção de instalar diretamente ao escanear, com confirmação do navegador e instruções específicas para iPhone, sem baixar atalho de computador no celular
- [x] Conferir entrada direta em Android, iPhone e computador; botão exercitado com evento de instalação simulado, instruções iPhone e ausência de transbordamento verificadas
- [ ] Instalação física pelo QR no site oficial — depende de publicação e confirmação do usuário no dispositivo; instalação nativa real não foi comprovada na prévia

## Revisão do teste e autorização condicionada da Fase 2 — 07/11/2026
- [x] Conferir pagamento, tentativa de WhatsApp, relatório, avaliações, fontes científicas e destino atual do site; entregar relatório técnico e prompt sem executar cobrança, mensagens ou repasses
- Teste real de vídeo não autorizado para execução nesta auditoria: depende de correção dos bloqueios, médico participante identificado e confirmação do Dr. Edilson.

## Prompt para novo teste integral — 07/11/2026
- [x] Entregar prompt do agente: novo pagamento, notificações, triagem, Orientação/consulta, três carinhas, encerramento, indicação, agenda e auditoria; divergências atuais documentadas, sem executar pagamento ou alterar plataforma
- Implementação e comprovação destes novos requisitos serão tarefas do agente executor; não considerar funcionalidades aprovadas apenas por constarem no roteiro.

## Orientação Técnica v3 — 07/11/2026
- [x] Liberar PDF educativo: download real verificado com conta proprietária; revisão não bloqueia, sem aprovação médica automática
- [x] Adicionar ampliar/minimizar e letra ampliável à sala; validação visual com sessão paga ainda bloqueada porque conta autorizada abre introdução
- [x] Diagnosticar tempo do agente, bloqueio do relatório e base científica real (5.348 registros medidos)
- [x] Confirmar mudança da entrega revisada para relatório educativo imediato sem alterar prescrição ou assinatura
- [x] Corrigir link `/profissionais/{id}`: instrução do agente reescrita + saneador de links nas respostas e no relatório
- [x] Avaliação por três carinhas + encerramento: tabela `avaliacoes_orientacao` (1 por atendimento), ações `close_session`/`submit_rating`/`skip_rating`, sala somente leitura, tela de próximos passos com indicação (25/15/10)
- [x] Triagem curta de 5 perguntas (emergência primeiro, queixa+tempo, intensidade 0–10, medicamentos com "Nenhum", expectativa opcional); nome/idade do cadastro; 9 testes passam
- [x] Aviso de pagamento ao Dr. Edilson com dedup e registro (`payment_notify_log`), ligado ao webhook E à confirmação direta; formato sem sintomas/CPF
- [x] Citações restritas à busca real: contagem medida injetada no prompt (5.348), regra "não encontrei estudo" quando a busca vem vazia
- [ ] Reutilizar resumo da triagem (30 dias) nas consultas pagas com médicos reais
- [ ] Consultas com médicos reais: avaliação antes de encerrar + liberação financeira só após avaliação
- [ ] Microfone para ditar mensagem na sala; chips dinâmicos por assunto
- [ ] Painel admin: aba "Relatórios para revisar" com média das avaliações; envio do PDF por e-mail e listagem em "Meu painel"
- [ ] Corrigir duplicidade de rotas `/afiliados` e `/indicacoes`
- [ ] Testar fluxo completo com pagamento real (seção 13 do prompt) e publicar
- [ ] Ajustar tempo, relatório com saída em 60s e revisão administrativa
- [ ] Testar conversa/ampliar/minimizar com sala paga acessível — conta autorizada não acessa sala existente; PDF real foi baixado sem erros

## Relatório do teste de Orientação — 07/11/2026
- [x] Confirmar ausência de ot_messages/ot_reports no banco e aplicar criação protegida; corrigir persistência fragmentada e erros ocultos sem alterar pagamento primeiro
- [x] Mostrar falhas e estados de geração na sala, ajustar rolagem e ocultar balão na Orientação; adicionar download PDF aprovado
- [x] Executar 10 testes de triagem/stream/revisão; compilação aprovada e introdução no celular sem transbordamento ou erros de execução
- [ ] Validar envio real de mensagem e geração/revisão/PDF — sessão autorizada abre introdução, sem sala ativa; não prolongar sessão nem aprovar relatório automaticamente

## Saída segura das contas — 06/11/2026
- [x] Unificar logout, menus de conta e limpeza de sessão sem apagar registros
- [x] Restringir Chave Mestra, proteger painéis e adicionar saída global e aviso de inatividade administrativa
- [x] Testar saída real, Perfil, painel, recarregamento e Voltar em celular/computador; testes das regras passam
- [ ] Validar saída global entre aparelhos e expiração administrativa real — conta autorizada disponível não possui papel admin no servidor; não atribuir automaticamente

## Sobreposição da página inicial — 05/11/2026
- [x] Corrigir distância do título usando a altura completa do cabeçalho e da faixa superior
- [x] Verificar título e ausência de cortes em oito larguras (320–1920px); menu abre e fecha, sem erros de execução

## Pix Orientação Técnica — 04/11/2026
- [x] Conferir ordem nos demais serviços; corrigido sucesso do agendamento por falha de checkout, com testes
- [ ] Validar benefícios pagos e entrega Shopping com conta real e pagamento — bloqueado por sessão de teste indisponível
- [x] Diagnosticar validação e erro de gravação do Pix de R$30 — WhatsApp obrigatório recusava pedidos sem número
- [x] Implementar pagamento primeiro, autorizado pelo usuário; triagem persistida após aprovação e sala protegida
- [ ] Testar geração de Pix com conta real — bloqueado: não há conta de teste identificada na prévia
- [ ] Pagar, concluir 10 perguntas, entrar na sala e aprovar relatório — depende de pagamento e revisão humana

## Auditoria WhatsApp Brisa — 03/11/2026
- [ ] Atualização da VPS solicitada às 05:18 UTC — acesso rechecado: porta SSH acessível, chave armazenada não carregável pelo cliente SSH e API Hostinger retorna 403; nenhum arquivo ou serviço remoto alterado. Requer correção do acesso no cofre seguro.
- [x] Conferir regras implantadas e registros disponíveis sem divulgar dados pessoais
- [x] Corrigir regras centrais e preparar proteção de envio, mídia e encaminhamento humano na VPS
- [x] Testar oito regras e chamadas reais no Cloud; registrar limites em docs/AUDITORIA_BRISA_2026-11-03.md
- [ ] Atualizar e validar envio real no WhatsApp Hostinger — bloqueado pelo acesso administrativo à VPS; proteção distribuída e recuperação transacional não comprovadas

## Card do Dr. Amir sem foto — 27/10/2026

- [x] Criar card vinculado ao cadastro real e comprovante CFM, sem alterar aprovação KYC ou presença online
- [x] Retirar a foto gerada e deixar o card sem imagem, com as iniciais, até chegar a foto feita por outra agente
- [x] Incluir o card nos links enviados ao Google e limpar endereços antigos (med-0, mock-olivia, mock-suelen)
- [ ] Anexar a foto oficial quando chegar e reexibir o card com imagem
- [ ] Disponibilizar o novo card no site publicado — depende de publicação autorizada

## Retirada autorizada de dois cards — 26/10/2026

- [x] Retirar Leuma e Ana Paula da vitrine e dos links SEO, preservando históricos e documentos
- [x] Validar ausência dos dois cards e dos links no sitemap — navegador e dois testes passaram
- [ ] Disponibilizar retirada no site publicado — depende de publicação autorizada

## Organização das orientações dos agentes — 20/10/2026

- [x] Centralizar fonte oficial, limites e procedimento de incidente sem alterar conexões ou dados
- [x] Sinalizar documentação histórica e eliminar instruções conflitantes do prompt operacional
- [x] Confirmar disponibilidade do Lovable Cloud e conferir conexão efetiva — oficial saudável; prévia usa oficial, site publicado usa legado
- [x] Conferir totais de registros oficiais — 38 profissionais, 147 documentos KYC, 57 perfis e 1 vendor; sem inferir aprovações ou pacientes
- [ ] Corrigir conexão do site publicado para o oficial — aguarda confirmação explícita do Dr. Edilson e ajuste autorizado no ambiente de publicação; não migrar dados automaticamente

## Reinicialização do site — 11/10/2026

- [ ] Otimizar o reaproveitamento de arquivos e evitar recarregamentos automáticos durante o uso
- [ ] Verificar reabertura e atualização sem alterar a aparência

## Achados de pagamentos e agendamento — 10/10/2026

- [ ] Corrigir encaminhamento para médicos e horários reais, sem identificadores fictícios
- [ ] Conferir e corrigir cobrança de vídeo R$150 / chat R$100
- [ ] Impedir avanço por erro de pagamento ou declaração de PIX sem confirmação

- [ ] Validar e completar o cadastro KYC da Dra. Mariana sem autoaprovação
- [ ] Anexar a comprovação oficial do CRM e preparar foto padronizada preservando marcas oficiais
- [ ] Criar o card offline em vermelho até completar os anexos obrigatórios
- [ ] Ordenar os médicos por completude, preservando Dra. Suelen e Dr. Daniel no topo

## Fluxo Orientação Técnica — correções do teste

- [x] Renderizar e exigir respostas nas 10 perguntas da triagem
- [x] Validar CPF e salvar a triagem real ligada ao paciente
- [x] Vincular pedido de R$ 30 à triagem e consultar seu status
- [x] Liberar WhatsApp somente após pagamento aprovado
- [x] Confirmar pagamento e iniciar automaticamente o atendimento da Brisa
- [x] Preservar TCLE auditável e revisar separação humano/veterinário
- [ ] Validar o fluxo central sem contaminar dados reais
## Verificação da automação Hostinger

- [x] Verificar endereços e certificados da Evolution e do n8n sem alterar serviços
- [ ] Acessar a VPS Hostinger com as credenciais existentes — bloqueado: API retorna 403 e SSH recusa a credencial atualizada
- [ ] Ativar e validar o webhook de produção do n8n — bloqueado pelo acesso administrativo; POST retornou 404
- [ ] Validar entrada e resposta real da Brisa na Hostinger — depende do fluxo n8n ativo

- [x] Agendamento: modalidade → pagamento → escolha do horário do médico após pagamento aprovado (30/10)

## Compra de créditos

- [ ] Usuário quer comprar 20 créditos — abrir cartão de compra de créditos no chat (01/11)

- [x] Corrigir 3 erros de compilação (MedicalDashboard isMock, doctor-schedule.test.ts mock, Profissionais proSlots) — build OK (01/11)

- [x] Resolver aviso de qualidade pendente no monitoramento (explicar causa e correção)
- [x] QR Code para instalar o app em qualquer aparelho + opção de baixar

## Últimos detalhes da Orientação Técnica (teste de 08/11/2026)

- [x] 1. Honestidade sobre a base: agente diz "consulto o PubMed em tempo real e uma biblioteca interna curada", sem número fixo nem "treinado"; citações rotuladas [PubMed]/[Biblioteca interna]
- [x] 2. Citações verificadas: PMID, primeiro autor, ano e revista vêm do registro do PubMed; cache de 24h; PMID 29307505 confirmado (MacCallum & Russo, Eur J Intern Med, 2018)
- [x] 3. Privacidade: só termos clínicos genéricos saem ao PubMed; auditoria por atendimento em pubmed_query_audit (termos, hora, total)
- [x] 4. Totais só de chamada real à API, com termo e data da busca
- [x] 5. Níveis de evidência sempre com desfecho e população; proibido "a ciência prova"/"comprovado"
- [x] 6. Painel de Notificações já mostra pagamento/início/encerramento com horário, status e tentativas
- [x] 7. Links antigos PRZ-/PLR-/PLANTA- mapeiam para o mesmo código; códigos de indicação só nascem no servidor (removidos geradores do navegador)
- [x] 8. PDF baixa como .pdf com o código do atendimento no nome (verificado no código)
- [x] 9. Sem pergunta após despedida ou resposta objetiva; "você" sempre; sem evidência → "não encontrei estudo confiável sobre isso" + sugerir médico
- [ ] Conta de paciente de teste separada — pendente: exige cadastro comum no site (não crio usuário de autenticação por fora)
- [ ] Publicar frontend e repetir o teste completo com Pix real — depende do Dr. Edilson
- [x] Aviso único por WhatsApp ao médico quando a consulta é paga (sem dados de saúde)
- [ ] Triagem de 5 perguntas abrir sozinha depois do pagamento da consulta
- [x] Termos/tour grande demais no celular
- [x] Painel separado por tipo de conta (médico→/consultorio, farmácia→/lojistas, paciente→/dashboard)

## Teste real Orientação — 10/12/2026
- [x] Auditar Pix, WhatsApp e sessão antiga sem excluir registros.
- [x] Corrigir promessa educativa, supervisão e razão social sem mudança visual.
- [x] Corrigir indicadores pagos do paciente e linguagem de novos relatórios.
- [ ] Impedir reabertura por webhook repetido e validar regressões/publicação.
- [ ] Identificar situação do resumo das 19h e registrar evidências.
