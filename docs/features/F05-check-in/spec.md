# F05: Check-in — spec

Critérios: F05-C1 a F05-C4 e X-10 a X-12 no [PRD](../../PRD.md). Consome F01 (`requireOrganizer`), F02 (`findOwnedEvent`, página de gestão) e F03 (`tickets`, trava por evento).

## Decisões

- Código em `src/features/checkin/`; seção "Check-in" na página de gestão.
- `checkIn(pool, { eventId, organizerId, code })` devolve um de cinco resultados, mapeados para as mensagens exatas de R10 em um único lugar.
- Transação com a trava por evento de F03. As cinco situações são avaliadas na ordem do brief e, na quinta, grava `checked_in_at`. A trava faz de dois check-ins simultâneos um `Entrada liberada` e um `Ingresso já utilizado`, e impede entrada durante um cancelamento.
- O status do ingresso não muda.
- O código digitado perde espaços nas pontas e vira maiúsculo. Vazio é `Ingresso inválido para este evento`.
- O campo continua disponível em evento cancelado, então vale a lista completa de R10.

## Rota

`POST /organizador/eventos/:id/checkin`, campo `codigo`. Responde `200` com a página de gestão e a mensagem em `role="status"`. `404` se o evento não for do dono. A resposta é direta, sem redirecionar, para a mensagem não ficar em URL.
