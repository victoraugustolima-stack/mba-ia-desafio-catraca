# F02: Eventos e vitrine — spec

Critérios: F02-C1 a F02-C6 e X-01 no [PRD](../../PRD.md). Consome F01: sessão, `requireOrganizer`, layout, `withTx`.

## Modelo (`002_events.sql`)

`events(id, organizer_id, name, starts_at, venue, capacity, price_cents, status, created_at, published_at, cancelled_at)`

- `status`: `draft`, `published` ou `cancelled`. A transição para `cancelled` é feita por F06; F02 já trata o estado como terminal.
- `CHECK (capacity >= 1)` e `CHECK (price_cents > 0)` como última barreira.
- Dinheiro em centavos inteiros. Aceita `100`, `100,00`, `100.00` e `1.500,00`.
- Datas do formulário (`datetime-local`) são lidas em America/Sao_Paulo (`-03:00`).

## Rotas

| Rota | Comportamento |
| --- | --- |
| `GET /` | vitrine: eventos `published`, por data, cada um com link para `/eventos/:id` |
| `GET /eventos/:id` | página pública; `404` se não estiver `published` |
| `GET /organizador` | lista só os eventos do organizador logado |
| `GET /organizador/eventos/novo` | formulário |
| `POST /organizador/eventos` | cria rascunho e redireciona para a gestão; `422` com o formulário preenchido e as mensagens |
| `GET /organizador/eventos/:id` | página de gestão; `404` se não for do dono |
| `POST /organizador/eventos/:id` | edita; `422` se inválido, `409` se cancelado |
| `POST /organizador/eventos/:id/publicar` | publica rascunho; `409` se cancelado; já publicado não muda nada |

Campos: `nome`, `inicio` (`AAAA-MM-DDTHH:mm`), `local`, `lotacao`, `preco`.

## Decisões

- Evento alheio e evento inexistente dão o mesmo `404`: a resposta não revela que o evento existe.
- Toda escrita no evento trava a linha (`SELECT ... FOR UPDATE`) antes de checar estado e gravar. F03 e F06 usam a mesma trava.
- O formulário não usa `min` na data: a rejeição vem do servidor, com mensagem visível.

## Provê

- `findOwnedEvent(db, id, organizerId, { lock })`, `findPublishedEvent(db, id)`, `listPublishedEvents(db)`.
- `renderManagePage(...)`: página de gestão com um lugar por seção, onde F05, F06 e F07 entram.
- Página pública do evento com um lugar para a compra, preenchido por F03.
