# Espelhamento do Android no consultório

Para quem mantém a plataforma. O médico clica em “Abrir espelhamento”, escaneia o QR Code com o aplicativo Planta y Raiz do Android e autoriza no aparelho. A tela real do celular aparece ao vivo na janela quadrada de `/espelhamento`.

O aplicativo é um só, por decisão do proprietário em 26/12/2026: a tela inicial tem “Abrir a plataforma” e “Escanear QR Code”. A plataforma abre em tela cheia pelo navegador do celular ([Trusted Web Activity](https://developer.chrome.com/docs/android/trusted-web-activity)): é o mesmo site e o mesmo login, e mudanças no site aparecem nele sem gerar outro APK.

## Situação em 29/12/2026

Atualize esta tabela a cada publicação.

| Parte | Estado |
|---|---|
| Versão 2.3: Enfª Brisa trabalhando no celular, modo noite, localização do celular e a chave do mouse explicada no próprio aplicativo | **Pronta e testada fora da produção em 29/12/2026. Espera o OK do proprietário** para o banco, o servidor da Brisa, o site e o celular dele: [Colocar no ar](#colocar-no-ar). Inclui tudo da 2.2, que não chegou a ser publicada |
| Banco oficial | Migração `20261224200000_phone_mirror.sql` **aplicada em 26/12/2026**. O Supabase a registrou como `20261226201108`. **Falta aplicar** `20261227220000_phone_mirror_reconnect.sql`, `20261228120000_brisa_no_celular.sql` e `20261229120000_phone_locate.sql` |
| Site oficial | **Publicado em 26/12/2026** pela `main`, no lugar da versão com câmera. Em 27/12/2026 ganhou a tela cheia e o uso do celular pelo mouse, pelo teclado e por um agente no navegador. **Ainda não tem a 2.3** |
| APK | No ar, a versão 2 (`2.0.0-teste.1`), assinada com chave própria. Baixa-se em `plantayraiz.com.br/download`; o arquivo é `/app/planta-y-raiz.apk`. Não está em nenhuma loja. A versão 6 (`2.3.0-teste.1`) entra no lugar dela junto com o site |
| TURN (redes diferentes) | **Instalado na VPS em 27/12/2026** e ligado no banco oficial, sem custo novo. Falta a prova com o celular em 4G/5G |
| Enfª Brisa no celular | **Desligada no servidor.** Nenhum teste usou ainda o Gemini de verdade: as respostas dele foram simuladas. Veja [Enfª Brisa no celular](#enfª-brisa-no-celular) |
| Localização do celular | Pronta, com os testes abaixo. **Nunca usada num celular de verdade.** Só funciona depois da migração. Veja [Localização do celular](#localização-do-celular) |
| Orientação do Claude dentro da página | **Desligada**: falta definir conta, custo e hospedagem da ponte |
| Comandos pelo computador | Versão própria do aplicativo, que só se instala pela depuração do Android, por cabo ou Wi-Fi. **Nunca pôr no site**. A `2.1.0-comandos` está **em uso no celular do proprietário desde 27/12/2026**; a `2.3.0-comandos` está assinada, à espera de o celular aparecer na rede para instalar |
| Extensão do Claude usando o celular | Página pronta em 27/12/2026. **Falta provar** com a extensão e um celular de verdade |
| Aparelho físico | **A tela real de um Android 16 (Xiaomi/POCO) apareceu ao vivo na janela em 27/12/2026**, com o Chrome no Windows. À noite, o proprietário abriu e usou aplicativos dele pelo mouse do computador. O resto do roteiro físico, mais abaixo, está pendente |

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
- Duração máxima de 60 minutos, ou de 10 horas depois de a pessoa ligar o modo noite, que exige a autorização da Brisa no celular. Com um celular pareado, dois minutos e meio sem notícia de um dos lados encerram a sessão; sem ninguém ter lido o QR, trinta segundos. Até a migração `20261227220000` ser aplicada, valem trinta segundos nos dois casos.
- Mensagens de conexão: só os tipos permitidos a cada lado, formato conferido, até 64 KB e 200 por lado. São apagadas no fim.
- Até 40 sessões por hora por conta.

No celular, o código sai do endereço da página antes que as ferramentas de medição do site carreguem.

## Quem autoriza o quê

| O quê | Quem autoriza | Como retirar |
|---|---|---|
| Ver a tela | A pessoa, na janela do Android, a cada transmissão | “Encerrar” no aplicativo, na notificação ou no computador |
| A Enfª Brisa ver a tela e, com os comandos ligados, mexer no celular | A pessoa, no botão “É igual. Sim, aceito tudo” ou na chave “Usar a Enfª Brisa” do aplicativo | A mesma chave, com efeito na hora. “Parar”, o mouse ou o teclado da página também param o trabalho dela |
| Enviar uma imagem ao Claude | A pessoa, numa chave própria do aplicativo, que começa desligada | A mesma chave, com efeito na hora |
| Comandar pelo computador (versão por cabo) | A pessoa, no serviço das configurações do Android, uma vez, e depois em cada transmissão: no botão “O número é igual: permitir tela e mouse” ou na chave do aplicativo | O serviço ou a chave, com efeito na hora. A página também tem uma chave para desligar |
| Ver onde o celular está, também depois do espelhamento | A pessoa, em “Localização deste celular”, no aplicativo, com a tela espelhada, e a permissão do Android. Não entra no “aceito tudo” | “Desligar a localização”, no aplicativo, ou “Tirar este celular”, na página |
| Enviar, ligar, excluir, bloquear ou sair de grupo por comando | A pessoa, na pergunta que a página abre com o aplicativo, o contato e o texto. Se preferir, uma opção do aplicativo passa a pergunta para o celular, e só o dedo dela responde | “Cancelar”, Esc ou qualquer outro comando. No celular, “Não” ou 30 segundos sem resposta |

Ler o QR ou desbloquear o celular não autoriza nada.

O aplicativo distribuído usa internet, estado da rede, notificação, serviço em primeiro plano para captura e câmera. A câmera serve apenas para ler o QR Code: a imagem não é gravada nem enviada, e ela desliga assim que o código é lido. Durante a transmissão, mantém a tela acesa, a menos que a pessoa desmarque essa opção. Só pede a localização, os passos e avisar quando o celular liga a quem liga a [localização do celular](#localização-do-celular). Não pede microfone, contatos, arquivos nem acessibilidade. Nas consultas, quem pede câmera e microfone é o navegador, como sempre foi no site.

## O que encerra a transmissão

- “Encerrar” em qualquer um dos lados, ou fechar o aplicativo na lista de recentes.
- Fechar a página, sair da conta, trocar de usuário ou gerar outro QR.
- Apagar ou bloquear a tela do celular, ou o Android retirar a captura. A página diz “Tela do celular bloqueada” quando foi esse o motivo.
- Chegar a 60 minutos, ou a 10 horas no modo noite.
- Ficar 2 minutos sem rede, ou 25 segundos com rede e sem imagem nova. Se a rede volta antes disso, a mesma transmissão continua, sem outro QR Code.

A captura para primeiro; em seguida o outro lado e o servidor recebem o motivo. Para transmitir de novo é preciso ler outro QR e autorizar outra vez no Android.

## Enfª Brisa no celular

A Brisa conversa num painel da página e trabalha no celular espelhado: a pessoa pede, ela olha a tela, abre aplicativos, toca e escreve. Com o aplicativo do site, que só mostra a tela, ela vê e explica, sem tocar em nada.

- **Destino das imagens:** o Gemini, do Google, na conta paga da Planta y Raiz, passando pela rota `/ai-gateway/brisa-celular`. A cada passo vai a conversa com as últimas imagens da tela. A função não grava imagem, pedido nem resposta: só modelo, tokens e custo. O Google [guarda por tempo limitado para detectar abuso](https://ai.google.dev/gemini-api/terms) e, na conta paga, não usa para melhorar os produtos dele.
- **Antes de cada imagem o celular confere a tela.** Campos de senha e códigos são pintados de preto na página, antes de a imagem sair do computador. Telas de banco, carteira, configurações, governo, cofres de senha e prontuário não viram imagem. Se não der para conferir, nada vai. É uma ajuda, não uma garantia: só se reconhece o que o aplicativo conta ao Android.
- **O que ela não faz sozinha:** enviar, publicar, ligar, excluir e bloquear abrem a mesma pergunta do mouse, e só a pessoa responde. Ela não dá diagnóstico, conduta nem receita, e segue as regras de publicidade do CFM (Resolução 2.336/2023) nas instruções.
- **Consumo pré-pago:** crédito por Pix. O preço é o custo do Google em dólar × cotação do Banco Central × (1 + imposto) × 1,10 ÷ (1 − 0,99% do Pix). Os 10% são ganho antes dos impostos da empresa: confirmar com a contabilidade. Se o Gemini não responde, nada é cobrado; uma resposta que ele corta no meio custa o que ele usou.
- **Mensagem de quem está passando mal:** ela não responde, nem como rascunho, e diz de quem é, para a pessoa ler. Ela não avalia se é grave, e a página avisa isso antes do modo noite.
- **Alarme de saúde (pronto e desligado):** com ele, a Brisa avalia se uma conversa parece grave e toca o alarme no computador e no celular, no volume do despertador, até a pessoa clicar. Pode deixar passar e pode se enganar: não substitui o 192 nem o 188. **Antes de ligar, consultar a Anvisa:** o [guia de 24/12/2026](https://www.gov.br/anvisa/pt-br/centraisdeconteudo/publicacoes/produtos-para-a-saude/manuais/p-r-software.pdf) trata como dispositivo médico o programa que interpreta sintomas ou gera alerta clínico, também em aplicativos de conversa (itens 2.8 e 3.10), e põe informação sobre emergência na classe IV, com registro (Regra 11 da RDC 751/2022). Mostrar o resultado só ao médico não muda isso (item 3.20). Para ligar: `UPDATE public.brisa_credit_settings SET health_alarm = true`.
- **Modo noite:** a pessoa escolhe quanto gastar e vai descansar. A Brisa trabalha quando a imagem do celular muda, e ao menos uma vez por hora: abre as conversas novas e deixa as respostas escritas, sem enviar. As conversas abertas aparecem como lidas. O celular fica na tomada, com a tela acesa, e o computador, ligado. Se a pessoa toca na tela do celular, a Brisa solta na hora e espera cinco minutos sem toques. **Conta de administrador não começa o modo noite:** ela sai sozinha depois de 30 minutos sem uso (`src/lib/account-session.ts`), e a sessão cairia junto. A página avisa e pede uma conta de médico.
- **Para ligar:** `UPDATE public.brisa_credit_settings SET access = 'admins'`, e depois `'all'`. Nasce `'off'`, e aplicar a migração não liga nada nem cobra ninguém. Para desligar, volte a `'off'`.
- **Falta provar com o Gemini de verdade:** o uso das ferramentas de tela sem guardar a conversa no Google, os nomes de teclas que ele manda e o custo real de uma tarefa.

## Localização do celular

Pedido do proprietário em 28/12/2026: achar o celular pelo computador em caso de perda ou furto, com o trajeto, os passos e os andares. Fica no botão “Localização”, no alto de `/espelhamento`, e vale para as duas versões do aplicativo.

- **Quem liga:** a pessoa com o celular na mão, com a tela espelhada. É o espelhamento que prova de qual conta o celular é. Depois a localização continua sozinha, com um aviso fixo na barra do Android.
- **Quem vê:** só a conta que espelhou aquele celular. Administradores não veem os dos outros. Até 5 celulares por conta.
- **O que fica no servidor:** posição, margem de erro, bateria, passos e andares por 7 dias. Um celular sem notícia por 90 dias é apagado. “Apagar o trajeto” e “Tirar este celular” apagam na hora. O celular guarda uma chave própria, e o banco, só o resumo dela.
- **De quanto em quanto tempo:** a cada 10 segundos nos 5 minutos depois de ligar e sempre que o mapa está aberto; fora disso, a cada 3 minutos. Quem abre o mapa mais tarde espera a notícia seguinte, porque é nela que o celular fica sabendo. Parado há horas, o Android segura as notícias por até uns 10 minutos.
- **Tocar o celular:** o pedido vale 15 minutos e chega com a próxima notícia. Toca no volume do despertador, mesmo no silencioso.
- **Passos e andares:** vêm dos sensores do aparelho. Andares só com barômetro, que poucos celulares têm; sem ele, a página diz isso.
- **O que a interrompe:** celular desligado, sem internet ou reiniciado. Depois de reiniciar, o Android só devolve a posição quando a pessoa abre o aplicativo: um aviso pede esse toque. O HyperOS e a MIUI também param o serviço sem “Início automático” e “Sem restrições” de bateria: o aplicativo leva aos ajustes.
- **Para furto, não basta.** O [Localizador do Google](https://www.google.com/android/find) funciona sem depender do aplicativo, bloqueia e apaga o aparelho. A página e o aplicativo indicam esse caminho.
- **Mapa:** as ruas vêm da Esri, sem chave nem custo. O computador pede a ela os pedaços de mapa em volta do celular, então ela fica sabendo a região, mas não de quem é.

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

Para oferecê-la aos médicos sem cabo, o caminho é a Google Play. Conferido em 29/12/2026 na documentação do Google:

- Aplicativo de saúde exige [conta de organização](https://support.google.com/googleplay/android-developer/answer/13634885), com número D-U-N-S, que é gratuito e pode levar até 30 dias.
- O [teste interno](https://support.google.com/googleplay/android-developer/answer/9845334) atende até 100 pessoas, instala pela própria loja a partir de um link e pode começar antes de o cadastro do aplicativo estar completo. O Google diz que ele pode ficar fora das revisões de costume, sem garantir.
- O serviço de acessibilidade exige aviso dentro do aplicativo, consentimento, declaração e vídeo. A [política](https://support.google.com/googleplay/android-developer/answer/10964491) proíbe que ele sirva para o aplicativo planejar e executar ações por conta própria: na loja iria o mouse, usado por uma pessoa, e não a Brisa agindo.

Como funciona:

- Comandos possíveis: toque, toque longo, duplo toque, deslize, escrever, apagar a última letra ou palavra, limpar o campo, quebrar a linha, Enter, Voltar, Início, Recentes, Notificações, Bloquear tela e abrir um aplicativo pelo nome. Mais três que não mexem na tela: conferir o que cobrir na imagem, tocar o alarme e avisar do modo noite. Não há shell nem outro tipo.
- **O ícone que o Android deixa sobre a tela** para serviços de acessibilidade abre a Planta y Raiz. Até a `2.1.0-comandos`, tocar nele desligava os comandos sem avisar. Os celulares Xiaomi barram o que um serviço abre até a pessoa permitir janelas em segundo plano: se a tela não vier, aparece um aviso, tocar nele abre, e o botão dele leva aos ajustes.
- **O serviço pode se desligar sozinho:** o Android o retira quando o aplicativo é parado à força, o que alguns fabricantes fazem ao limpar os aplicativos recentes. Ao escanear, o aplicativo percebe e mostra “Ligue o mouse do computador”, com o botão das configurações. Depois de uma atualização, o serviço voltou sozinho: em até 4 segundos no Android 14 e em até 13 no Android 16. No Android 8 não volta, nem com a `2.1.0-comandos` por cima dela mesma: é desse Android.
- Cada comando leva sessão, autorização, número de sequência, validade de 3 segundos e orientação da tela. O celular responde a cada um, e a página mostra a resposta.
- Repetido, atrasado, malformado ou mirado antes de a tela girar é recusado. Retirar a autorização cancela a fila.
- Um aplicativo travado não segura os comandos: Início e Voltar saem na hora, e o toque que ele deixaria esperando mais de 2 segundos é descartado.
- **Enquanto um aplicativo abre**, o Android fica alguns segundos sem janela para conferir. O toque desse intervalo é descartado, a página diz “demorou demais”, e a pessoa clica de novo. A Brisa espera até 6 segundos pela janela antes de olhar.
- **“Faça no celular”:** senhas, códigos de verificação, pagamentos, assinaturas, atos médicos, bancos e carteiras, lojas, desinstalação, permissões e configurações do Android e o próprio aplicativo ficam bloqueados. Com um botão de pagar ou de enviar na tela, a tecla Enter também não passa, porque poderia acioná-lo.
- **Confirmação:** o botão que envia, liga, exclui, bloqueia ou sai de um grupo não é tocado no primeiro clique. O celular manda à página o que está na tela, e ela pergunta “Enviar esta mensagem para Maria?”, com o aplicativo, o contato e o texto. Cada resposta vale para um toque. Se o texto, o contato ou o botão mudar nesse meio-tempo, o celular não toca e pergunta de novo.
- **Registro:** cada pergunta fica anotada só naquele navegador: hora, aplicativo e “enviado” ou “cancelado”. A mensagem e o contato nunca são guardados.
- **Escrever:** a página mostra o texto do campo selecionado; de campo de senha, só “••••”. O texto entra depois do que já existe ou no lugar dele, até 5.000 letras de uma vez. A dica que um campo vazio mostra, como “Mensagem”, não conta como texto: era ela que fazia “Olá” virar “MensagemOlá”.
- **Atalhos:** Esc volta e Home vai ao início. Enter só confirma dentro da pergunta. Em tela cheia, o Chrome e o Edge deixam o Esc para a página, e segurá-lo sai dela.
- **Atraso:** o canto da imagem mostra a demora em milissegundos e a qualidade. Conta a rede e a espera do vídeo no computador, e não o tempo que o celular leva para capturar.
- Dois cliques abrem um aplicativo ou uma conversa uma vez só. O primeiro clique já é o toque; o segundo é ignorado na tela inicial e onde o primeiro já mudou o que havia ali.
- Durante a transmissão, o serviço também segura a tela acesa, por uma janela invisível de um ponto. É uma reserva para celulares que ignoram o pedido comum do aplicativo.
- É uma lista de nomes (`Sensitive.kt`), não uma garantia: um aplicativo pode desenhar um botão sem dizer ao Android o que ele faz.

Instalar e ligar, com o celular do proprietário:

1. No celular, ligar a depuração USB ou, do Android 11 em diante, a depuração por Wi-Fi. Em aparelhos Xiaomi/POCO, também “Instalar via USB”. Um cabo que só carrega não serve para instalar.
2. Por Wi-Fi, na mesma rede: no celular, “Parear dispositivo com código de pareamento”; no computador, `adb mdns services` mostra o endereço `_adb-tls-pairing`, e `adb pair <endereço> <os 6 números>` pareia. O QR Code dessa tela confunde: lido pela câmera comum, não pareia.
3. `adb install -r <app-controle-release.apk>`.
4. Se a primeira instalação veio pelo navegador, o Android trava o serviço como “configuração restrita”. A pessoa toca no serviço em Acessibilidade → Apps baixados, vê o bloqueio, abre as informações do aplicativo e toca em “Permitir configurações restritas”. Só ela libera e só ela liga o serviço: não usar o `adb` para isso.
5. Tocar em “Escanear QR Code”. Na primeira vez, o aplicativo mostra “Ligue o mouse do computador”, e “Abrir as configurações” leva ao serviço “Planta y Raiz: comandos do computador”. Ligado o serviço, o aplicativo volta sozinho e abre o leitor.
6. Daí em diante, basta um toque por transmissão: “O número é igual: permitir tela e mouse” ou, com a Brisa ligada no servidor, “É igual. Sim, aceito tudo”. Quem escolhe “Só mostrar a tela” ainda pode ligar o mouse depois, na chave “Permitir que o computador toque nesta tela”.

Alguns bancos recusam abrir enquanto há depuração ou um serviço desse tipo ligado. Os dois podem ser desligados depois do uso.

### Um agente usando o celular

Por decisão do proprietário em 27/12/2026, um agente pode trabalhar no celular espelhado quando a pessoa pedir. O caminho é a [extensão do Claude para o Chrome](https://claude.com/claude-in-chrome), aberta na aba do espelhamento: ela [vê a aba por imagens e usa o mouse e o teclado](https://support.claude.com/en/articles/12902446-claude-in-chrome-permissions-guide), como a pessoa. Não há ponte nem custo da plataforma: vale a conta do Claude de quem usa.

- **Como usar:** com os comandos ligados, clicar em “Copiar instruções”, colar na extensão e escrever a tarefa.
- **O que vai para a Anthropic:** imagens da aba, com a tela do celular dentro. Conversa de paciente é dado de saúde: não deixar na tela.
- **Nem o celular nem a página distinguem o agente da pessoa.** A extensão clica como o mouse, então ela conseguiria confirmar um envio sozinha. As instruções copiadas mandam o agente nunca responder às perguntas, mas isso é um pedido, não uma trava. A garantia é a opção “Confirmar com o meu dedo, neste celular”, no aplicativo: ligue-a antes de deixar um agente trabalhando sem ninguém olhando.
- **WhatsApp:** os termos proíbem [mensagem automática ou em massa](https://faq.whatsapp.com/5957850900902049) e [coleta de contatos](https://faq.whatsapp.com/434518851968943), e o número pode ser bloqueado. Uma conversa por vez, com a pessoa conferindo.
- **Distribuição:** a política da Google Play proíbe esse serviço para ações decididas por inteligência artificial. Este uso fica restrito ao aparelho do proprietário.

## Colocar no ar

**A versão 2.3 espera o OK do proprietário**, nesta ordem:

1. Aplicar no banco oficial `supabase/migrations/20261227220000_phone_mirror_reconnect.sql`, `20261228120000_brisa_no_celular.sql` e `20261229120000_phone_locate.sql`. A primeira troca o corpo de uma função. A segunda cria as tabelas de crédito e troca funções do espelhamento; a Brisa nasce desligada. A terceira só acrescenta as tabelas e funções da localização. O site e os aplicativos de hoje continuam funcionando com elas.
2. Reimplantar a função `ai-gateway`, que ganha a rota da Brisa. Antes, comparar a versão no ar com a do repositório.
3. Publicar o site com o APK 6, pela `main`. A página nova ainda entende a `2.1.0-comandos`, e o aplicativo da versão 2 continua transmitindo.
4. Instalar a `2.3.0-comandos` no celular do proprietário, por Wi-Fi.
5. Ligar a Brisa só para administradores, com pouco crédito, e fazer a primeira prova com o Gemini de verdade. Depois, para todos. O alarme de saúde fica desligado até a consulta à Anvisa.

Para testar no celular antes de publicar, o passo 4 vem primeiro, com a página nova servida só no computador: `dist/` em `localhost`, trocando em `Espelhamento-*.js` o endereço do QR Code pelo oficial, o único que o aplicativo aceita. O login e o banco são os de sempre. Até a migração, o Wi-Fi só pode cair por 30 segundos. Com a página que está no ar hoje, a `2.3.0-comandos` abre aplicativos, rola e escreve, mas as perguntas de confirmação não são aceitas.

A primeira publicação seguiu os passos abaixo: 1 e 2 em 26/12/2026 e 3 em 27/12/2026. A ordem importa: sem a migração, a página avisa que o espelhamento ainda não foi ativado no servidor.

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

Resultados de 29/12/2026 com a versão 2.3, menos onde está dito. Nenhum deles usou o Gemini, o Mercado Pago nem a extensão do Claude: as respostas dos dois primeiros são simuladas, e os testes da página dão cliques e teclas pelo mesmo mecanismo do Chrome que a extensão usa.

| Grupo | Onde | Resultado |
|---|---|---|
| Servidor: pareamento, sinalização e consentimento | `pairing`, `signaling`, `assist` | 24 de 24 |
| Servidor: Brisa e localização | `brisa`, `locate` | 32 de 32 |
| Pontes do Gemini e do Claude, com as respostas simuladas | `brisa-bridge`, `bridge` | 17 de 17 |
| Página no Chrome, com celular simulado | `browser`, `brisa-page`, `locate-page` | 38 de 38 |
| A mesma página com o banco oficial como está hoje, sem as migrações novas | `browser`, com `MIRROR_TEST_MIGRATIONS=1` | 20 de 20 |
| TURN de verdade (coturn 4.19.2) | `turn` | 4 de 4 contra a VPS, antes da 2.2, que não mexe nele |
| Regras da página | `src/lib`: `*mirror*`, `*brisa*`, `phone-locate`, `android-app` | 104 de 104 |
| Regras do aplicativo, nas duas versões | `apps/espelho-android/app/src/test*` | 156 de 156 |

Cenários com o aplicativo transmitindo a tela real do emulador (`android-scan`, `android`, `android-control`, `android-brisa` e `android-locate`). Nos do leitor, a câmera do emulador filma o QR Code num cartaz de uma sala virtual. Nos da localização, a posição é de mentira:

| Cenário | Android 8, com a 2.3 | Android 14, só os comandos com a 2.3 | Android 16, com a 2.3 |
|---|---|---|---|
| Abrir o aplicativo, escanear, conferir o número e ver a tela real, sem ela apagar | passou | passou | passou, com a 2.2 |
| Negar a câmera, ver a explicação e permitir depois | passou | passou | passou, com a 2.2 |
| Abrir o endereço do QR com a plataforma aberta, sem fechá-la | passou | passou | passou, com a 2.2 |
| QR, autorização, tela real, giro, “Encerrar” na notificação e QR antigo recusado | passou | passou | passou |
| Recusar na janela do Android | passou | passou | passou |
| Encerrar no computador; trocar de computador | passou | passou | passou |
| Sair da conta no computador | passou | passou | passou |
| Apagar a tela do celular | passou | passou | passou |
| Ligar e desligar a chave do Claude | passou | passou | passou |
| Wi-Fi cai por 40 segundos e volta: a mesma transmissão continua, sem outro QR | passou | não rodado | passou |
| Mais de 2 minutos sem rede: os dois lados encerram sozinhos | passou | passou, com o limite antigo | passou |
| Negar as notificações | não se aplica | passou | passou |
| Tela com campo de senha fica preta | não se aplica | não se aplica | passou |
| Vídeo só pelo TURN | não rodado | passou em 24/12 | não rodado |
| Comandos: toque, deslize, texto, bloqueio de senha e de pagamento, aplicativo travado | passou | passou | passou |
| Comandos: giro, chave desligada, serviço retirado e tela acesa | passou | passou | passou |
| Comandos: dois cliques na lista de aplicativos e dentro de um deles, e um clique enquanto ele ainda abre | passou, sem o que demora a abrir | passou, sem o que demora a abrir | passou, sem o que demora a abrir |
| Comandos: conversa com dica no campo, edição do texto e envio e ligação só depois da confirmação na página | passou | passou | passou |
| Comandos: a opção de confirmar com o dedo, no celular | passou | passou | passou |
| Comandos: lista de 300 mensagens com rodinha e arrasto, toque longo, duplo toque, avisos e recentes | passou | passou | passou |
| Comandos: bloquear a tela, com “Tela do celular bloqueada” na página | não existe antes do Android 9: a página avisa | passou | passou |
| Comandos: teclado do computador | passou, sem o Enter | passou | passou |
| Comandos: um toque só permite tela e mouse | passou | passou | passou |
| Comandos: antes de escanear, ensina a ligar o serviço e volta sozinho com o leitor aberto | passou | passou | passou |
| Comandos: o ícone que o Android deixa sobre a tela abre a plataforma e não desliga os comandos | só existe do Android 11 em diante | não rodado | passou, sem o aviso reserva |
| Comandos: depois de atualizar da 2.1 para a 2.3, o serviço volta sozinho | não: o Android 8 não o religa. Desligar e ligar a chave resolve, e o aplicativo explica | passou | passou |
| Brisa: um toque só aceita tudo; ela abre pelo nome um aplicativo que demora, toca e escreve | passou, sem o que demora a abrir | não rodado | passou, sem o que demora a abrir |
| Brisa: senha coberta, configurações não vão, e mensagem grave toca o alarme do celular (com o alarme de saúde ligado só no teste) | passou | não rodado | passou |
| Brisa: modo noite, com o aviso no celular, e solta quando a pessoa toca na tela | passou | não rodado | passou |
| Localização: ligar, ver no mapa, seguir sem o espelhamento, tocar, desligar e tirar da conta | passou | não rodado | passou |
| Localização: parada pelo Android ou por uma atualização, avisa e volta com um toque | passou | não rodado | passou |
| Localização: negada, explica e leva aos ajustes | passou | não rodado | passou |

Três partes ainda não passaram inteiras num Android virtual com a versão final, porque ele caiu por falta de memória no computador: o clique enquanto um aplicativo demora a abrir, o aviso reserva do ícone e a escolha que sobrevive ao giro do celular. O código está pronto e os cenários, escritos em `android-control` e `android-brisa`; falta vê-los passar.

A imagem da página foi comparada com a foto que o próprio Android tira da tela: a diferença média ficou entre 1,0 e 3,4 numa escala de 255, efeito da compressão do vídeo.

Os testes acharam um defeito, já corrigido: com um aplicativo travado na frente, os comandos esperavam até 5 segundos e eram descartados. Agora “Início” sai em menos de meio segundo.

Desde a 2.2, o cenário de enviar mensagem falhava às vezes na rodada completa da página. A causa foi provada em 29/12/2026 e não está na página: o Playwright, ao clicar em “Enviar” antes de o botão liberar, rola a página, o que o mouse de uma pessoa não faz, e o clique seguinte caía fora da janela. O teste agora espera o botão, e a rodada completa passou inteira. Num computador sem memória livre, um clique que demora mais de 3 segundos para chegar é descartado, como deve, e o cenário falha: em 29/12/2026, seis cenários da página falharam assim numa rodada e passaram repetidos, um por vez. Numa falha, o teste mostra cada aviso da página e cada clique, com a hora.

Fotos sem dados pessoais, na ordem do uso: [QR na janela](evidencias-espelhamento/1-qr-na-janela.webp), [entrada do aplicativo](evidencias-espelhamento/2-entrada-do-aplicativo.webp), [leitor recusando um QR de outro assunto](evidencias-espelhamento/3-leitor-de-qr-code.webp), [número no celular](evidencias-espelhamento/4-numero-no-celular.webp), [autorização do Android](evidencias-espelhamento/5-autorizacao-do-android.webp), [tela em pé](evidencias-espelhamento/6-tela-real-em-pe.webp), [tela deitada](evidencias-espelhamento/7-tela-real-deitada.webp), [“Encerrar” na notificação](evidencias-espelhamento/8-encerrar-na-notificacao.webp) e [pergunta antes de enviar uma mensagem pelo computador](evidencias-espelhamento/9-comandos-pelo-computador.webp).

### Falta fazer num aparelho físico

Em 27/12/2026, num Android 16 (Xiaomi/POCO), por caminho direto, antes de o TURN existir: aplicativo aberto, QR Code lido, captura autorizada e tela real ao vivo na janela por dois minutos e meio, até o Android encerrar a captura. Isso cobre a parte principal dos passos 1 e 2.

Na noite do mesmo dia, no mesmo aparelho (POCO C75, HyperOS 3), já com a `2.1.0-comandos` instalada por Wi-Fi: serviço liberado e ligado pela pessoa, chave do aplicativo ligada e aplicativos abertos pelo mouse do computador, na janela em tela cheia. Isso cobre o começo do passo 6.

O roteiro completo:

1. Baixar e instalar o aplicativo, abrir, tocar em “Escanear QR Code” e ler o QR do computador. Noutra vez, ler com a câmera comum do celular.
2. Autorizar, abrir um aplicativo sem dados pessoais e conferir a tela na janela do computador.
3. Girar o aparelho.
4. Encerrar pelo celular e, noutra vez, pelo computador. Recusar a autorização. Ler de novo um QR já usado.
5. Repetir com o celular em 4G/5G e o computador em outra rede.
6. Com a `2.3.0-comandos`, no WhatsApp Business: escrever num campo vazio e conferir que a dica não entra junto; apagar, substituir e colar; conferir na pergunta o contato e o texto, cancelar uma vez e enviar outra; rolar uma conversa longa, segurar uma mensagem e puxar as notificações.
7. Desligar o Wi-Fi do celular por meio minuto e ligar de novo. Deixar a transmissão parada por mais de 10 minutos, para ver se a tela continua acesa.
8. Limpar os aplicativos recentes e conferir se o serviço de comandos continua ligado. Tocar no ícone sobre a tela e ver a plataforma abrir.
9. Com a Brisa ligada: abrir um aplicativo pelo nome, escrever sem enviar, deixar uma senha na tela e conferir a parte preta, e passar uma noite com pouco crédito.
10. Ligar a localização, sair de casa com o celular e ver o trajeto e os passos no computador. Pedir para ele tocar no silencioso. Reiniciar o celular e tocar no aviso.
11. Com a extensão do Claude na mesma aba: uma tarefa simples, sem dados pessoais, em modo de aprovação manual.

Os testes automáticos também rodam num aparelho ligado por cabo com depuração USB; `MIRROR_TEST_SERIAL` escolhe qual.

## Limites

- **Homologação física incompleta.** Um celular de verdade já transmitiu, por caminho direto. Falta o resto do roteiro acima, inclusive 4G/5G de operadora.
- **Redes diferentes dependem do TURN**, instalado na VPS. Ele atende na porta 3478; uma rede que só libere a 443 continua de fora. Se os aparelhos não se encontrarem, os dois avisam.
- **Telas protegidas aparecem pretas no computador.** São os aplicativos de banco e outros que pedem isso ao Android. [Do Android 15 em diante](https://developer.android.com/about/versions/15/behavior-changes-all), o próprio sistema esconde também a tela com campo de senha, o aplicativo que acabou de avisar de um código de verificação e o conteúdo das notificações. O projeto não tenta contornar isso.
- **A transmissão termina quando a tela do celular apaga.** A opção “Manter a tela acesa”, que já vem marcada, evita que ela apague sozinha. No Xiaomi do proprietário isso não bastava: o HyperOS solta esse pedido depois de um tempo sem toques, a tela apaga em 60 segundos e o Android encerra a captura. A versão com comandos não sofre disso, porque segura a tela por outro caminho: ficou mais de 14 minutos no ar. No aplicativo do site, a versão 4 repete o pedido a cada 10 segundos, o que ainda **não foi provado num Xiaomi**. Se a tela apagar mesmo assim, aumente o tempo de tela nas configurações do celular.
- **A localização não é rastreador contra furto.** Depende de o celular estar ligado, com internet e com o aplicativo funcionando.
- **Sem som.** A imagem vai com até 1280 pontos no lado maior e 20 quadros por segundo.
- **Claude ainda sem prova real:** nem a orientação dentro da página, por falta de conta definida, nem a extensão usando o celular.
- **Comandos só na versão instalada por cabo**, que não pode ir para o site. Aplicativos que escondem a tela, como os de banco, aparecem pretos e não aceitam comandos. O Enter à distância exige Android 11 ou mais novo; “Bloquear tela”, Android 9.
- **O nome do contato vem do que está escrito no alto da tela.** No WhatsApp, de um lugar próprio dele; nos outros, do primeiro texto. Quando não dá para ler, a pergunta avisa. Confira sempre com a imagem.
- **Arquivos não passam** do computador para o celular nem de volta: só imagem e comandos.
- **APK de teste:** assinado com chave própria e fora de loja.
- **Só Android 8 ou mais novo.** iPhone fica de fora.

## Mapa do código

| Onde | O quê |
|---|---|
| `supabase/migrations/20261224200000_phone_mirror.sql` | Pareamento, sinalização, consentimento, credencial TURN e permissões |
| `supabase/migrations/20261227220000_phone_mirror_reconnect.sql` | Espera de até 2 minutos pela volta da rede |
| `supabase/migrations/20261228120000_brisa_no_celular.sql` | Autorização, crédito e cobrança da Enfª Brisa, e as 10 horas do modo noite |
| `supabase/migrations/20261229120000_phone_locate.sql` | Localização: ligação, notícias, mapa, pedido para tocar e prazos de guarda |
| `supabase/functions/_shared/brisa-celular.ts`, na função `ai-gateway` | Ponte da Brisa com o Gemini, instruções dela, preço e Pix |
| `src/lib/brisa-agent.ts`, `src/hooks/useBrisa.ts`, `src/components/doctor/BrisaPanel.tsx` | O trabalho da Brisa na página: olhar, tocar, escrever e perguntar |
| `src/lib/brisa-night.ts`, `src/lib/alarm.ts`, `src/lib/video-frame.ts` | Modo noite, alarme e a imagem com as partes cobertas |
| `src/lib/phone-locate.ts`, `src/components/doctor/PhoneLocate.tsx` | O mapa |
| `src/pages/Espelhamento.tsx`, `src/lib/phone-mirror.ts` | Página do computador, página do celular e a sessão no navegador |
| `src/lib/mirror-control.ts`, `src/hooks/useCommanding.ts`, `src/components/doctor/MirrorControl.tsx` | Comandos na página, com a pergunta de confirmação |
| `src/lib/mirror-log.ts` | Registro das confirmações, guardado no navegador |
| `src/hooks/useFullScreen.ts`, `src/hooks/useMirrorShortcuts.ts` | Tela cheia e atalhos do teclado |
| `src/lib/mirror-assist.ts`, `src/components/doctor/MirrorAssist.tsx` | Orientação do Claude na página |
| `supabase/functions/mirror-assist`, `supabase/functions/_shared/mirror-assist.ts` | Ponte com a API da Anthropic |
| `apps/espelho-android/app/src/main` | Aplicativo: entrada (`MainActivity`), plataforma (`Platform`), leitor (`ScanActivity`, `QrReader`), telas do espelhamento (`MirrorActivity`), sessão (`MirrorCore`), captura e WebRTC (`ScreenPeer`), serviço e notificação (`MirrorService`); localização (`LocateActivity`, `LocateService`, `Locate`, `Tracker`), passos e andares (`Walk`) e o alarme (`Siren`) |
| `src/lib/android-app.ts`, `src/components/AndroidAppDownload.tsx` | Endereço do APK e o botão de baixar, em todas as páginas |
| `apps/espelho-android/app/src/controle` | Comandos, só na versão instalada por cabo: porteiro (`CommandGate`), execução (`ControlService`), o que é bloqueado ou perguntado (`Sensitive`, `Question`) e a edição de texto (`Draft`) |
| `apps/espelho-android/alvo` | Tela colorida e conversa de mentira, sem dados pessoais, usadas nos testes |
| `infra/turn` | Servidor TURN |
| `supabase/tests/phone-mirror` | Testes de servidor, navegador, Android e TURN |
