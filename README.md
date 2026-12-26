# Catraca

Venda de ingressos para eventos pequenos: vitrine, compra com pagamento assíncrono, check-in, cancelamento, painel do organizador e API de parceiros. MVP construído por agentes a partir de um [brief](docs/brief.md) de uma página, com especificações conectadas e avaliação independente.

## Como rodar

Pré-requisitos: Docker (com o plugin Compose) e Git. Nada mais: o Node roda em container.

Subir, com a seed carregada:

```bash
./scripts/up.sh
```

Derrubar tudo que a subida iniciou (os dados ficam no volume; `--volumes` também os apaga):

```bash
./scripts/down.sh
```

Gates: tipos, testes automatizados com PostgreSQL real e consistência dos artefatos:

```bash
./scripts/gates.sh
```

Opcional: com o produto no ar, os passos 2 a 16 do fluxo do avaliador, automatizados (cerca de 1 minuto; deixa eventos de teste na vitrine, que `./scripts/down.sh --volumes` apaga):

```bash
./scripts/flow.sh
```

Se a porta 8787 estiver ocupada, use outra em todos os comandos: `CATRACA_PORT=9000 ./scripts/up.sh`.

## Endereços

| O que | Endereço |
| --- | --- |
| Produto (`$WEB`) | <http://localhost:8787> |
| API de parceiros (`$API`) | <http://localhost:8787> (rotas em `/api/partner`) |
| Área de organizador | <http://localhost:8787/organizador> |

## Credenciais

Contas locais criadas pela seed:

| Conta | E-mail | Senha |
| --- | --- | --- |
| Organizador A | `organizador.a@catraca.test` | `catraca-org-a` |
| Organizador B | `organizador.b@catraca.test` | `catraca-org-b` |
| Participante | `participante@catraca.test` | `catraca-part` |

Chave de parceiro (`$KEY`, cabeçalho `X-Api-Key`): `catraca-parceiro-local`

O gateway de pagamento é simulado; não há chave de pagamento.

## Mapa dos artefatos

| Artefato | Onde |
| --- | --- |
| Brief | [docs/brief.md](docs/brief.md) |
| PRD: features, dependências, waves e critérios | [docs/PRD.md](docs/PRD.md) |
| Estado do projeto | [docs/state.json](docs/state.json) |
| Guia dos agentes | [AGENTS.md](AGENTS.md) (`CLAUDE.md` aponta para ele) |
| Protocolo de avaliação | [docs/avaliacao.md](docs/avaliacao.md) |

Cada pasta tem `spec.md`, `plano.md`, `contrato.md` e `avaliacoes/`:

| Feature | Wave | Pasta | PR |
| --- | --- | --- | --- |
| F01 Fundação e acesso | 1 | [F01](docs/features/F01-fundacao-e-acesso) | [PR 1](https://github.com/victoraugustolima-stack/mba-ia-desafio-catraca/pull/1), [correção no PR 4](https://github.com/victoraugustolima-stack/mba-ia-desafio-catraca/pull/4) |
| F02 Eventos e vitrine | 2 | [F02](docs/features/F02-eventos-e-vitrine) | [PR 2](https://github.com/victoraugustolima-stack/mba-ia-desafio-catraca/pull/2) |
| F03 Compra, vagas e gateway | 3 | [F03](docs/features/F03-compra-e-gateway) | [PR 3](https://github.com/victoraugustolima-stack/mba-ia-desafio-catraca/pull/3) |
| F04 API de parceiros | **4, paralela** | [F04](docs/features/F04-api-de-parceiros) | [PR 6](https://github.com/victoraugustolima-stack/mba-ia-desafio-catraca/pull/6) |
| F05 Check-in | **4, paralela** | [F05](docs/features/F05-check-in) | [PR 5](https://github.com/victoraugustolima-stack/mba-ia-desafio-catraca/pull/5) |
| F06 Cancelamento | **4, paralela** | [F06](docs/features/F06-cancelamento) | [PR 7](https://github.com/victoraugustolima-stack/mba-ia-desafio-catraca/pull/7) |
| F07 Painel e operação integrada | 5 | [F07](docs/features/F07-painel) | [PR 8](https://github.com/victoraugustolima-stack/mba-ia-desafio-catraca/pull/8) |

**Wave paralela**: PRs [5](https://github.com/victoraugustolima-stack/mba-ia-desafio-catraca/pull/5/commits), [6](https://github.com/victoraugustolima-stack/mba-ia-desafio-catraca/pull/6/commits) e [7](https://github.com/victoraugustolima-stack/mba-ia-desafio-catraca/pull/7/commits). Três agentes trabalharam ao mesmo tempo, cada um em seu worktree. O relatório de cada avaliação entrou na própria branch antes do merge, e os conflitos da F06 com as outras duas (`src/app.ts` e `src/features/events/views.ts`) foram resolvidos na branch dela.

## Decisões

### Stack

Node 24 com TypeScript executado direto, sem build; Fastify; PostgreSQL 17 com SQL explícito; HTML gerado no servidor. As regras difíceis do produto são de concorrência e consistência, então a escolha foi um banco transacional com as travas visíveis no código, sem ORM. Como recarregar a página basta, não há framework de frontend.

### Lotação sob concorrência (R07)

Toda operação que muda ocupação, lotação ou estado do evento é uma transação que começa travando a linha do evento (`SELECT ... FOR UPDATE`). Só depois, em outro comando, conta os ingressos pendentes e confirmados e grava. Compras do mesmo evento entram em fila no banco; eventos diferentes não se bloqueiam.

A contagem fica em comando separado de propósito: no `READ COMMITTED`, contar no mesmo `SELECT` da trava usaria a foto tirada antes da espera e venderia a mesma vaga duas vezes. Código em [purchase.ts](src/features/purchases/purchase.ts).

Como foi provado:

- rajadas de 30 compras simultâneas em lotação 5, repetidas em eventos novos, nos testes, nas avaliações de F03 e F04 e no fluxo;
- teste de mutação: sem o `FOR UPDATE`, a mesma rajada vende além da lotação e o teste falha.

### Resposta assíncrona do gateway

A compra grava, na mesma transação, o ingresso `pending` e uma cobrança com o resultado e a hora da resposta, e devolve na hora. Um laço no servidor entrega a cada 200 ms as respostas vencidas. Como a cobrança está no banco, reiniciar o servidor não perde compra pendente. A resposta só altera ingresso ainda `pending`, por isso a que chega depois do cancelamento é descartada (R11). O número do cartão não é gravado. Código em [gateway.ts](src/features/purchases/gateway.ts).

O cancelamento muda o evento e todos os ingressos em uma única transação, sob a mesma trava: não existe momento em que o evento está cancelado e um ingresso segue confirmado.

### Avaliação isolada do implementador

Cada avaliação foi feita por um subagente novo, de contexto vazio, que recebeu só a feature, o commit e o [protocolo](docs/avaliacao.md). Ele clona o repositório do GitHub em outra pasta, sobe o produto em projeto e porta próprios e exercita o contrato por HTTP e pelo banco. Não corrige nada: só escreve o relatório, commitado como veio. Os relatórios registram também os próprios desvios de protocolo e os achados fora do contrato; um deles, um redirecionamento aberto no login, virou o PR 4.

### Limites conhecidos

- URL com escape inválido (`/api/partner/tickets/%zz`) recebe o `400` padrão do servidor, antes da conferência da chave.
- A caixa de confirmação do cancelamento é exigida só pelo navegador.
