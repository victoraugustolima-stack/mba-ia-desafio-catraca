# F03: Compra, vagas e gateway — spec

Critérios: F03-C1 a F03-C9 e X-02 a X-05 no [PRD](../../PRD.md). Consome F01 (participante logado) e F02 (evento publicado, preço, lotação, página do evento).

## Modelo (`003_tickets.sql`)

- `tickets(id, event_id, code UNIQUE, status, channel, buyer_user_id NULL, buyer_email, price_cents, created_at, settled_at, checked_in_at NULL)`. `channel` é `web` ou `partner`. `checked_in_at` já nasce aqui porque a API (F04) o lê e o check-in (F05) o grava.
- `gateway_charges(ticket_id PK, outcome, respond_at, delivered_at)`: a cobrança em aberto no gateway simulado. O número do cartão nunca é gravado.

## Protocolo de trava por evento (R07)

Toda operação que muda ocupação, lotação ou estado do evento roda em uma transação cujo **primeiro passo é `SELECT ... FROM events WHERE id = $1 FOR UPDATE`**. Só depois ela conta ingressos e grava.

- Compras do mesmo evento entram em fila no banco: cada uma conta as vagas depois do commit da anterior. Eventos diferentes não se bloqueiam.
- A trava fica no banco, não no processo; vale para qualquer número de instâncias.
- Compra, edição de lotação, resposta do gateway, check-in (F05) e cancelamento (F06) usam a mesma ordem (evento, depois ingresso), então não há deadlock.
- A contagem é sempre derivada dos ingressos (`pending` + `confirmed`), sem contador que possa divergir.

A contagem é um comando separado, **depois** da trava. No mesmo `SELECT` do `FOR UPDATE`, ela usaria a foto tirada antes da espera e venderia a mesma vaga duas vezes.

Só checar e inserir, sem trava, falha: em `READ COMMITTED`, duas transações contam a mesma vaga livre. A prova é a rajada repetida e o teste de mutação do contrato (CT-08): sem o `FOR UPDATE`, a rajada precisa falhar.

## Compra

`purchaseTicket(pool, { eventId, cardNumber, channel, buyerUserId, buyerEmail }, delayScale)` devolve `{ ok: true, ticket }` ou `{ ok: false, reason: 'invalid_card' | 'event_not_available' | 'sold_out' }`, nesta ordem. Grava o ingresso `pending` com o preço lido sob a trava e a cobrança na mesma transação.

Código: 8 caracteres de um alfabeto sem ambiguidade (sem 0, O, 1, I), gerador criptográfico, `UNIQUE` no banco e nova tentativa em colisão.

## Gateway assíncrono

- `simulateCharge(cardNumber)` devolve resultado e atraso conforme a tabela do brief. Rápidos: 2 a 4,5 s; lentos: 30 a 39,5 s, para que a entrega caiba na faixa.
- Um laço no servidor entrega, a cada 200 ms, as cobranças vencidas (`respond_at <= now()`). Como a cobrança está no banco, reiniciar o servidor não perde a resposta.
- `applyGatewayResponse(pool, ticketId, outcome)`: trava o evento e faz `UPDATE ... WHERE status = 'pending'`. Se o ingresso saiu de pendente, a resposta é descartada.
- `GATEWAY_DELAY_SCALE` (padrão 1) encurta os atrasos nos testes.

## Rotas

| Rota | Comportamento |
| --- | --- |
| `POST /eventos/:id/comprar` | campo `cartao`; visitante vai para o login; organizador `403`; sucesso redireciona para `/meus-ingressos`; cartão inválido `422`; esgotado `409` com `Ingressos esgotados`; evento indisponível `404` |
| `GET /meus-ingressos` | evento, status (rótulo do brief) e código dos ingressos do participante |

Sem vaga, `/` e `/eventos/:id` exibem `Ingressos esgotados`, e a página do evento não mostra o formulário.

A edição de F02 passa a rejeitar lotação menor que as vagas ocupadas, com `422`.

## Provê

`purchaseTicket`, `applyGatewayResponse`, `countOccupied(db, eventId)`, `listEventsOnSale(db)`, `lockEvent(tx, id)`, `availableSeats(event, occupied)`, `STATUS_LABELS`, tabela `tickets`.
