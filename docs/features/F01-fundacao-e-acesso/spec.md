# F01: Fundação e acesso — spec

Critérios: F01-C1 a F01-C7 no [PRD](../../PRD.md). Consome: nada.

## Decisões

- **Stack**: Node 24 com TypeScript executado direto (type stripping, sem build), Fastify, `pg` com SQL explícito, PostgreSQL 17, HTML no servidor. Tudo em container; a máquina só precisa de Docker e Git. SQL explícito porque as travas de R07 precisam estar visíveis no código.
- **Ambiente**: `compose.yaml` com `db` (sem porta publicada) e `web` (porta `CATRACA_PORT`, padrão 8787). O `web` migra, roda a seed e sobe. `scripts/up.sh` usa `--wait`: só retorna com o healthcheck verde.
- **Isolamento**: `COMPOSE_PROJECT_NAME` (padrão `catraca`) e `CATRACA_PORT` permitem subir várias cópias ao mesmo tempo, uma por agente ou avaliador.
- **Gates** (`scripts/gates.sh`): projeto compose próprio, com banco em `tmpfs`; roda `tsc`, `node --test` contra PostgreSQL real e `scripts/check-docs.ts`; derruba tudo ao final e propaga o código de saída. Cada arquivo de teste cria o próprio banco.
- **Migrações**: arquivos `migrations/NNN_nome.sql`, em ordem, uma transação cada, registrados em `schema_migrations`.
- **Seed**: `INSERT ... ON CONFLICT DO UPDATE` por e-mail; idempotente e restaura as credenciais documentadas.
- **Senha**: `scrypt` com sal por usuário. **Sessão**: token aleatório em cookie `HttpOnly; SameSite=Lax`; no banco fica só o hash SHA-256, com validade de 7 dias. `SameSite=Lax` impede POST vindo de outro site.
- **Papel**: coluna `role` (`participant`, `organizer`). O cadastro grava sempre `participant` e ignora campos extras.

## Rotas

| Rota | Comportamento |
| --- | --- |
| `GET /healthz` | `200` se o banco responde |
| `GET /cadastro`, `POST /cadastro` | campos `nome`, `email`, `senha` (mínimo 8); sucesso cria a sessão e vai para `/`; erro `422` com o formulário e a mensagem |
| `GET /entrar`, `POST /entrar` | campos `email`, `senha`, `next` (só caminho interno); erro `401`. Organizador vai para `/organizador`, participante para `/` |
| `POST /sair` | apaga a sessão e vai para `/` |

## Provê

- `buildApp(deps)`, `createPool`, `withTx(pool, fn)`, `migrate`, `seed`.
- `req.user` (`{ id, name, email, role } | null`) e os guardas `requireOrganizer` (visitante `302 /entrar?next=...`, participante `403`) e `requireParticipant`.
- `html` (template com escape automático), `page(req, title, body)`, `newId(prefixo)`.
- `config.partnerApiKey` e `config.gatewayDelayScale`.
