# Otimização de visitas e presença no Google

Verificação em 12/12/2026. Sem alterações de visual, preços, atendimentos, credenciais ou dados reais.

## Correções verificadas

- GA4 permanece com uma inicialização no HTML; aceitar cookies não baixa gtag.js novamente nem repete a configuração.
- O acompanhamento manual não repete a visita inicial, já emitida pelo config. As navegações posteriores mantêm o comportamento existente até confirmação da opção de histórico do fluxo GA4.
- Início, Orientação, telemedicina e profissionais receberam metadados alinhados ao serviço, sem prometer atendimento humano 24/7 ou prescrição garantida. Relatório educativo ao final, revisão médica em seguida.
- O substituidor Open Graph remove a descrição anterior; a navegação não acumula descrições contraditórias.
- Manifesto das 122 páginas estáticas sincronizado pelo teste existente, sem mudar o mecanismo de publicação.
- 25 testes passaram. Navegador móvel verificou um script GA4, uma configuração, ausência de evento manual na entrada, uma navegação manual para cadastro e Orientação carregada com descrição única. Scripts externos simulados para não emitir visitas de teste. Compilação automática OK.

## Evidências externas

- O endereço www redirecionou por HTTP 301 para o domínio sem www; este respondeu HTTP 200. Nenhum domínio ou canonical foi alterado.
- Conta acessível: Doutor's Google Search Console. Propriedade raiz verificada do domínio sem www.
- Sitemap: 123 URLs submetidas, zero erros e zero avisos; última leitura em 12/12/2026 às 00:57:43 UTC. Não houve reenvio nesta execução.
- URL Inspection: Orientação Técnica e clínica 1Cor (UMCOR) tiveram `PASS`, com canonical do Google igual ao informado. Isso confirma somente essas duas páginas, não todas as 123.
- Busca pela marca entre 13/11 e 10/12: 2 cliques, 9 impressões, posição média 2,56. São dados do Search Console, não visitas totais do site.

## Pendências e limites

- A configuração de medição automática de histórico do GA4 não foi lida por uma ferramenta. É necessário confirmar a opção antes de escolher entre eventos automáticos e manuais; não afirmar que todas as navegações estão livres de duplicação.
- O projeto não tem conexão Search Console vinculada, embora exista acesso de leitura por uma conta do workspace. Não criar dependência operacional de Lovable para o site.
- A aplicação da nova versão na Hostinger não foi confirmada. Correções locais não demonstram publicação nem aumento de visitas.
- Indexação de todas as páginas e melhora de posições não podem ser garantidas por metadados ou envio de sitemap. Nenhuma mensagem, anúncio, cadastro ou pagamento real foi disparado.