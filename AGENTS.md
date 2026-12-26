# Catraca: guia para agentes

Venda de ingressos para eventos pequenos. As features precisam funcionar **juntas**: a primeira versão foi descartada porque só funcionavam sozinhas.

## Comandos

| O que | Comando |
| --- | --- |
| Subir (com seed) | `./scripts/up.sh` |
| Derrubar | `./scripts/down.sh` (`--volumes` apaga os dados) |
| Gates: tipos, testes, artefatos | `./scripts/gates.sh` |
| Fluxo do avaliador, com o produto no ar | `./scripts/flow.sh` |
| Um teste só | `./scripts/gates.sh node --test tests/auth.test.ts` |

Não há Node na máquina: tudo roda em container. Para não colidir com outra cópia no ar, use suas próprias variáveis em **todos** os comandos: `COMPOSE_PROJECT_NAME=catraca-f05 CATRACA_PORT=8805 ./scripts/up.sh`. `GATEWAY_DELAY_SCALE=0.1` encurta o gateway no desenvolvimento; o padrão, 1, é o do avaliador.

## Mapa

| Artefato | Onde |
| --- | --- |
| Brief (fonte da verdade, R01 a R13) | `docs/brief.md` |
| PRD: features, waves, critérios | `docs/PRD.md` |
| Spec, plano, contrato e avaliações | `docs/features/<feature>/` |
| Estado do projeto | `docs/state.json` |
| Protocolo de avaliação | `docs/avaliacao.md` |
| Código por feature | `src/features/<feature>/` |
| Base comum | `src/app.ts`, `src/db.ts`, `src/lib/` |
| Migrações, em ordem | `migrations/NNN_nome.sql` |
| Testes | `tests/`, com `tests/helpers.ts` |

## Regras do projeto

1. Leia o brief, o PRD e a pasta da sua feature antes de escrever código. Se algo contradiz o brief, vale o brief.
2. **Trava por evento.** Toda transação que muda ocupação, lotação, estado do evento, status ou entrada de ingresso começa com `SELECT ... FROM events ... FOR UPDATE`, e só depois lê e grava ingressos. Sempre nessa ordem.
3. Não reimplemente regra de outra feature: use o que ela provê (coluna "Provê" do PRD).
4. Status de ingresso só muda a partir do status esperado (`UPDATE ... WHERE status = ...`).
5. As mensagens do brief são exatas, com acento e caixa.
6. Rota de organizador usa `requireOrganizer` e `findOwnedEvent`; evento alheio é `404`.
7. HTML só pelo template `html`, que escapa. SQL sempre com parâmetros. O número do cartão nunca é gravado nem logado.
8. Dinheiro em centavos inteiros. Datas em `timestamptz`.
9. Migração já integrada não muda: crie outra.
10. Todo critério da feature tem teste, com o ID no nome.

## Fluxo de trabalho

1. Uma branch por feature (`feat/f05-check-in`); em wave paralela, um worktree por agente em `.worktrees/`.
2. Commits pequenos, em português. Gates verdes antes do PR. Integração à `main` só por PR.
3. **Quem implementa não avalia.** Um agente de contexto vazio segue `docs/avaliacao.md`. Reprovou: corrija e peça nova avaliação.
4. Relatório commitado nunca é alterado.
5. Ao concluir, atualize `docs/state.json`.
