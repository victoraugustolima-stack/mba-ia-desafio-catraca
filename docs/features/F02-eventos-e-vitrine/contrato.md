# F02: Eventos e vitrine — contrato

## Pré-requisitos

- `COMPOSE_PROJECT_NAME=aval-f02 CATRACA_PORT=8802 ./scripts/up.sh`; `$WEB=http://localhost:8802`.
- Sessões por cookie (`curl -c/-b`) das três contas da seed.
- Banco: `docker compose -p aval-f02 exec db psql -U catraca catraca`.

## Itens

| Item | Como verificar | Esperado |
| --- | --- | --- |
| CT-01 | Organizador A cria evento válido por `POST /organizador/eventos` | redireciona para `/organizador/eventos/:id`; no banco, `status = draft` e os cinco dados iguais aos enviados |
| CT-02 | Com o rascunho de CT-01, sem sessão: `GET /` e `GET /eventos/:id` | nome ausente da vitrine; endereço direto `404` |
| CT-03 | Criar com: nome vazio; local vazio; lotação `0`, `-1`, `1.5`, `abc`; preço `0`, `-10`, `abc`; início ontem; início vazio | `422` com mensagem em cada caso; nenhum evento novo no banco |
| CT-04 | Editar o evento de CT-01 com os mesmos valores inválidos | `422`; linha do evento inalterada |
| CT-05 | Publicar e abrir `GET /` e `GET /eventos/:id` sem sessão | aparece com nome, data, local e preço |
| CT-06 | Editar evento publicado por sua página de gestão com valores válidos | gestão e vitrine mostram os valores novos |
| CT-07 | Como B: `GET /organizador`; `GET` e `POST` em `/organizador/eventos/:idDeA` e `POST .../publicar` | a lista não traz o evento de A; os demais `404`, sem nome nem dados de A; linha inalterada |
| CT-08 | Gravar `status = 'cancelled'` no banco; vitrine, endereço público, edição e publicação | fora da vitrine; `404`; `409`; `409`; linha inalterada |
| CT-09 | Comparar `organizer_id` de CT-01 com o usuário A; repetir a criação com a sessão do participante e sem sessão | dono é A; `403` e `302` para `/entrar`; nada gravado |
| CT-10 | Criar evento com nome `<script>alert(1)</script>` e publicar | HTML escapado na vitrine e na gestão |

## Mapeamento

| Critério | Itens |
| --- | --- |
| F02-C1 | CT-01, CT-02 |
| F02-C2 | CT-03, CT-04 |
| F02-C3 | CT-05, CT-10 |
| F02-C4 | CT-01, CT-06 |
| F02-C5 | CT-07 |
| F02-C6 | CT-08 |
| X-01 | CT-09 |
