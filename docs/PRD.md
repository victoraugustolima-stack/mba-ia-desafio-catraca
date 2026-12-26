# PRD: Catraca MVP

Deriva do [brief](brief.md). As regras R01 a R13 são citadas pelo identificador.

## Problema e objetivo

A primeira tentativa entregou features que funcionavam sozinhas e quebravam juntas: evento cancelado deixava entrar, estorno virava receita e um show de 100 lugares vendeu 112 ingressos. O objetivo é um MVP em que as regras valem **quando as features se encontram**. Por isso, cada dependência entre features tem um critério próprio (seção [Critérios cross-feature](#critérios-cross-feature)).

## Features

| ID | Feature | Provê | Consome |
| --- | --- | --- | --- |
| F01 | Fundação e acesso | Ambiente (subir, derrubar, gates), banco e migrações, seed, layout, sessão e guarda de papel (`requireRole`) | nada |
| F02 | Eventos e vitrine | Modelo de evento e seus estados (`draft`, `published`, `cancelled`), vitrine, página de gestão extensível, busca do evento do dono (`findOwnedEvent`) | F01: sessão, guarda, layout, banco |
| F03 | Compra, vagas e gateway | Modelo de ingresso, `purchaseTicket`, contagem de vagas, protocolo de trava por evento, gateway simulado e aplicação da resposta, "Meus ingressos" | F01: participante logado; F02: evento publicado, preço e lotação, página do evento |
| F04 | API de parceiros | As três rotas do contrato fixo | F01: chave e ambiente; F02: eventos à venda; F03: compra, vagas, ingresso |
| F05 | Check-in | Validação do código na gestão e marca de entrada (`checked_in_at`) | F01: guarda; F02: evento do dono e página de gestão; F03: ingresso, status e código |
| F06 | Cancelamento | Transição do evento para `cancelled` e dos ingressos para `refunded`/`cancelled` | F01: guarda; F02: evento do dono, estados, página; F03: ingressos e trava por evento |
| F07 | Painel e operação integrada | Painel do evento e o fluxo ponta a ponta automatizado | F01: guarda; F02: página de gestão; F03: ingressos, valores, vagas; F04: vendas da API; F05: entradas; F06: estornos |

## Grafo de dependências

```mermaid
graph LR
  F01 --> F02
  F01 --> F03
  F02 --> F03
  F01 --> F04
  F02 --> F04
  F03 --> F04
  F01 --> F05
  F02 --> F05
  F03 --> F05
  F01 --> F06
  F02 --> F06
  F03 --> F06
  F01 --> F07
  F02 --> F07
  F03 --> F07
  F04 --> F07
  F05 --> F07
  F06 --> F07
```

F04, F05 e F06 não dependem entre si: os estados que uma produz e a outra lê (evento `cancelled`, ingresso `refunded`, `checked_in_at`) são definidos no modelo de F02 e F03, e cada uma pode ser testada gravando esses estados no banco. O encontro real entre elas é cobrado em F07, que consome as três (X-19 a X-22).

## Waves

| Wave | Features | Modo |
| --- | --- | --- |
| 1 | F01 | sequencial |
| 2 | F02 | sequencial |
| 3 | F03 | sequencial |
| 4 | F04, F05, F06 | **paralelo**: uma branch, um worktree e um agente por feature |
| 5 | F07 | sequencial |

Uma wave só começa com as anteriores integradas à `main`.

## Critérios de aceite por feature

### F01: Fundação e acesso

- **F01-C1**: em um clone limpo, um único comando deixa o produto acessível com a seed carregada (dois organizadores e um participante).
- **F01-C2**: um comando derruba tudo (nenhuma porta responde, nenhum container roda); subir de novo funciona, com seed repetida sem erro e credenciais válidas.
- **F01-C3**: um comando roda os gates (tipos, testes automatizados, consistência dos artefatos) e falha se algum falhar.
- **F01-C4**: `AGENTS.md` traz comandos, regras e mapa; `CLAUDE.md` aponta para ele.
- **F01-C5**: visitante cria conta de participante com nome, e-mail e senha, entra e sai; dados inválidos e e-mail repetido são rejeitados. (R13)
- **F01-C6**: o cadastro nunca cria organizador, mesmo com campo extra na requisição. (R13)
- **F01-C7**: a área de organizador manda visitante para o login e nega participante (403), sem exibir dados. (R13)

### F02: Eventos e vitrine

- **F02-C1**: organizador cria evento com nome, início, local, lotação e preço; ele nasce rascunho e fica fora da vitrine, inclusive pelo endereço direto. (R01, R02)
- **F02-C2**: campo vazio, lotação que não seja inteiro ≥ 1, preço ≤ 0 e início no passado são rejeitados, ao criar e ao editar, sem gravar nada. (R01)
- **F02-C3**: publicar põe o evento na vitrine com nome, data, local e preço. (R02)
- **F02-C4**: cada evento tem página de gestão em URL própria, onde é editado e publicado. (R04)
- **F02-C5**: organizador só vê e opera os próprios eventos; lista, endereço direto e toda ação sobre evento alheio respondem 404 sem nenhum dado. (R13)
- **F02-C6**: evento no estado `cancelled` fica fora da vitrine e recusa edição e publicação. (R02, R11)

### F03: Compra, vagas e gateway

- **F03-C1**: a compra na vitrine nasce pendente, ocupa vaga e é respondida em menos de 1 s, sem esperar o gateway. (R05, R06)
- **F03-C2**: aprovação confirma em até 5 s; recusa marca recusado e devolve a vaga. (R05, R08)
- **F03-C3**: no modo padrão, resultado e atraso seguem a tabela do gateway, sem chave de pagamento. (R08)
- **F03-C4**: cartão sem exatamente 16 dígitos é rejeitado antes de criar ingresso. (R06)
- **F03-C5**: sem vaga, a vitrine exibe `Ingressos esgotados`, no lugar da compra e na resposta à tentativa. (R07)
- **F03-C6**: 30 compras simultâneas em evento de lotação 5 criam exatamente 5 ingressos, em rodadas repetidas. (R07)
- **F03-C7**: "Meus ingressos" mostra evento, status e código dos ingressos do participante, e só dos dele; códigos são únicos. (R09)
- **F03-C8**: resposta do gateway só altera ingresso pendente; a que chega para ingresso cancelado ou estornado é ignorada. (R08, R11)
- **F03-C9**: compra pendente sobrevive ao reinício do servidor e ainda recebe a resposta. (R08)

### F04: API de parceiros

- **F04-C1**: sem chave ou com chave errada, as três rotas respondem `401` `unauthorized`, antes de qualquer outra validação.
- **F04-C2**: a listagem traz só eventos publicados e não cancelados, com os cinco campos do contrato. (R02, R05)
- **F04-C3**: a compra responde `202` com `ticketId`, `code` e `status: pending`, sem esperar o gateway. (R06)
- **F04-C4**: os erros da compra seguem a ordem `422`, `404`, `409`, com os códigos do contrato. (R02, R07)
- **F04-C5**: a consulta devolve os cinco campos para ingresso de qualquer canal, e `404` `ticket_not_found` para inexistente. (R09)
- **F04-C6**: 30 compras HTTP simultâneas em evento novo de lotação 5 dão exatamente 5 `202` e 25 `409`, em duas rodadas seguidas. (R07)

### F05: Check-in

- **F05-C1**: cada situação de R10 exibe a mensagem exata, na ordem de precedência. (R10)
- **F05-C2**: dois check-ins simultâneos do mesmo código liberam só uma entrada. (R10)
- **F05-C3**: o check-in não muda o status do ingresso; registra a entrada à parte. (R10)
- **F05-C4**: só o dono do evento faz check-in nele. (R13)

### F06: Cancelamento

- **F06-C1**: o dono cancela evento publicado pela página de gestão; rascunho e evento já cancelado não podem ser cancelados. (R04, R11)
- **F06-C2**: em até 10 s do cancelamento, confirmados estão estornados e pendentes cancelados; recusados não mudam. (R11)
- **F06-C3**: compra disputando com o cancelamento nunca deixa ingresso pendente ou confirmado em evento cancelado. (R06, R11)
- **F06-C4**: a página de gestão do evento cancelado não oferece edição, publicação nem cancelamento, e as requisições diretas são recusadas. (R11)
- **F06-C5**: só o dono cancela o evento. (R13)

### F07: Painel e operação integrada

- **F07-C1**: o painel mostra Confirmados, Pendentes, Check-ins, Vagas disponíveis, Receita e Estornados conforme as definições de R12. (R05, R12)
- **F07-C2**: a receita soma o valor pago em cada compra confirmada, não o preço atual. (R03, R12)
- **F07-C3**: recusados e cancelados não contam em nenhum número e não ocupam vaga. (R05, R12)
- **F07-C4**: o painel só é visível ao dono do evento. (R13)
- **F07-C5**: o fluxo do avaliador (passos 2 a 16) passa de ponta a ponta, automatizado, contra o produto no modo padrão. (R01 a R13)

## Critérios cross-feature

Pelo menos um por dependência do grafo. A última coluna diz em que contrato o critério é cobrado.

| ID | Dependência | Critério | Contrato |
| --- | --- | --- | --- |
| X-01 | F01 → F02 | O organizador da seed entra e cria evento, que fica gravado como dele; com a sessão do participante da seed, a mesma ação é negada e nada é gravado. (R13) | F02 |
| X-02 | F01 → F03 | Conta criada no cadastro compra na vitrine e vê o ingresso em "Meus ingressos"; visitante que tenta comprar é levado ao login e nenhum ingresso é criado. (R06, R09) | F03 |
| X-03 | F02 → F03 | Só evento publicado aceita compra: rascunho e cancelado recusam, inclusive em requisição direta. (R02) | F03 |
| X-04 | F02 → F03 | Editar a lotação respeita as vagas ocupadas por ingressos pendentes e confirmados: abaixo é rejeitado, igual ou acima é aceito. (R03, R05) | F03 |
| X-05 | F02 → F03 | Editar o preço muda só as compras posteriores; o valor do ingresso já comprado fica. (R03) | F03 |
| X-06 | F01 → F04 | A chave de parceiro documentada funciona no ambiente recém-subido, sem configuração extra. | F04 |
| X-07 | F02 → F04 | Evento criado e publicado na interface aparece na API com `priceCents` e `startsAt` iguais aos informados; antes de publicar, não aparece. (R02) | F04 |
| X-08 | F03 → F04 | Vitrine e API disputam as mesmas vagas: compra em um canal reduz `availableSeats` e pode esgotar o outro. (R05, R07) | F04 |
| X-09 | F03 → F04 | A compra da API recebe a resposta do gateway: `pending` vira `confirmed` ou `declined`, e a recusa devolve a vaga na listagem. (R08) | F04 |
| X-10 | F01 → F05 | Participante e visitante não fazem check-in: a requisição direta é negada e a entrada não é registrada. (R13) | F05 |
| X-11 | F02 → F05 | Código válido de um evento, usado na página de gestão de outro evento, resulta em `Ingresso inválido para este evento`. (R04, R10) | F05 |
| X-12 | F03 → F05 | O código mostrado em "Meus ingressos" libera a entrada depois da aprovação do gateway; antes dela, ou se recusado, resulta em `Ingresso não confirmado`. (R08, R09, R10) | F05 |
| X-13 | F01 → F06 | Participante e visitante não cancelam evento: a requisição direta é negada e o evento continua publicado. (R13) | F06 |
| X-14 | F02 → F06 | Evento cancelado some da vitrine e do endereço público, e não volta por edição nem publicação. (R02, R11) | F06 |
| X-15 | F03 → F06 | Gateway que responde depois do cancelamento, aprovando ou recusando, não muda o ingresso cancelado. (R08, R11) | F06 |
| X-16 | F01 → F07 | Com a sessão de outro organizador, do participante e sem sessão, o endereço da gestão não exibe nenhum número do painel. (R13) | F07 |
| X-17 | F02 → F07 | O painel aparece na página de gestão e reflete a lotação editada em Vagas disponíveis. (R03, R04, R12) | F07 |
| X-18 | F03 → F07 | Compra pendente e depois confirmada move o ingresso de Pendentes para Confirmados e só então entra na Receita; com troca de preço no meio, cada compra soma o que pagou. (R03, R08, R12) | F07 |
| X-19 | F04 → F07 | Compras pela API contam no painel, no check-in e no cancelamento como as da vitrine. (R12) | F07 |
| X-20 | F05 → F07 | Check-in liberado soma 1 em Check-ins e não altera Confirmados nem Receita; tentativa repetida ou recusada não soma. (R10, R12) | F07 |
| X-21 | F06 → F07 | Depois do cancelamento: Confirmados 0, Pendentes 0, Check-ins 0 (mesmo com entradas já feitas), Vagas disponíveis 0, Receita R$ 0,00 e Estornados igual aos que estavam confirmados. (R05, R11, R12) | F07 |
| X-22 | F06 → F07 (com F04 e F05) | Depois do cancelamento feito na interface, o check-in responde `Evento cancelado`, a listagem da API não traz o evento, a compra responde `404` `event_not_available` e a consulta mostra `refunded`/`cancelled`. (R02, R10, R11) | F07 |

## Fora de escopo

- Deploy e qualquer ambiente além do local.
- Gateway de pagamento real, e-mail e notificações.
- App mobile e qualidade visual.
- Cadastro de organizador pelo produto; recuperação e troca de senha.
- Mais de um ingresso por compra, mapa de assentos, cancelamento ou transferência de ingresso pelo participante.
- Atualização em tempo real: recarregar a página basta.
- Desfazer check-in, exportar relatórios e múltiplos fusos (o produto usa America/Sao_Paulo).
- Gestão de chaves de parceiro (há uma, por configuração) e limite de requisições.
- Regra para evento cuja data já passou: o brief só exige data futura ao criar e ao editar. Ele segue publicado até o organizador cancelar, e um rascunho vencido ainda pode ser publicado.
