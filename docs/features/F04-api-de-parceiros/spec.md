# F04: API de parceiros — spec

Critérios: F04-C1 a F04-C6 e X-06 a X-09 no [PRD](../../PRD.md). Contrato HTTP fixo no [brief](../../brief.md#api-de-parceiros-contrato-fixo). Consome F01 (`config.partnerApiKey`), F02 (eventos publicados) e F03 (`purchaseTicket`, vagas, ingressos).

## Decisões

- Plugin Fastify em `src/features/partner/`, com prefixo `/api/partner` e escopo próprio: o tratamento de erro JSON não afeta as páginas.
- A chave é conferida em `onRequest`, antes de ler o corpo, com comparação de tempo constante sobre hash. Assim, `401` vem antes de `422` mesmo com JSON quebrado.
- JSON quebrado, corpo ausente, corpo que não é objeto e `Content-Type` errado são `422` `invalid_request`.
- `cardNumber` precisa ser string de 16 dígitos; `buyerEmail`, string com formato de e-mail.
- **Nenhuma regra de venda é reimplementada**: a rota chama `purchaseTicket` com `channel: 'partner'` e sem usuário, e traduz `reason` em status HTTP.
- `availableSeats` sai de uma única consulta com a contagem de ocupados, para não misturar instantes diferentes.
- `startsAt` em ISO 8601 com `-03:00`.
- ID em qualquer formato inesperado é tratado como inexistente, nunca como `500`.
