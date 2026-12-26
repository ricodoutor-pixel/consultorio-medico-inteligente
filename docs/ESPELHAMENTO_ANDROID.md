# Espelhamento do Android no consultório

Para quem mantém a plataforma. O médico clica em “Abrir espelhamento”, lê o QR Code com o Android e autoriza no aparelho. A tela real do celular aparece ao vivo na janela quadrada de `/espelhamento`.

## Situação em 26/12/2026

Atualize esta tabela a cada publicação.

| Parte | Estado |
|---|---|
| Página, servidor e aplicativo | Prontos e testados fora da produção |
| Banco oficial | Migração `20261224200000_phone_mirror.sql` **aplicada em 26/12/2026**. O Supabase a registrou como `20261226201108` |
| Site oficial | **Publicado em 26/12/2026** pela `main`, no lugar da versão com câmera |
| APK | Versão de teste, assinada com chave própria. Baixado pela página do celular, em `/app/espelho-planta-y-raiz.apk`. Não está em nenhuma loja |
| TURN (redes diferentes) | Pronto em `infra/turn`, **não instalado** |
| Orientação do Claude | **Desligada**: falta definir conta, custo e hospedagem da ponte |
| Comandos pelo computador | Só na variante interna, instalada por cabo. **Nunca publicar** |
| Aparelho físico | **Homologação física pendente**: testado só em emulador, com Android 8, 14 e 16 |

## Como uma sessão acontece

1. No computador, um médico ativo ou administrador com login abre a página. O servidor devolve um código, que vai no QR depois do `#`, e um número de 4 dígitos.
2. O celular lê o QR. Com o aplicativo instalado, abre nele. Sem ele, a página do celular oferece o APK, e o botão “Abrir no aplicativo” leva o mesmo código depois da instalação.
3. A pessoa toca em “Continuar”, confere o número e a conta, toca em “transmitir” e autoriza na janela do próprio Android. Nada é capturado antes disso.
4. O vídeo vai do celular ao navegador por WebRTC: cifrado, sem som e sem gravação. Sem caminho direto entre as redes, passa pelo TURN, quando instalado.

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
| Comandar pelo computador (variante interna) | O serviço nas configurações do Android, a chave no aplicativo e a chave na página: as três | Qualquer uma das três |

Ler o QR ou desbloquear o celular não autoriza nada.

O aplicativo distribuído usa internet, estado da rede, notificação e serviço em primeiro plano para captura. Só mantém a tela acesa se a pessoa marcar essa opção. Não pede microfone, câmera, contatos, localização, arquivos nem acessibilidade.

## O que encerra a transmissão

- “Encerrar” em qualquer um dos lados, ou fechar o aplicativo na lista de recentes.
- Fechar a página, sair da conta, trocar de usuário ou gerar outro QR.
- Apagar ou bloquear a tela do celular, ou o Android retirar a captura.
- Chegar a 60 minutos, ou ficar 25 segundos sem rede ou sem imagem nova.

A captura para primeiro; em seguida o outro lado e o servidor recebem o motivo. Para transmitir de novo é preciso ler outro QR e autorizar outra vez no Android.

## Orientação do Claude (desligada)

O Claude só orienta: não tem como tocar no celular. A pessoa no computador escolhe uma imagem, confere, escreve a pergunta e clica em enviar.

- **Destino:** a API da Anthropic, pela conta que a Planta y Raiz definir, passando pela função `mirror-assist`. Vão uma imagem, a pergunta e até 4 perguntas e respostas anteriores, em texto.
- **Travas:** cada imagem passa por `phone_mirror_host_assist`, que confere login, celular pareado, consentimento ainda ligado e limites (30 por sessão, 100 por dia por conta). A função não guarda nem registra o conteúdo.
- **Retenção:** o modelo usado exige retenção de 30 dias pela Anthropic; conteúdo sinalizado por violar as regras pode ficar até 2 anos. Não há treinamento sem autorização. Fontes: [retenção na API](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention) e [prazos de guarda](https://privacy.claude.com/en/articles/7996866-how-long-do-you-store-my-organization-s-data). O texto do aplicativo diz o mesmo: se mudar aqui, mude lá.
- **Custo estimado:** de US$ 0,02 a US$ 0,04 por imagem.
- **Para ligar:** criar `ANTHROPIC_API_KEY` no ambiente da função, hospedar a função e gravar o endereço dela (https) no Vault como `MIRROR_ASSIST_URL`. O projeto Supabase está sem vaga para funções novas, então é preciso liberar uma ou usar outra hospedagem. Para desligar, apagar o segredo.

## Comandos pelo computador (variante interna)

Existe para validar o controle, não para distribuir. Usa o serviço de acessibilidade do Android, e há dois impedimentos:

- O Play Protect [bloqueia a instalação fora da loja](https://developers.google.com/android/play-protect/warning-dev-guidance) de aplicativos com esse serviço, [inclusive no Brasil](https://tecnoblog.net/noticias/android-ganha-protecao-contra-sideloading-no-brasil-para-evitar-golpes/).
- A [política da Google Play](https://support.google.com/googleplay/android-developer/answer/10964491) proíbe usar esse serviço para ações decididas por inteligência artificial e exige declaração e revisão para os demais usos.

Como funciona:

- Comandos possíveis: toque, deslize, texto comum, Voltar, Início e Recentes. Não há shell nem outro tipo.
- Cada comando leva sessão, autorização, número de sequência, validade de 3 segundos e orientação da tela. O celular responde a cada um, e a página mostra a resposta.
- Repetido, atrasado, malformado ou mirado antes de a tela girar é recusado. Retirar a autorização cancela a fila.
- Senhas, pagamentos, envios, exclusões, assinaturas, bancos, configurações do Android e o próprio aplicativo ficam bloqueados: só com o dedo da pessoa, no celular. É uma lista de nomes, não uma garantia: um aplicativo pode desenhar um botão sem dizer ao Android o que ele faz.
- O Claude não tem caminho para enviar comandos.

## Colocar no ar

Os passos 1 e 2 foram feitos em 26/12/2026. A ordem importa: sem a migração, a página avisa que o espelhamento ainda não foi ativado no servidor.

1. **Banco oficial:** aplicar `supabase/migrations/20261224200000_phone_mirror.sql`. Só acrescenta duas tabelas e as funções; pode ser reaplicada.
2. **Site e APK:** publicar pela `main`. O APK fica em `public/app/espelho-planta-y-raiz.apk`, e `public/.well-known/assetlinks.json` precisa ter a impressão digital do certificado que o assinou.
3. **TURN:** `infra/turn/README.md`. Sem ele, a transmissão funciona no mesmo Wi-Fi e em parte das redes diferentes.
4. **Claude:** só depois de definir conta e custo, como descrito acima.

Atenção ao enviar para a `main`: mudanças em `supabase/functions/**` ou `supabase/migrations/**` disparam `deploy-supabase.yml`, que tenta reimplantar todas as funções e grava `JITSI_DOMAIN="meet.jit.si"`. Esse fluxo não aplica migrações. Para não dispará-lo, ponha `[skip ci]` na mensagem do último commit enviado. Em 26/12/2026 nenhum fluxo do GitHub chega a rodar, porque a conta está bloqueada por uma pendência de cobrança; quando ela for resolvida, este aviso volta a valer.

## Compilar o aplicativo

Em `apps/espelho-android`, com JDK 17 e Android SDK 36 (build-tools 36.1.0):

```bash
./gradlew :app:testEspelhoDebugUnitTest :app:testControleDebugUnitTest :app:lintEspelhoRelease
./gradlew -PsigningFile=/caminho/fora/do/repositorio.properties :app:assembleEspelhoRelease
```

O arquivo de assinatura tem `storeFile`, `storePassword`, `keyAlias` e `keyPassword`. Ele e a chave ficam fora do repositório e precisam de cópia de segurança: sem a mesma chave, o Android não atualiza o aplicativo já instalado. Endereço e chave pública do Supabase vêm de `src/integrations/supabase/client.ts`.

Aumente `versionCode` a cada APK publicado.

## Instalar o APK de teste

1. No Android (8 ou mais novo), abra o arquivo `espelho-planta-y-raiz.apk`, baixado pela página do celular ou copiado para o aparelho.
2. Se o Android pedir, libere a instalação para o navegador ou gerenciador de arquivos usado. O Play Protect pode avisar que não conhece o desenvolvedor.
3. No computador, abra o espelhamento e leia o QR com a câmera do celular.

Por cabo, com depuração USB: `adb install -r espelho-planta-y-raiz.apk`.

Desde 30/09/2026 o Google exige, no Brasil, [desenvolvedor verificado](https://developer.android.com/developer-verification) nos aplicativos instalados por lojas participantes, e prevê estender a regra a todos os aplicativos em 2027. Antes de distribuir para muitas pessoas, registre a conta de desenvolvedor e o certificado.

## Testes

Tudo roda fora da produção: as funções SQL de verdade num PostgreSQL local, a página compilada no Chrome e o aplicativo num emulador ou aparelho ligado por cabo. O preparo está no começo de cada arquivo de `supabase/tests/phone-mirror`.

Resultados de 24/12/2026:

| Grupo | Onde | Resultado |
|---|---|---|
| Servidor: pareamento, sinalização e consentimento | `pairing`, `signaling`, `assist` | 24 de 24 |
| Ponte do Claude, com a API simulada | `bridge` | 4 de 4 |
| Página no Chrome, com celular simulado | `browser` | 11 de 11 |
| TURN de verdade (coturn 4.19.2) | `turn` | 4 de 4 |
| Regras da página | `src/lib/*mirror*.test.ts` | 40 de 40 |
| Regras do aplicativo, nas duas variantes | `apps/espelho-android/app/src/test*` | 71 de 71 |

Cenários com o aplicativo transmitindo a tela real do emulador (`android` e `android-control`):

| Cenário | Android 8 | Android 14 | Android 16 |
|---|---|---|---|
| QR, autorização, tela real, giro, “Encerrar” na notificação e QR antigo recusado | passou | passou | passou |
| Recusar na janela do Android | passou | passou | passou |
| Encerrar no computador; trocar de computador | passou | passou | passou |
| Sair da conta no computador | passou | passou | passou |
| Apagar a tela do celular | passou | passou | passou |
| Ligar e desligar a chave do Claude | passou | passou | passou |
| Ficar sem rede | passou | passou | passou |
| Negar as notificações | não se aplica | passou | passou |
| Tela com campo de senha fica preta | não se aplica | não se aplica | passou |
| Vídeo só pelo TURN | não rodado | passou | não rodado |
| Comandos, giro e revogação (variante interna) | passou | passou | passou |

A imagem da página foi comparada com a foto que o próprio Android tira da tela: a diferença média ficou entre 1,4 e 6,6 numa escala de 255, efeito da compressão do vídeo.

Fotos sem dados pessoais: [QR na janela](evidencias-espelhamento/1-qr-na-janela.webp), [autorização do Android](evidencias-espelhamento/2-autorizacao-do-android.webp), [tela em pé](evidencias-espelhamento/3-tela-real-em-pe.webp), [tela deitada](evidencias-espelhamento/4-tela-real-deitada.webp) e [“Encerrar” na notificação](evidencias-espelhamento/5-encerrar-na-notificacao.webp).

### Falta fazer num aparelho físico

Com o site publicado, num Android de verdade:

1. Ler o QR com a câmera, instalar o aplicativo e voltar pelo botão “Abrir no aplicativo”.
2. Autorizar, abrir um aplicativo sem dados pessoais e conferir a tela na janela do computador.
3. Girar o aparelho.
4. Encerrar pelo celular e, noutra vez, pelo computador. Recusar a autorização. Ler de novo um QR já usado.
5. Com o TURN instalado, repetir com o celular em 4G/5G e o computador em outra rede.

Os testes automáticos também rodam num aparelho ligado por cabo com depuração USB; `MIRROR_TEST_SERIAL` escolhe qual.

## Limites

- **Homologação física pendente.** Nenhum celular de verdade foi testado, nem uma rede 4G/5G de operadora.
- **Redes diferentes dependem do TURN**, ainda não instalado. Ele atende na porta 3478; uma rede que só libere a 443 continua de fora.
- **Telas protegidas aparecem pretas no computador.** São os aplicativos de banco e outros que pedem isso ao Android. [Do Android 15 em diante](https://developer.android.com/about/versions/15/behavior-changes-all), o próprio sistema esconde também a tela com campo de senha, o aplicativo que acabou de avisar de um código de verificação e o conteúdo das notificações. O projeto não tenta contornar isso.
- **A transmissão termina quando a tela do celular apaga.** A opção “Manter a tela acesa” evita que ela apague sozinha.
- **Sem som.** A imagem vai com até 1280 pontos no lado maior e 20 quadros por segundo.
- **Claude nunca testado com a API real**, por falta de conta definida. Ele só orienta.
- **Comandos só na variante interna**, que não pode ser distribuída.
- **APK de teste:** assinado com chave própria e fora de loja.
- **Só Android 8 ou mais novo.** iPhone fica de fora.

## Mapa do código

| Onde | O quê |
|---|---|
| `supabase/migrations/20261224200000_phone_mirror.sql` | Pareamento, sinalização, consentimento, credencial TURN e permissões |
| `src/pages/Espelhamento.tsx`, `src/lib/phone-mirror.ts` | Página do computador, página do celular e a sessão no navegador |
| `src/lib/mirror-control.ts`, `src/hooks/useCommanding.ts`, `src/components/doctor/MirrorControl.tsx` | Comandos na página |
| `src/lib/mirror-assist.ts`, `src/components/doctor/MirrorAssist.tsx` | Orientação do Claude na página |
| `supabase/functions/mirror-assist`, `supabase/functions/_shared/mirror-assist.ts` | Ponte com a API da Anthropic |
| `apps/espelho-android/app/src/main` | Aplicativo: sessão (`MirrorCore`), captura e WebRTC (`ScreenPeer`), serviço e notificação (`MirrorService`), telas (`MainActivity`) |
| `apps/espelho-android/app/src/controle` | Comandos, só na variante interna |
| `apps/espelho-android/alvo` | Tela colorida sem dados pessoais, usada nos testes |
| `infra/turn` | Servidor TURN |
| `supabase/tests/phone-mirror` | Testes de servidor, navegador, Android e TURN |
