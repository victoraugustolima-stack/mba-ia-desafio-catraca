import type { Db, Tx } from '../../db.ts';
import { parseLocalDateTime } from '../../lib/dates.ts';
import { field } from '../../lib/form.ts';
import { looksLikeId } from '../../lib/ids.ts';
import { parsePriceCents } from '../../lib/money.ts';

export type EventStatus = 'draft' | 'published' | 'cancelled';

export type Event = {
  id: string;
  organizer_id: string;
  name: string;
  starts_at: Date;
  venue: string;
  capacity: number;
  price_cents: number;
  status: EventStatus;
};

export type EventData = Pick<Event, 'name' | 'starts_at' | 'venue' | 'capacity' | 'price_cents'>;

const COLUMNS = 'id, organizer_id, name, starts_at, venue, capacity, price_cents, status';
const MAX_INT = 2_147_483_647;

/** Evento do organizador, ou null. `lock` exige transação e abre o protocolo de trava por evento. */
export async function findOwnedEvent(db: Db, id: string, organizerId: string, options: { lock?: boolean } = {}) {
  if (!looksLikeId(id)) return null;
  const { rows } = await db.query<Event>(
    `SELECT ${COLUMNS} FROM events WHERE id = $1 AND organizer_id = $2 ${options.lock ? 'FOR UPDATE' : ''}`,
    [id, organizerId],
  );
  return rows[0] ?? null;
}

export async function findPublishedEvent(db: Db, id: string) {
  if (!looksLikeId(id)) return null;
  const { rows } = await db.query<Event>(`SELECT ${COLUMNS} FROM events WHERE id = $1 AND status = 'published'`, [id]);
  return rows[0] ?? null;
}

/** Primeiro passo de toda transação que muda ocupação, lotação, estado do evento ou ingresso. */
export async function lockEvent(tx: Tx, id: string) {
  const { rows } = await tx.query<Event>(`SELECT ${COLUMNS} FROM events WHERE id = $1 FOR UPDATE`, [id]);
  return rows[0] ?? null;
}

export async function listOwnedEvents(db: Db, organizerId: string) {
  const { rows } = await db.query<Event>(`SELECT ${COLUMNS} FROM events WHERE organizer_id = $1 ORDER BY starts_at, id`, [
    organizerId,
  ]);
  return rows;
}

/** Texto digitado no formulário, devolvido como veio quando há erro. */
export type EventForm = { nome: string; inicio: string; local: string; lotacao: string; preco: string };

export const readEventForm = (body: unknown): EventForm => ({
  nome: field(body, 'nome'),
  inicio: field(body, 'inicio'),
  local: field(body, 'local'),
  lotacao: field(body, 'lotacao'),
  preco: field(body, 'preco'),
});

/** Valida R01. Devolve os dados prontos para gravar ou a lista de erros. */
export function parseEventForm(form: EventForm, now = new Date()): { data: EventData } | { errors: string[] } {
  const starts_at = parseLocalDateTime(form.inicio);
  const capacity = /^\d+$/.test(form.lotacao) ? Number(form.lotacao) : 0;
  const price_cents = parsePriceCents(form.preco) ?? 0;

  const errors: string[] = [];
  if (!form.nome) errors.push('Informe o nome');
  if (!form.local) errors.push('Informe o local');
  if (!starts_at) errors.push('Informe uma data e hora de início válidas');
  else if (starts_at <= now) errors.push('A data de início precisa estar no futuro');
  if (capacity < 1 || capacity > MAX_INT) errors.push('A lotação precisa ser um número inteiro, no mínimo 1');
  if (price_cents < 1 || price_cents > MAX_INT) errors.push('O preço precisa ser um valor em reais maior que zero');

  if (errors.length || !starts_at) return { errors };
  return { data: { name: form.nome, venue: form.local, starts_at, capacity, price_cents } };
}
