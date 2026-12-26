# F07: Painel e operação integrada — spec

Critérios: F07-C1 a F07-C5 e X-16 a X-22 no [PRD](../../PRD.md). Consome F01 (guarda), F02 (página de gestão), F03 (ingressos e vagas), F04 (vendas da API), F05 (`checked_in_at`) e F06 (`refunded`).

## Decisões

- Código em `src/features/dashboard/`; seção "Painel" no topo da página de gestão, em qualquer estado do evento.
- Uma única consulta agregada com `FILTER` por status, sem somas guardadas: o painel não tem estado próprio que possa divergir. Os seis números vêm do mesmo instante.
- Receita: `SUM(price_cents) FILTER (WHERE status = 'confirmed')`, sobre o valor pago gravado no ingresso.
- Check-ins: `status = 'confirmed' AND checked_in_at IS NOT NULL`. Entrada em evento cancelado deixa de contar porque o ingresso virou estornado.
- Vagas disponíveis usam `availableSeats` de F03, que devolve zero em evento cancelado.
- O canal de venda não entra na consulta.
- Cada número é um par `<dt>rótulo</dt><dd>valor</dd>`, com os rótulos exatos do brief. Receita no formato `R$ 1.500,00`, com espaço comum.
- `scripts/flow.sh` executa os passos 2 a 16 do fluxo do avaliador por HTTP, contra o produto no ar e no modo padrão, e falha na primeira divergência. Roda em container, sem Node na máquina.
