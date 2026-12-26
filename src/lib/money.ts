/** Lê preço em reais (100 | 100,00 | 100.00 | 1.500,00) e devolve centavos, ou null. */
export function parsePriceCents(text: string): number | null {
  const plain = /^(\d+)(?:[.,](\d{1,2}))?$/.exec(text);
  const grouped = /^(\d{1,3}(?:\.\d{3})+)(?:,(\d{1,2}))?$/.exec(text);
  const match = plain ?? grouped;
  if (!match) return null;
  return Number(match[1]!.replaceAll('.', '')) * 100 + Number((match[2] ?? '').padEnd(2, '0'));
}

/** 150000 → "R$ 1.500,00", com espaço comum. */
export const formatPrice = (cents: number) =>
  `R$ ${(cents / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** 150000 → "1500,00", para o campo do formulário. */
export const priceInput = (cents: number) => (cents / 100).toFixed(2).replace('.', ',');
