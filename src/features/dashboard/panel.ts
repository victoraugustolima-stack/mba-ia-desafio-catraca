import type { Db } from '../../db.ts';
import type { Event } from '../events/model.ts';
import { availableSeats } from '../purchases/seats.ts';

export type Panel = {
  confirmed: number;
  pending: number;
  checkedIn: number;
  available: number;
  revenueCents: number;
  refunded: number;
};

/**
 * Números do painel (R12), sempre calculados dos ingressos: nada é guardado que possa divergir.
 * O canal de venda não entra na conta; vitrine e API valem igual.
 */
export async function loadPanel(db: Db, event: Event): Promise<Panel> {
  // Uma consulta só, inclusive o estado e a lotação: todos os números são do mesmo instante.
  const { rows } = await db.query<{
    status: Event['status']; capacity: number; confirmed: number; pending: number; checked_in: number; refunded: number; revenue: string;
  }>(
    `SELECT e.status, e.capacity,
            count(t.id) FILTER (WHERE t.status = 'confirmed')::int AS confirmed,
            count(t.id) FILTER (WHERE t.status = 'pending')::int AS pending,
            count(t.id) FILTER (WHERE t.status = 'confirmed' AND t.checked_in_at IS NOT NULL)::int AS checked_in,
            count(t.id) FILTER (WHERE t.status = 'refunded')::int AS refunded,
            coalesce(sum(t.price_cents) FILTER (WHERE t.status = 'confirmed'), 0) AS revenue
     FROM events e LEFT JOIN tickets t ON t.event_id = e.id WHERE e.id = $1 GROUP BY e.id`,
    [event.id],
  );
  const row = rows[0]!;
  return {
    confirmed: row.confirmed,
    pending: row.pending,
    checkedIn: row.checked_in,
    available: availableSeats(row, row.confirmed + row.pending),
    revenueCents: Number(row.revenue),
    refunded: row.refunded,
  };
}
