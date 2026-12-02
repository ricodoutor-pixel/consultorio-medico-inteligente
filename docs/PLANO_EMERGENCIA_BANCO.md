# Plano de emergência do banco de dados

Atualizado em 02/12/2026.

**Regra principal:** nada troca de banco sozinho. Quem decide usar a reserva é o Dr. Edilson. O projeto B e o Lovable Cloud **nunca** devem ser usados como substitutos, porque isso dividiria prontuários e pagamentos em dois lugares (regra do AGENTS.md).

## O que existe

| Item | Onde | Quando |
|---|---|---|
| Banco oficial | Supabase, projeto `wodtrijccrliolbsvtyk` (São Paulo) | Sempre no ar |
| Backup diário | VPS, `/root/pyr-db-backups/` (14 dias) | 03:30 de Brasília (06:30 UTC) |
| Banco de reserva | VPS, Postgres `pyr-reserva-db`, banco `plantayraiz_reserva` | Restaurado às 04:15 de Brasília (07:15 UTC) |
| Cópias anteriores | `plantayraiz_reserva_AAAAMMDD` | Total de 7 cópias |
| Batimento | VPS, `/opt/pyr-heartbeat/heartbeat.sh` | A cada 6 h; avisa no WhatsApp e em contato@ |

O relatório da última restauração fica em `/opt/pyr-reserva/ultimo-relatorio.txt`. Ele mostra o tempo gasto e a contagem de linhas de cada tabela na reserva e no oficial.

## O que a reserva tem e o que não tem

- **Tem:** todas as tabelas dos esquemas `public`, `auth` e `storage`, com os dados do último backup. Isso inclui pacientes, médicos, consultas, pedidos, pagamentos registrados e prontuários.
- **Não tem:**
  - os dados das últimas horas (no máximo 24 h);
  - os **arquivos** enviados (PDFs, fotos), porque o banco guarda só a referência e os arquivos ficam no Storage do Supabase;
  - os segredos do Vault;
  - as rotinas automáticas (cron).
- **Nunca envia nada:** a reserva não roda rotinas, não manda WhatsApp e não cobra ninguém.

## Se o batimento avisar que o projeto oficial caiu

1. **Não mude nada no site nem nas chaves.**
2. Abra https://status.supabase.com e veja se há incidente em "South America (São Paulo)". Na maioria dos casos o Supabase volta sozinho em minutos.
3. Avise os pacientes pelo WhatsApp, se for preciso. Mensagem pronta:
   > "Estamos com uma instabilidade técnica passageira. Seu atendimento e seus pagamentos estão seguros. Avisaremos assim que tudo voltar."
4. Se passar de 2 horas, ou se houver **perda de dados** no oficial, peça ao técnico os passos abaixo.

## Passos do técnico (com autorização do Dr. Edilson)

Todos os comandos rodam na VPS (`ssh root@179.236.244.168`).

**Consultar um dado na reserva (só leitura):**

```bash
source /opt/pyr-reserva/.env
PGPASSWORD=$POSTGRES_PASSWORD psql "host=127.0.0.1 port=55432 user=postgres dbname=plantayraiz_reserva"
```

**Recuperar linhas apagadas por engano no oficial:**

1. Exporte só as linhas necessárias da reserva com `\copy (select ...) to 'arquivo.csv' csv header`.
2. Confira as linhas com o Dr. Edilson.
3. Importe no oficial **sem sobrescrever** nada: `insert ... on conflict do nothing`.

**Projeto oficial perdido de vez (raro):**

1. Restaure o backup mais recente num projeto Supabase novo:

   ```bash
   pg_restore --no-owner --no-privileges -d "<URL do novo projeto>" <arquivo .dump>
   ```

2. Recadastre os segredos no painel. O Dr. Edilson cola cada um.
3. Republique as funções, uma por vez (veja `docs/ORIENTACAO_ATUAL_AGENTES.md`).
4. Troque o endereço do banco no site.
5. Aponte o webhook do Mercado Pago para o projeto novo.

Isso só acontece com ordem escrita do Dr. Edilson.

## Manutenção

| Tarefa | Comando |
|---|---|
| Testar o batimento e receber o resultado | `/opt/pyr-heartbeat/heartbeat.sh --test` |
| Restaurar a reserva agora | `/opt/pyr-reserva/restore-reserva.sh` (cerca de 10 s) |
| Ver as últimas execuções | `tail -50 /var/log/pyr-reserva.log /var/log/pyr-heartbeat.log` |

Os scripts versionados ficam em `scripts/vps/banco-reserva/`. As senhas ficam só nos arquivos `.env` da VPS (chmod 600) e nunca no Git.
