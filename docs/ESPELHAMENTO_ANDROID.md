# Espelhamento do Android no consultório

Para quem mantém a plataforma. O médico clica em “Abrir espelhamento”, escaneia o QR Code com o aplicativo Planta y Raiz do Android e autoriza no aparelho. A tela real do celular aparece ao vivo na janela quadrada de `/espelhamento`.

O aplicativo é um só, por decisão do proprietário em 26/12/2026: a tela inicial tem “Abrir a plataforma” e “Escanear QR Code”. A plataforma abre em tela cheia pelo navegador do celular ([Trusted Web Activity](https://developer.chrome.com/docs/android/trusted-web-activity)): é o mesmo site e o mesmo login, e mudanças no site aparecem nele sem gerar outro APK.

## Situação em 27/12/2026

Atualize esta tabela a cada publicação.

| Parte | Estado |
|---|---|
| Página, servidor e aplicativo | Prontos e testados fora da produção |
| Banco oficial | Migração `20261224200000_phone_mirror.sql` **aplicada em 26/12/2026**. O Supabase a registrou como `20261226201108` |
| Site oficial | **Publicado em 26/12/2026** pela `main`, no lugar da versão com câmera. Em 27/12/2026 ganhou a tela cheia e o uso do celular pelo mouse, pelo teclado e por um agente no navegador |
| APK | Versão 2 (`2.0.0-teste.1`), assinada com chave própria. Baixa-se em `plantayraiz.com.br/download`; o arquivo é `/app/planta-y-raiz.apk`. Não está em nenhuma loja |
| TURN (redes diferentes) | **Instalado na VPS em 27/12/2026** e ligado no banco oficial, sem custo novo. Falta a prova com o celular em 4G/5G |
| Orientação do Claude dentro da página | **Desligada**: falta definir conta, custo e hospedagem da ponte |
| Comandos pelo computador | Versão própria do aplicativo (`2.1.0-comandos`), que só se instala pela depuração do Android, por cabo ou Wi-Fi. **Nunca pôr no site**. Testada em emulador; falta no celular do proprietário |
| Extensão do Claude usando o celular | Página pronta em 27/12/2026. **Falta provar** com a extensão e um celular de verdade |
| Aparelho físico | **A tela real de um Android 16 (Xiaomi/POCO) apareceu ao vivo na janela em 27/12/2026**, com a versão 2 e o Chrome no Windows. O resto do roteiro físico, mais abaixo, está pendente |

## Como uma sessão acontece

1. No computador, um médico ativo ou administrador com login abre a página. O servidor devolve um código, que vai no QR depois do `#`, e um número de 4 dígitos.
2. No celular, a pessoa abre o aplicativo, toca em “Escanear QR Code” e aponta a câmera. Na primeira vez, o Android pede a câmera e as notificações, uma vez só.
3. Ela confere o número e a conta, toca em “transmitir” e autoriza na janela do próprio Android, que aparece a cada transmissão. Nada é capturado antes disso.
4. O vídeo vai do celular ao navegador por WebRTC: cifrado, sem som e sem gravação. Sem caminho direto entre as redes, passa pelo TURN.

Há mais dois caminhos até o passo 3. A câmera comum do celular também lê o QR: com o aplicativo instalado, abre nele, que antes de conectar pergunta “Conectar a um computador?”; sem ele, a página oferece o APK. E o consultório aberto no próprio celular mostra o botão “Escanear QR Code”, que abre o leitor do aplicativo. Nesse caso a página não gera outro QR sozinha, porque isso cancelaria o do computador.

## Regras garantidas no servidor

São funções SQL, porque o projeto oficial está no limite de 100 Edge Functions.

- O QR vale 5 minutos e uma única vez. Com 20 celulares tentando ao mesmo tempo, um entra.
- Um celular por sessão e uma sessão por conta. Gerar outro QR encerra a anterior.
- A sessão pertence ao login que a abriu. Sair da conta encerra tudo, mesmo se for feito de outro aparelho.
- O celular não tem conta: ao consumir o QR, recebe uma chave que só serve para aquela sessão. O banco guarda apenas resumos SHA-256 do código e da chave.
- Duração máxima de 60 minutos. Trinta segundos sem notícia de um dos lados encerram a sessão.
- Mensagens de conexão: só os tipos permitidos a cada lado, formato conferido, até 64 KB e 200 por lado. São apagadas no fim.
- Até 40 sessões por hora por conta.

No celular, o código sai do endereço da página antes que as ferramentas de medição do site carreguem.

## Quem autoriza o quê

| O quê | Quem autoriza | Como retirar |
|---|---|---|
| Ver a tela | A pessoa, na janela do Android, a cada transmissão | “Encerrar” no aplicativo, na notificação ou no computador |
| Enviar uma imagem ao Claude | A pessoa, numa chave própria do aplicativo, que começa desligada | A mesma chave, com efeito na hora |
| Comandar pelo computador (versão por cabo) | A pessoa, no serviço das configurações do Android e na chave do aplicativo, que começa desligada a cada transmissão | Qualquer uma das duas, com efeito na hora. A página também tem uma chave para desligar |
| Enviar, ligar, excluir ou confirmar por comando | O dedo da pessoa, numa pergunta que aparece no celular por 30 segundos. Se preferir, ela troca isso no aplicativo por uma confirmação na página | “Não”, ou deixar o tempo passar |

Ler o QR ou desbloquear o celular não autoriza nada.

O aplicativo distribuído usa internet, estado da rede, notificação, serviço em primeiro plano para captura e câmera. A câmera serve apenas para ler o QR Code: a imagem não é gravada nem enviada, e ela desliga assim que o código é lido. Durante a transmissão, mantém a tela acesa, a menos que a pessoa desmarque essa opção. Não pede microfone, contatos, localização, arquivos nem acessibilidade. Nas consultas, quem pede câmera e microfone é o navegador, como sempre foi no site.

## O que encerra a transmissão

- “Encerrar” em qualquer um dos lados, ou fechar o aplicativo na lista de recentes.
- Fechar a página, sair da conta, trocar de usuário ou gerar outro QR.
- Apagar ou bloquear a tela do celular, ou o Android retirar a captura.
- Chegar a 60 minutos, ou ficar 25 segundos sem rede ou sem imagem nova.

A captura para primeiro; em seguida o outro lado e o servidor recebem o motivo. Para transmitir de novo é preciso ler outro QR e autorizar outra vez no Android.

## Orientação do Claude dentro da página (desligada)

Este painel da página só orienta: não tem como tocar no celular. A pessoa no computador escolhe uma imagem, confere, escreve a pergunta e clica em enviar. Para o Claude mexer no celular, o caminho é outro: [a extensão do navegador](#um-agente-usando-o-celular).

- **Destino:** a API da Anthropic, pela conta que a Planta y Raiz definir, passando pela função `mirror-assist`. Vão uma imagem, a pergunta e até 4 perguntas e respostas anteriores, em texto.
- **Travas:** cada imagem passa por `phone_mirror_host_assist`, que confere login, celular pareado, consentimento ainda ligado e limites (30 por sessão, 100 por dia por conta). A função não guarda nem registra o conteúdo.
- **Retenção:** o modelo usado exige retenção de 30 dias pela Anthropic; conteúdo sinalizado por violar as regras pode ficar até 2 anos. Não há treinamento sem autorização. Fontes: [retenção na API](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention) e [prazos de guarda](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data). O texto do aplicativo diz o mesmo: se mudar aqui, mude lá.
- **Custo estimado:** de US$ 0,02 a US$ 0,04 por imagem.
- **Para ligar:** criar `ANTHROPIC_API_KEY` no ambiente da função, hospedar a função e gravar o endereço dela (https) no Vault como `MIRROR_ASSIST_URL`. O projeto Supabase está sem vaga para funções novas, então é preciso liberar uma ou usar outra hospedagem. Para desligar, apagar o segredo.

## Comandos pelo computador (versão por cabo)

Com ela, o celular espelhado vira uma extensão do computador: clique, toque longo, arrasto, rodinha e teclado valem em qualquer aplicativo que não esteja na lista de bloqueados. É o mesmo aplicativo, com o mesmo identificador e a mesma chave, então entra no lugar do que já está instalado. Usa o serviço de acessibilidade do Android, e por isso não pode ir para o site:

- O Play Protect [bloqueia a instalação fora da loja](https://developers.google.com/android/play-protect/warning-dev-guidance) de aplicativos com esse serviço, [inclusive no Brasil](https://tecnoblog.net/noticias/android-ganha-protecao-contra-sideloading-no-brasil-para-evitar-golpes/).
- A [política da Google Play](https://support.google.com/googleplay/android-developer/answer/10964491) proíbe usar esse serviço para ações decididas por inteligência artificial e exige declaração e revisão para os demais usos.

Oferecê-la aos médicos dependeria da Google Play, com conta de desenvolvedor e aprovação desse uso.

Como funciona:

- Comandos possíveis: toque, toque longo, deslize, texto comum, apagar, Enter, Voltar, Início e Recentes. Não há shell nem outro tipo.
- Cada comando leva sessão, autorização, número de sequência, validade de 3 segundos e orientação da tela. O celular responde a cada um, e a página mostra a resposta.
- Repetido, atrasado, malformado ou mirado antes de a tela girar é recusado. Retirar a autorização cancela a fila.
- Senhas, pagamentos, assinaturas, atos médicos, bancos, lojas, configurações do Android e o próprio aplicativo ficam bloqueados: só com o dedo da pessoa, no celular. Com um botão de pagar ou de enviar na tela, a tecla Enter também não passa, porque poderia acioná-lo.
- Enviar, ligar, excluir, confirmar e afins esperam o dedo da pessoa: o celular pergunta, com o nome do botão, e o computador não consegue responder. O toque só acontece se o botão ainda for aquele. A opção “Pedir meu toque neste celular…”, no aplicativo, vem marcada; sem ela, quem pergunta é a página.
- Dois cliques abrem um aplicativo ou uma conversa uma vez só. O primeiro clique já é o toque; o segundo é ignorado na tela inicial e onde o primeiro já mudou o que havia ali.
- Durante a transmissão, o serviço também segura a tela acesa, por uma janela invisível de um ponto. É uma reserva para celulares que ignoram o pedido comum do aplicativo.
- É uma lista de nomes (`Sensitive.kt`), não uma garantia: um aplicativo pode desenhar um botão sem dizer ao Android o que ele faz.

Instalar e ligar, com o celular do proprietário:

1. No celular, ligar a depuração USB ou, do Android 11 em diante, a depuração por Wi-Fi, pareada com `adb pair`. Em aparelhos Xiaomi/POCO, também “Instalar via USB”.
2. `adb install -r <app-controle-release.apk>`. Se o Android recusar depois o serviço por ser um aplicativo de fora da loja, abrir as informações do aplicativo e permitir as configurações restritas.
3. Escanear e transmitir como sempre. No aplicativo, “Ligar ou retirar nas configurações do Android” leva ao serviço “Planta y Raiz: comandos do computador”.
4. De volta ao aplicativo, ligar “Permitir que o computador toque nesta tela”. Essa chave nasce desligada a cada transmissão. A página avisa quando ela falta e, com ela, já aceita o mouse.

Alguns bancos recusam abrir enquanto há depuração ou um serviço desse tipo ligado. Os dois podem ser desligados depois do uso.

### Um agente usando o celular

Por decisão do proprietário em 27/12/2026, um agente pode trabalhar no celular espelhado quando a pessoa pedir. O caminho é a [extensão do Claude para o Chrome](https://claude.com/claude-in-chrome), aberta na aba do espelhamento: ela [vê a aba por imagens e usa o mouse e o teclado](https://support.claude.com/en/articles/12902446-claude-in-chrome-permissions-guide), como a pessoa. Não há ponte nem custo da plataforma: vale a conta do Claude de quem usa.

- **Como usar:** com os comandos ligados, clicar em “Copiar instruções”, colar na extensão e escrever a tarefa.
- **O que vai para a Anthropic:** imagens da aba, com a tela do celular dentro. Conversa de paciente é dado de saúde: não deixar na tela.
- **O celular não distingue o agente da pessoa.** Por isso o que é sensível se decide nele, com o dedo. Quem desmarca a opção do toque no celular deixa o agente confirmar também.
- **WhatsApp:** os termos proíbem [mensagem automática ou em massa](https://faq.whatsapp.com/5957850900902049) e [coleta de contatos](https://faq.whatsapp.com/434518851968943), e o número pode ser bloqueado. Uma conversa por vez, com a pessoa conferindo.
- **Distribuição:** a política da Google Play proíbe esse serviço para ações decididas por inteligência artificial. Este uso fica restrito ao aparelho do proprietário.

## Colocar no ar

Os passos 1 e 2 foram feitos em 26/12/2026 e o 3, em 27/12/2026. A ordem importa: sem a migração, a página avisa que o espelhamento ainda não foi ativado no servidor.

1. **Banco oficial:** aplicar `supabase/migrations/20261224200000_phone_mirror.sql`. Só acrescenta duas tabelas e as funções; pode ser reaplicada.
2. **Site e APK:** publicar pela `main`. O APK fica em `public/app/planta-y-raiz.apk`, e `public/.well-known/assetlinks.json` precisa ter a impressão digital do certificado que o assinou. Dela dependem duas coisas: o QR abrir direto no aplicativo e a plataforma abrir sem a barra de endereço.
3. **TURN:** `infra/turn/README.md`. Sem ele, a transmissão funciona só no mesmo Wi-Fi e em parte das redes diferentes.
4. **Claude:** só depois de definir conta e custo, como descrito acima.

Atenção ao enviar para a `main`: mudanças em `supabase/functions/**` ou `supabase/migrations/**` disparam `deploy-supabase.yml`, que tenta reimplantar todas as funções e grava `JITSI_DOMAIN="meet.jit.si"`. Esse fluxo não aplica migrações. Para não dispará-lo, ponha `[skip ci]` na mensagem do último commit enviado. Em 26/12/2026 nenhum fluxo do GitHub chega a rodar, porque a conta está bloqueada por uma pendência de cobrança; quando ela for resolvida, este aviso volta a valer.

## Compilar o aplicativo

Em `apps/espelho-android`, com JDK 17 e Android SDK 36 (build-tools 36.1.0):

```bash
./gradlew :app:testEspelhoDebugUnitTest :app:testControleDebugUnitTest :app:lintEspelhoRelease
./gradlew -PsigningFile=/caminho/fora/do/repositorio.properties :app:assembleEspelhoRelease    # o do site
./gradlew -PsigningFile=/caminho/fora/do/repositorio.properties :app:assembleControleRelease   # com comandos, só por cabo
```

O arquivo de assinatura tem `storeFile`, `storePassword`, `keyAlias` e `keyPassword`. Ele e a chave ficam fora do repositório e precisam de cópia de segurança: sem a mesma chave, o Android não atualiza o aplicativo já instalado. Endereço e chave pública do Supabase vêm de `src/integrations/supabase/client.ts`.

Aumente `versionCode` a cada APK publicado, junto com o nome do arquivo baixado, em `src/lib/android-app.ts`. O identificador continua `br.com.plantayraiz.espelho`, para que o aplicativo novo substitua o “Espelho” já instalado em vez de criar um segundo. A versão com comandos leva sempre um `versionCode` maior que o do APK do site: assim, baixar o do site não a apaga sem querer. Para voltar ao aplicativo comum, desinstale-a antes.

## Instalar o APK de teste

1. No navegador do Android (8 ou mais novo), abra `plantayraiz.com.br/download` e toque em “Baixar para Android”.
2. Abra o arquivo baixado e confirme “Instalar” ou “Atualizar”. Se o Android pedir, libere a instalação para o navegador. O Play Protect pode avisar que não conhece o desenvolvedor.
3. No computador, abra o espelhamento. No celular, abra o aplicativo e toque em “Escanear QR Code”.

Por cabo, com depuração USB: `adb install -r planta-y-raiz.apk`.

Desde 30/09/2026 o Google exige, no Brasil, [desenvolvedor verificado](https://developer.android.com/developer-verification) nos aplicativos instalados por lojas participantes, e prevê estender a regra a todos os aplicativos em 2027. Antes de distribuir para muitas pessoas, registre a conta de desenvolvedor e o certificado.

## Testes

Tudo roda fora da produção: as funções SQL de verdade num PostgreSQL local, a página compilada no Chrome e o aplicativo num emulador ou aparelho ligado por cabo. O preparo está no começo de cada arquivo de `supabase/tests/phone-mirror`.

Resultados de 26 e 27/12/2026, com a versão 2 do aplicativo e, nos comandos, a `2.1.0-comandos`. Nenhum deles usou a extensão do Claude; os da página dão cliques e teclas pelo mesmo mecanismo do Chrome que ela usa.

| Grupo | Onde | Resultado |
|---|---|---|
| Servidor: pareamento, sinalização e consentimento | `pairing`, `signaling`, `assist` | 24 de 24 |
| Ponte do Claude, com a API simulada | `bridge` | 4 de 4 |
| Página no Chrome, com celular simulado | `browser` | 18 de 18 |
| TURN de verdade (coturn 4.19.2) | `turn` | 4 de 4, em 27/12, contra a VPS |
| Regras da página | `src/lib/*mirror*.test.ts`, `android-app.test.ts` | 50 de 50 |
| Regras do aplicativo, nas duas versões | `apps/espelho-android/app/src/test*` | 91 de 91 |

Cenários com o aplicativo transmitindo a tela real do emulador (`android-scan`, `android` e `android-control`). Nos dois primeiros, a câmera do emulador filma o QR Code num cartaz de uma sala virtual:

| Cenário | Android 8 | Android 14 | Android 16 |
|---|---|---|---|
| Abrir o aplicativo, escanear, conferir o número e ver a tela real, sem ela apagar | passou | passou | passou |
| Negar a câmera, ver a explicação e permitir depois | passou | passou | passou |
| Abrir o endereço do QR com a plataforma aberta, sem fechá-la | passou | passou | passou |
| QR, autorização, tela real, giro, “Encerrar” na notificação e QR antigo recusado | passou | passou | passou |
| Recusar na janela do Android | passou | passou | passou |
| Encerrar no computador; trocar de computador | passou | passou | passou |
| Sair da conta no computador | passou | passou | passou |
| Apagar a tela do celular | passou | passou | passou |
| Ligar e desligar a chave do Claude | passou | passou | passou |
| Ficar sem rede | passou | passou | passou |
| Negar as notificações | não se aplica | passou | passou |
| Tela com campo de senha fica preta | não se aplica | não se aplica | passou |
| Vídeo só pelo TURN | não rodado | passou em 24/12 | não rodado |
| Comandos, giro, revogação e tela acesa (versão por cabo) | passou | passou em 26/12, sem a tela acesa | passou |
| Toque longo, rodinha e teclado (versão por cabo) | passou, sem o Enter | não rodado | passou |
| Dois cliques na lista de aplicativos e dentro de um deles (versão por cabo) | passou | não rodado | passou |
| Envio que espera o dedo no celular ou, por opção, a confirmação na página (versão por cabo) | passou | não rodado | passou |

A imagem da página foi comparada com a foto que o próprio Android tira da tela: a diferença média ficou entre 1,5 e 3,6 numa escala de 255, efeito da compressão do vídeo.

Fotos sem dados pessoais, na ordem do uso: [QR na janela](evidencias-espelhamento/1-qr-na-janela.webp), [entrada do aplicativo](evidencias-espelhamento/2-entrada-do-aplicativo.webp), [leitor recusando um QR de outro assunto](evidencias-espelhamento/3-leitor-de-qr-code.webp), [número no celular](evidencias-espelhamento/4-numero-no-celular.webp), [autorização do Android](evidencias-espelhamento/5-autorizacao-do-android.webp), [tela em pé](evidencias-espelhamento/6-tela-real-em-pe.webp), [tela deitada](evidencias-espelhamento/7-tela-real-deitada.webp), [“Encerrar” na notificação](evidencias-espelhamento/8-encerrar-na-notificacao.webp) e [envio pelo computador, à espera do dedo no celular](evidencias-espelhamento/9-comandos-pelo-computador.webp).

### Falta fazer num aparelho físico

Em 27/12/2026, num Android 16 (Xiaomi/POCO), por caminho direto, antes de o TURN existir: aplicativo aberto, QR Code lido, captura autorizada e tela real ao vivo na janela por dois minutos e meio, até o Android encerrar a captura. Isso cobre a parte principal dos passos 1 e 2. O roteiro completo:

1. Baixar e instalar o aplicativo, abrir, tocar em “Escanear QR Code” e ler o QR do computador. Noutra vez, ler com a câmera comum do celular.
2. Autorizar, abrir um aplicativo sem dados pessoais e conferir a tela na janela do computador.
3. Girar o aparelho.
4. Encerrar pelo celular e, noutra vez, pelo computador. Recusar a autorização. Ler de novo um QR já usado.
5. Repetir com o celular em 4G/5G e o computador em outra rede.
6. Com a versão por cabo: abrir aplicativos com dois cliques, segurar, rolar, escrever e responder no celular à pergunta de um envio.
7. Com a extensão do Claude na mesma aba: uma tarefa simples, sem dados pessoais, em modo de aprovação manual.

Os testes automáticos também rodam num aparelho ligado por cabo com depuração USB; `MIRROR_TEST_SERIAL` escolhe qual.

## Limites

- **Homologação física incompleta.** Um celular de verdade já transmitiu, por caminho direto. Falta o resto do roteiro acima, inclusive 4G/5G de operadora.
- **Redes diferentes dependem do TURN**, instalado na VPS. Ele atende na porta 3478; uma rede que só libere a 443 continua de fora. Se os aparelhos não se encontrarem, os dois avisam.
- **Telas protegidas aparecem pretas no computador.** São os aplicativos de banco e outros que pedem isso ao Android. [Do Android 15 em diante](https://developer.android.com/about/versions/15/behavior-changes-all), o próprio sistema esconde também a tela com campo de senha, o aplicativo que acabou de avisar de um código de verificação e o conteúdo das notificações. O projeto não tenta contornar isso.
- **A transmissão termina quando a tela do celular apaga.** A opção “Manter a tela acesa”, que já vem marcada, evita que ela apague sozinha. Nas duas transmissões do Xiaomi em 27/12/2026 o Android encerrou a captura depois de um a quatro minutos, e não se sabe se foi por isso.
- **Sem som.** A imagem vai com até 1280 pontos no lado maior e 20 quadros por segundo.
- **Claude ainda sem prova real:** nem a orientação dentro da página, por falta de conta definida, nem a extensão usando o celular.
- **Comandos só na versão instalada por cabo**, que não pode ir para o site. Aplicativos que escondem a tela, como os de banco, aparecem pretos e não aceitam comandos. O Enter à distância exige Android 11 ou mais novo.
- **APK de teste:** assinado com chave própria e fora de loja.
- **Só Android 8 ou mais novo.** iPhone fica de fora.

## Mapa do código

| Onde | O quê |
|---|---|
| `supabase/migrations/20261224200000_phone_mirror.sql` | Pareamento, sinalização, consentimento, credencial TURN e permissões |
| `src/pages/Espelhamento.tsx`, `src/lib/phone-mirror.ts` | Página do computador, página do celular e a sessão no navegador |
| `src/lib/mirror-control.ts`, `src/hooks/useCommanding.ts`, `src/components/doctor/MirrorControl.tsx` | Comandos na página |
| `src/hooks/useFullScreen.ts` | Tela cheia |
| `src/lib/mirror-assist.ts`, `src/components/doctor/MirrorAssist.tsx` | Orientação do Claude na página |
| `supabase/functions/mirror-assist`, `supabase/functions/_shared/mirror-assist.ts` | Ponte com a API da Anthropic |
| `apps/espelho-android/app/src/main` | Aplicativo: entrada (`MainActivity`), plataforma (`Platform`), leitor (`ScanActivity`, `QrReader`), telas do espelhamento (`MirrorActivity`), sessão (`MirrorCore`), captura e WebRTC (`ScreenPeer`), serviço e notificação (`MirrorService`) |
| `src/lib/android-app.ts`, `src/components/AndroidAppDownload.tsx` | Endereço do APK e o botão de baixar, em todas as páginas |
| `apps/espelho-android/app/src/controle` | Comandos, só na versão instalada por cabo |
| `apps/espelho-android/alvo` | Tela colorida sem dados pessoais, usada nos testes |
| `infra/turn` | Servidor TURN |
| `supabase/tests/phone-mirror` | Testes de servidor, navegador, Android e TURN |
