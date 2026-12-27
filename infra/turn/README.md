# TURN próprio: espelhamento do celular entre redes diferentes

O vídeo do espelhamento vai direto do celular para o computador quando as duas redes permitem. Em parte das redes (4G/5G, hospitais, hotéis, empresas) esse caminho direto não existe, e sem TURN a transmissão nem começa. Este serviço (coturn) retransmite o vídeo só nesses casos. O vídeo passa cifrado de ponta a ponta: o TURN não consegue abri-lo.

**Estado em 27/12/2026: instalado na VPS, em `/opt/turn`, e ligado no banco oficial.** Falta a prova real, com o celular em 4G/5G. Sem os dois segredos abaixo, o espelhamento usa apenas STUN.

## Custo

Roda na VPS já contratada, sem mensalidade nem cobrança por minuto. Consome a banda da VPS só quando não há caminho direto: até 2,5 Mbit/s por transmissão, cerca de 1,1 GB por hora entrando e o mesmo saindo. Os limites estão em `turnserver.conf.modelo`: 4 Mbit/s por conexão e 100 Mbit/s no total.

## Instalação (na VPS, por SSH)

```bash
mkdir -p /opt/turn && git -C /opt/plantayraiz fetch origin main && git -C /opt/plantayraiz archive origin/main infra/turn | tar -x -C /opt/turn --strip-components=2 && cd /opt/turn
./preparar.sh 179.236.244.168   # cria o segredo na primeira vez e não o mostra
docker compose up -d
docker compose logs --tail 20
```

Abrir no `ufw` da VPS e no firewall do painel da Hostinger:

| Porta | Protocolo | Uso |
|---|---|---|
| 3478 | UDP e TCP | entrada do TURN |
| 20000 a 20199 | UDP | retransmissão do vídeo |

As regras estão no `ufw` com o comentário “TURN espelhamento”. O Jitsi usa UDP 10000 e o Traefik, 80 e 443. Antes de instalar em outro servidor, conferir as portas em uso: `ss -lntup`.

## Ligar na plataforma (Supabase → Vault do banco oficial)

| Segredo | Valor |
|---|---|
| `MIRROR_TURN_SECRET` | o conteúdo de `/opt/turn/segredo` |
| `MIRROR_TURN_URLS` | `turn:179.236.244.168:3478?transport=udp,turn:179.236.244.168:3478?transport=tcp` |

Na instalação de 27/12/2026 o caminho foi o inverso: o segredo nasceu dentro do banco e chegou cifrado à VPS, sem ser mostrado.

Vale a partir do próximo QR Code, sem publicar o site nem o aplicativo. O segredo nunca vai para chat, commit ou registro. O site e o aplicativo recebem só uma credencial temporária por sessão, que vence em até 60 minutos (função `_phone_mirror_ice`).

## Verificação

Do computador que tem o repositório, com o ambiente descrito em `docs/ESPELHAMENTO_ANDROID.md`, sem mostrar o segredo:

```bash
cd supabase/tests/phone-mirror
MIRROR_TEST_TURN_SECRET="$(ssh root@179.236.244.168 cat /opt/turn/segredo)" MIRROR_TEST_TURN_HOST=179.236.244.168 node --test turn.test.mjs
```

O teste confirma quatro coisas: o vídeo chega só pelo TURN em UDP; o mesmo em TCP; credencial vencida ou falsa é recusada; ninguém alcança as redes internas da VPS por ele. Depois, falta a prova real: celular no 4G/5G e computador em outra rede.

## Reverter

Apagar os dois segredos do Vault: a próxima sessão volta a usar só STUN. Na VPS, `docker compose down` em `/opt/turn` e fechar as portas.

## Atualizar o coturn

A versão fica presa pelo digest no `docker-compose.yml`. Acompanhar os [avisos de segurança](https://github.com/coturn/coturn/security/advisories) e trocar versão e digest juntos.

## O que já foi conferido

- Imagem oficial 4.19.2, com o digest confirmado no registro do Docker Hub.
- Esta configuração rodando nesse coturn, em um emulador, com só a porta 3478 aberta. Os quatro testes acima passaram.
- A tela real do aplicativo Android (emulador) chegando ao navegador apenas pelo TURN.
- Em 27/12/2026, os quatro testes contra a VPS, de um computador em outra rede.

## Limite

Só atende na porta 3478. Uma rede que bloqueie tudo menos a 443 continua sem conexão: a 443 da VPS é do Traefik, e usá-la exigiria outro endereço IP ou mudança no Traefik.
