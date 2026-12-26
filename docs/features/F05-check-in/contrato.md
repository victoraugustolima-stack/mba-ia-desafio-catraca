# F05: Check-in — contrato

## Pré-requisitos

- `COMPOSE_PROJECT_NAME=aval-f05 CATRACA_PORT=8805 ./scripts/up.sh`, no modo padrão; `$WEB=http://localhost:8805`.
- Sessões de A, de B e do participante. Ingressos criados pela vitrine.
- Banco: `docker compose -p aval-f05 exec db psql -U catraca catraca`.

## Itens

| Item | Como verificar | Esperado |
| --- | --- | --- |
| CT-01 | Código lido de "Meus ingressos", ingresso confirmado, no check-in do evento | `Entrada liberada`; `checked_in_at` gravado; `status` continua `confirmed` |
| CT-02 | O mesmo código de novo | `Ingresso já utilizado`; `checked_in_at` não muda |
| CT-03 | Código de ingresso pendente e de ingresso recusado | `Ingresso não confirmado` nos dois; nenhuma entrada registrada |
| CT-04 | `ZZZZZZZZ`, código vazio e código confirmado de outro evento | `Ingresso inválido para este evento` nos três; o ingresso do outro evento fica intacto |
| CT-05 | Evento gravado como `cancelled` no banco: código `ZZZZZZZZ`, código de outro evento, código `refunded` e código `refunded` já utilizado | os dois primeiros `Ingresso inválido para este evento`; os demais `Evento cancelado`. Alternativa de R10: a mensagem `Evento cancelado` no lugar do campo |
| CT-06 | 10 `POST` simultâneos com o mesmo código, em 5 ingressos | por ingresso, 1 `Entrada liberada` e 9 `Ingresso já utilizado` |
| CT-07 | `POST` do check-in no evento de A como B, com código válido | `404` sem dados do evento; entrada não registrada |
| CT-08 | O mesmo `POST` como participante e sem sessão | `403`; `302` para `/entrar`; entrada não registrada |

## Mapeamento

| Critério | Itens |
| --- | --- |
| F05-C1 | CT-01, CT-02, CT-03, CT-04, CT-05 |
| F05-C2 | CT-06 |
| F05-C3 | CT-01 |
| F05-C4 | CT-07 |
| X-10 | CT-08 |
| X-11 | CT-04 |
| X-12 | CT-01, CT-03 |
