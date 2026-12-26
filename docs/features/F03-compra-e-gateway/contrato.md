# F03: Compra, vagas e gateway — contrato

## Pré-requisitos

- `COMPOSE_PROJECT_NAME=aval-f03 CATRACA_PORT=8803 ./scripts/up.sh`, no modo padrão; `$WEB=http://localhost:8803`.
- Sessões de A e do participante da seed; uma conta nova de participante.
- Banco: `docker compose -p aval-f03 exec db psql -U catraca catraca`.

## Itens

| Item | Como verificar | Esperado |
| --- | --- | --- |
| CT-01 | Conta criada em `/cadastro` compra com final `0001`, medindo o tempo; abrir `/meus-ingressos` logo depois e após 5 s | resposta em menos de 1 s; ingresso `pendente` com evento e código; depois `confirmado` |
| CT-02 | Sem sessão, `POST /eventos/:id/comprar` | `302` para `/entrar`; nenhum ingresso criado |
| CT-03 | Evento de lotação 1: comprar com `0002`; olhar a vitrine antes e depois da resposta | `Ingressos esgotados` enquanto pendente; depois, ingresso `recusado` e compra disponível de novo |
| CT-04 | Comprar com finais `0001`, `0002`, `0003`, `0004` e `9999`; comparar `respond_at`, `created_at` e status | resultados e atrasos da tabela do brief: 2 a 5 s ou 30 a 40 s |
| CT-05 | Comprar com `123`, 15 dígitos, 17 dígitos, letras e vazio | `422`; nenhum ingresso criado |
| CT-06 | Evento lotado: `GET /`, `GET /eventos/:id` e `POST` direto da compra | `Ingressos esgotados` nas três; `POST` responde `409`; nenhum ingresso criado |
| CT-07 | 30 `POST` simultâneos da compra na vitrine, lotação 5, em pelo menos 5 eventos novos | exatamente 5 ingressos por evento em todas as rodadas |
| CT-08 | Em uma cópia, tirar o `FOR UPDATE` da compra e rodar o teste de rajada | o teste falha por venda acima da lotação; com a trava, passa |
| CT-09 | Dois participantes com ingressos: comparar `/meus-ingressos`; conferir códigos no banco | cada um vê só os seus; nenhum código repetido; coluna com `UNIQUE` |
| CT-10 | Com cobrança pendente, gravar o ingresso como `cancelled` (e outro como `refunded`) e esperar a resposta | status não muda |
| CT-11 | Comprar com `0001`, reiniciar o container `web` antes da resposta e esperar | ingresso fica `confirmado` |
| CT-12 | `POST` da compra em rascunho e em evento gravado como `cancelled` | `404`; nenhum ingresso criado |
| CT-13 | Evento de lotação 3 com 1 confirmado e 1 pendente: editar a lotação para 1, 2 e 4 | 1 rejeitada com `422` e nada gravado; 2 e 4 aceitas |
| CT-14 | Comprar a R$ 100, mudar para R$ 150, comprar de novo; ver `price_cents` dos ingressos | 10000 e 15000 |

## Mapeamento

| Critério | Itens |
| --- | --- |
| F03-C1 | CT-01, CT-03 |
| F03-C2 | CT-01, CT-03 |
| F03-C3 | CT-04 |
| F03-C4 | CT-05 |
| F03-C5 | CT-06 |
| F03-C6 | CT-07, CT-08 |
| F03-C7 | CT-01, CT-09 |
| F03-C8 | CT-10 |
| F03-C9 | CT-11 |
| X-02 | CT-01, CT-02 |
| X-03 | CT-12 |
| X-04 | CT-13 |
| X-05 | CT-14 |
