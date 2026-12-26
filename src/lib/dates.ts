// O produto trabalha em America/Sao_Paulo, sem horário de verão desde 2019: deslocamento fixo.
const OFFSET = '-03:00';
const OFFSET_MS = 3 * 3600 * 1000;

const localIso = (date: Date) => new Date(date.getTime() - OFFSET_MS).toISOString();

/** Lê o valor de um campo datetime-local; null se a data não existir. */
export function parseLocalDateTime(text: string): Date | null {
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d)?$/.test(text)) return null;
  const date = new Date(text + OFFSET);
  // Date aceita 31/02 e avança para março; a volta precisa dar no mesmo texto.
  return !Number.isNaN(date.getTime()) && localIso(date).startsWith(text) ? date : null;
}

export const dateTimeInput = (date: Date) => localIso(date).slice(0, 16);
export const toIso = (date: Date) => localIso(date).slice(0, 19) + OFFSET;
export const formatDateTime = (date: Date) =>
  date.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'long', timeStyle: 'short' });
