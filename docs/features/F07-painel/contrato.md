# F07: Painel e operação integrada — contrato

## Pré-requisitos

- `COMPOSE_PROJECT_NAME=aval-f07 CATRACA_PORT=8807 ./scripts/up.sh`, no modo padrão; `$WEB=$API=http://localhost:8807`; `$KEY` do README.
- Sessões de A, de B e do participante.
- Banco: `docker compose -p aval-f07 exec db psql -U catraca catraca`.

## Itens

| Item | Como verificar | Esperado |
| --- | --- | --- |
| CT-01 | Evento com lotação 10 e R$ 100: 1 compra na vitrine e 1 na API com `0001`, 1 na API com `0002`, 1 com `0003`; painel depois de 5 s | Confirmados 2, Pendentes 1, Check-ins 0, Vagas disponíveis 7, Receita R$ 200,00, Estornados 0 |
| CT-02 | Mudar o preço para R$ 150 e comprar com `0001`; painel logo depois e após 5 s | Pendentes sobe 1 sem mudar a Receita; depois Confirmados 3 e Receita R$ 350,00 |
| CT-03 | Mudar a lotação para 20 | Vagas disponíveis 16, contando o `0003` ainda pendente ou confirmado |
| CT-04 | Check-in do ingresso da vitrine, do ingresso da API, repetição e código do recusado | dois `Entrada liberada`; Check-ins 2; Confirmados e Receita iguais; as outras tentativas não somam; a API mostra `checkedIn` `true` |
| CT-05 | Outra compra com `0003` e, antes de 30 s, cancelar o evento na interface | em até 10 s: Confirmados 0, Pendentes 0, Check-ins 0, Vagas disponíveis 0, Receita R$ 0,00 e Estornados igual aos confirmados de antes; a API mostra `refunded` e `cancelled` |
| CT-06 | No evento de CT-05: check-in de um código estornado, listagem e compra na API | `Evento cancelado`; ausente da listagem; `404` `event_not_available` |
| CT-07 | Repetir o painel 45 s depois da última compra lenta | nenhum número mudou |
| CT-08 | `GET` da gestão do evento como B, como participante e sem sessão | `404`, `403` e `302`; nenhum rótulo nem número do painel |
| CT-09 | Conferir o painel contra `SELECT status, count(*), sum(price_cents) FROM tickets ... GROUP BY status` | todos os números batem |
| CT-10 | `./scripts/flow.sh` | todos os passos passam e o código de saída é 0 |
| CT-11 | Comparar `scripts/flow.sh` (e o que ele chama) com os passos 2 a 16 do enunciado | cada verificação dos passos existe no script, com os mesmos valores |

## Mapeamento

| Critério | Itens |
| --- | --- |
| F07-C1 | CT-01, CT-09 |
| F07-C2 | CT-02 |
| F07-C3 | CT-01, CT-05, CT-09 |
| F07-C4 | CT-08 |
| F07-C5 | CT-10, CT-11 |
| X-16 | CT-08 |
| X-17 | CT-03 |
| X-18 | CT-02 |
| X-19 | CT-01, CT-04, CT-05 |
| X-20 | CT-04 |
| X-21 | CT-05, CT-07 |
| X-22 | CT-05, CT-06 |
