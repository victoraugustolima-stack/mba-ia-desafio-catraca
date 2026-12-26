import type { Db } from '../../db.ts';
import type { Event } from '../events/model.ts';

const OCCUPYING = `('pending', 'confirmed')`;

/** Vagas ocupadas (R05). Para decidir venda ou lotação, chame depois de travar o evento. */
export async function countOccupied(db: Db, eventId: string): Promise<number> {
  const { rows } = await db.query<{ n: number }>(
    `SELECT count(*)::int AS n FROM tickets WHERE event_id = $1 AND status IN ${OCCUPYING}`,
    [eventId],
  );
  return rows[0]!.n;
}

/** Vagas disponíveis (R05): zero em evento cancelado. */
export const availableSeats = (event: Pick<Event, 'capacity' | 'status'>, occupied: number) =>
  event.status === 'cancelled' ? 0 : Math.max(0, event.capacity - occupied);

export type EventOnSale = Event & { available: number };

/** Eventos publicados com as vagas, em uma consulta só: um único instante para a lista toda. */
export async function listEventsOnSale(db: Db): Promise<EventOnSale[]> {
  const { rows } = await db.query<Event & { occupied: number }>(
    `SELECT e.id, e.organizer_id, e.name, e.starts_at, e.venue, e.capacity, e.price_cents, e.status,
            (SELECT count(*)::int FROM tickets t WHERE t.event_id = e.id AND t.status IN ${OCCUPYING}) AS occupied
     FROM events e WHERE e.status = 'published' ORDER BY e.starts_at, e.id`,
  );
  return rows.map(({ occupied, ...event }) => ({ ...event, available: availableSeats(event, occupied) }));
}
