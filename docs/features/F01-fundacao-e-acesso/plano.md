# F01: Fundação e acesso — plano

1. Dockerfile, `compose.yaml`, `compose.gates.yaml` e `scripts/{up,down,gates}.sh`. Pronto quando `up` responde `/healthz` e `down` não deixa container.
2. Banco: pool, `withTx`, migrador e `001_accounts.sql`. Pronto quando migrar duas vezes não dá erro.
3. Seed idempotente dos três usuários.
4. `html`, layout e páginas de erro.
5. Cadastro, login, saída, sessão e guardas, com testes.
6. `scripts/check-docs.ts`: rastreabilidade de PRD, contratos e estado, ligado aos gates.
7. `AGENTS.md`, `CLAUDE.md` e README inicial.
