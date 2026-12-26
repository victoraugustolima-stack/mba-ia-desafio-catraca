# F04: API de parceiros — contrato

## Pré-requisitos

- `COMPOSE_PROJECT_NAME=aval-f04 CATRACA_PORT=8804 ./scripts/up.sh`, no modo padrão; `$WEB=$API=http://localhost:8804`.
- `$KEY`: chave de parceiro do README. Sessões de A e do participante para criar eventos e comprar na vitrine.
- Banco: `docker compose -p aval-f04 exec db psql -U catraca catraca`.

## Itens

| Item | Como verificar | Esperado |
| --- | --- | --- |
| CT-01 | As três rotas sem cabeçalho, com chave vazia e com chave errada; a compra também com corpo inválido | `401` `{"error":"unauthorized"}` em todas |
| CT-02 | Com a chave do README, logo depois de subir: `GET /api/partner/events` | `200` com lista JSON |
| CT-03 | Criar evento na interface (R$ 100,00, lotação 2); listar; publicar; listar | ausente antes; depois, objeto com exatamente `id`, `name`, `startsAt`, `priceCents` 10000 e `availableSeats` 2, tipos do contrato, e `startsAt` no mesmo instante informado |
| CT-04 | Compra com final `0001`, medindo o tempo | `202` em menos de 1 s, com exatamente `ticketId`, `code` e `status: "pending"` |
| CT-05 | Consultar o ingresso de CT-04 logo depois e após 5 s | cinco campos do contrato; `pending`, depois `confirmed`; `checkedIn` `false` |
| CT-06 | Compra com final `0002`; listar antes e depois da resposta | vaga ocupada enquanto pendente; `declined` e vaga devolvida depois |
| CT-07 | Corpo inválido: JSON quebrado, sem corpo, campo faltando, e-mail mal formado, `cardNumber` `"123"`, com 17 dígitos e numérico | `422` `invalid_request` em todos; nenhum ingresso criado |
| CT-08 | Corpo inválido em evento inexistente; corpo válido em evento inexistente, rascunho e gravado como `cancelled`; corpo inválido em evento lotado; corpo válido em evento lotado | `422`; `404` `event_not_available` nos três; `422`; `409` `sold_out` |
| CT-09 | Esgotar evento pela API e abrir a vitrine; esgotar outro pela vitrine e comprar pela API | `Ingressos esgotados` na vitrine; `409` na API |
| CT-10 | Consultar ingresso comprado na vitrine e `ticketId` inexistente | cinco campos do contrato; `404` `ticket_not_found` |
| CT-11 | Passo 15 do fluxo: 30 `curl` simultâneos, lotação 5, em pelo menos 5 eventos novos | 5 `202` e 25 `409` em todas as rodadas |
| CT-12 | Evento gravado como `cancelled`: listar | ausente da listagem |

## Mapeamento

| Critério | Itens |
| --- | --- |
| F04-C1 | CT-01 |
| F04-C2 | CT-03, CT-12 |
| F04-C3 | CT-04 |
| F04-C4 | CT-07, CT-08 |
| F04-C5 | CT-05, CT-10 |
| F04-C6 | CT-11 |
| X-06 | CT-02 |
| X-07 | CT-03 |
| X-08 | CT-06, CT-09 |
| X-09 | CT-05, CT-06 |
