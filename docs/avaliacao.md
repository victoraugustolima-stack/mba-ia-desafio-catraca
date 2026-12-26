# Protocolo de avaliação

Quem implementou não avalia. Cada avaliação é feita por um agente novo, de contexto vazio, que recebe só: o ID da feature, o commit e este arquivo.

## Como avaliar

1. Clone o repositório no commit indicado em uma pasta nova. Não use a pasta do implementador.
2. Leia `docs/brief.md`, o PRD e o `contrato.md` da feature. Não leia plano, mensagens de commit nem descrição de PR: eles contam a versão do implementador.
3. Suba o ambiente com as variáveis dos pré-requisitos do contrato.
4. Exercite **todos** os itens contra o produto no ar. Teste automatizado do projeto não serve de evidência, exceto quando o item pede. Tente quebrar: o objetivo é achar o que falha.
5. Não corrija nada. Se algo falha, registre o que fez, o que esperava e o que viu.
6. Aponte também violações do brief que o contrato não cobriu.
7. Derrube o ambiente com o `down.sh` e apague o clone.

## Relatório

Um arquivo novo por avaliação, em `docs/features/<feature>/avaliacoes/NN.md`, começando em `01`. Depois de commitado, nunca é alterado; nova avaliação é novo arquivo.

```markdown
# Avaliação NN: Fxx

- Data: AAAA-MM-DD HH:MM (fuso)
- Commit avaliado: <hash completo>
- Ferramenta e modelo: <ferramenta>, <modelo>
- Avaliador: agente separado do implementador, sem acesso ao contexto dele
- Veredito: APROVADO | REPROVADO

## Itens

### CT-01: APROVADO | REPROVADO
<comando e saída real, resumida, que sustentam o veredito>

## Observações
<achados fora do contrato, com gravidade>
```

O veredito geral só é `APROVADO` se todos os itens forem.
