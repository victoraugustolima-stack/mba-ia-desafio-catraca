import { randomInt } from 'node:crypto';

const ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
// Sem 0/O e 1/I: o código é lido e digitado na porta do evento.
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const pick = (alphabet: string, length: number) =>
  Array.from({ length }, () => alphabet[randomInt(alphabet.length)]).join('');

export const newId = (prefix: 'usr' | 'evt' | 'tkt') => `${prefix}_${pick(ID_ALPHABET, 14)}`;
export const newTicketCode = () => pick(CODE_ALPHABET, 8);

/** Filtra IDs vindos da URL antes de chegarem ao banco. */
export const looksLikeId = (value: string) => /^[a-z]{3}_[a-z0-9]{1,32}$/.test(value);
