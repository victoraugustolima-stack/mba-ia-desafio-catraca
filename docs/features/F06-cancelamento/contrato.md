# F06: Cancelamento — contrato

## Pré-requisitos

- `COMPOSE_PROJECT_NAME=aval-f06 CATRACA_PORT=8806 ./scripts/up.sh`, no modo padrão; `$WEB=http://localhost:8806`.
- Sessões de A, de B e do participante. Ingressos criados pela vitrine.
- Banco: `docker compose -p aval-f06 exec db psql -U catraca catraca`.

## Itens

| Item | Como verificar | Esperado |
| --- | --- | --- |
| CT-01 | A cancela, pela gestão, evento publicado com um ingresso `0001` confirmado, um `0003` e um `0004` pendentes e um `0002` recusado | evento `cancelled`; em até 10 s, `refunded`, `cancelled`, `cancelled` e `declined`; "Meus ingressos" mostra os rótulos correspondentes |
| CT-02 | Esperar 45 s da compra dos cartões lentos de CT-01 | nenhum status mudou |
| CT-03 | `GET /` e `GET /eventos/:id` do evento cancelado; `POST` direto da compra | ausente; `404`; `404` sem criar ingresso |
| CT-04 | Página de gestão do evento cancelado; `POST` direto de edição, publicação e novo cancelamento | página sem formulário de edição e sem botões de publicar e cancelar; `409` nos três; linha do evento inalterada |
| CT-05 | `POST .../cancelar` em rascunho | `409`; continua `draft` |
| CT-06 | 20 compras simultâneas pela vitrine com um cancelamento no meio, em 5 eventos novos | nenhum ingresso `pending` nem `confirmed` nos eventos cancelados, nem depois das respostas do gateway |
| CT-07 | `POST .../cancelar` no evento de A como B | `404` sem dados; evento continua publicado |
| CT-08 | O mesmo `POST` como participante e sem sessão | `403`; `302` para `/entrar`; evento continua publicado |

## Mapeamento

| Critério | Itens |
| --- | --- |
| F06-C1 | CT-01, CT-04, CT-05 |
| F06-C2 | CT-01 |
| F06-C3 | CT-06 |
| F06-C4 | CT-04 |
| F06-C5 | CT-07 |
| X-13 | CT-08 |
| X-14 | CT-03, CT-04 |
| X-15 | CT-02 |
