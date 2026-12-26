# Catraca

Venda de ingressos para eventos pequenos.

## Como rodar

Pré-requisitos: Docker (com Compose) e Git.

```bash
./scripts/up.sh
```

Derrubar: `./scripts/down.sh`. Gates: `./scripts/gates.sh`.

## Endereços

- Produto (`$WEB`) e API de parceiros (`$API`): <http://localhost:8787>

## Credenciais

| Conta | E-mail | Senha |
| --- | --- | --- |
| Organizador A | `organizador.a@catraca.test` | `catraca-org-a` |
| Organizador B | `organizador.b@catraca.test` | `catraca-org-b` |
| Participante | `participante@catraca.test` | `catraca-part` |

Chave de parceiro (`X-Api-Key`): `catraca-parceiro-local`
