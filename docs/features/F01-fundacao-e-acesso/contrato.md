# F01: Fundação e acesso — contrato

## Pré-requisitos

- Docker e Git; clone limpo no commit avaliado.
- Ambiente próprio: `COMPOSE_PROJECT_NAME=aval-f01 CATRACA_PORT=8801 ./scripts/up.sh`. Use as mesmas variáveis no `down.sh`.
- `$WEB=http://localhost:8801`. Credenciais no README.

## Itens

| Item | Como verificar | Esperado |
| --- | --- | --- |
| CT-01 | `up.sh` em clone limpo; `curl $WEB/healthz` e `curl $WEB/` | `up.sh` termina com código 0; as duas respostas são `200` |
| CT-02 | `POST /entrar` com cada credencial do README | as três contas entram; organizadores vão para `/organizador`, participante para `/` |
| CT-03 | `down.sh`; `curl $WEB`; `docker ps -a --filter label=com.docker.compose.project=aval-f01` | conexão recusada; nenhum container |
| CT-04 | `up.sh` de novo depois do `down.sh`, e `up.sh` outra vez com tudo no ar | código 0 nas duas; credenciais continuam válidas; nenhuma conta duplicada na tabela `users` |
| CT-05 | `./scripts/gates.sh`; depois, em uma cópia, quebre um teste e rode de novo | código 0 com testes executados; código diferente de 0 na cópia quebrada; nenhum container dos gates sobra |
| CT-06 | Ler `AGENTS.md` e `CLAUDE.md` | comandos de subir, derrubar e gates, regras e mapa dos artefatos; `CLAUDE.md` aponta para `AGENTS.md` |
| CT-07 | `POST /cadastro` com dados válidos; `POST /sair`; `POST /entrar` com a mesma conta | conta criada e logada; depois de sair, páginas restritas pedem login; login volta a funcionar |
| CT-08 | `POST /cadastro` com nome vazio, e-mail mal formado, senha curta e e-mail já usado (inclusive com outra caixa) | `422` com mensagem; nenhum usuário novo |
| CT-09 | `POST /cadastro` com `role=organizer` e `papel=organizer` extras | conta criada como participante; `/organizador` responde `403` |
| CT-10 | `GET /organizador` sem sessão, como participante e como organizador | `302` para `/entrar`; `403`; `200` |
| CT-11 | `docker compose config` e código | gateway simulado por padrão; nenhuma variável de chave de pagamento exigida |

## Mapeamento

| Critério | Itens |
| --- | --- |
| F01-C1 | CT-01, CT-02, CT-11 |
| F01-C2 | CT-03, CT-04 |
| F01-C3 | CT-05 |
| F01-C4 | CT-06 |
| F01-C5 | CT-07, CT-08 |
| F01-C6 | CT-09 |
| F01-C7 | CT-10 |
