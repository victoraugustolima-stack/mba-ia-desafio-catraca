# F06: Cancelamento — spec

Critérios: F06-C1 a F06-C5 e X-13 a X-15 no [PRD](../../PRD.md). Consome F01 (`requireOrganizer`), F02 (`findOwnedEvent`, estados, página de gestão) e F03 (`tickets`, trava por evento, `applyGatewayResponse`).

## Decisões

- Código em `src/features/cancellation/`; seção "Cancelar evento" na página de gestão, só para evento publicado.
- `cancelEvent(pool, { eventId, organizerId })`: em **uma transação**, com a trava por evento de F03, muda o evento para `cancelled` (com `cancelled_at`) e os ingressos: `confirmed` para `refunded`, `pending` para `cancelled`. O prazo de 10 s é cumprido no próprio commit, sem trabalho em segundo plano que possa falhar no meio.
- Compra em disputa: ou entra antes e é alcançada pela transação, ou espera a trava e encontra o evento cancelado.
- Resposta atrasada do gateway: `applyGatewayResponse` só altera `pending`. F06 não mexe na cobrança; a resposta chega e é descartada.
- `checked_in_at` é preservado como histórico.
- A página do evento cancelado mostra os dados sem formulário de edição e sem botões de publicar ou cancelar.
- O formulário pede uma caixa de confirmação (`required`) porque a ação é irreversível; sem diálogo de JavaScript.

## Rota

`POST /organizador/eventos/:id/cancelar`. Sucesso redireciona para a gestão; rascunho ou já cancelado, `409` com mensagem; evento alheio, `404`.
