import { withTx, type Pool } from '../../db.ts';
import { notFound } from '../../lib/layout.ts';
import { findOwnedEvent } from '../events/model.ts';
import type { TicketStatus } from '../purchases/purchase.ts';

export type CheckInResult = 'invalid' | 'event_cancelled' | 'not_confirmed' | 'already_used' | 'admitted';

export const CHECK_IN_MESSAGES: Record<CheckInResult, string> = {
  invalid: 'Ingresso inválido para este evento',
  event_cancelled: 'Evento cancelado',
  not_confirmed: 'Ingresso não confirmado',
  already_used: 'Ingresso já utilizado',
  admitted: 'Entrada liberada',
};

/**
 * Check-in de um código (R10): a primeira situação verdadeira, nesta ordem, define o resultado.
 *
 * O ingresso é lido em um comando separado, depois da trava do evento: assim enxerga o check-in,
 * a resposta do gateway ou o cancelamento que tenha acabado de liberar a trava.
 */
export async function checkIn(pool: Pool, request: { eventId: string; organizerId: string; code: string }): Promise<CheckInResult> {
  return withTx(pool, async (tx): Promise<CheckInResult> => {
    const event = await findOwnedEvent(tx, request.eventId, request.organizerId, { lock: true });
    if (!event) throw notFound();
    const { rows } = await tx.query<{ id: string; status: TicketStatus; checked_in_at: Date | null }>(
      'SELECT id, status, checked_in_at FROM tickets WHERE code = $1 AND event_id = $2',
      [request.code.trim().toUpperCase(), event.id],
    );
    const ticket = rows[0];
    if (!ticket) return 'invalid';
    if (event.status === 'cancelled') return 'event_cancelled';
    if (ticket.status !== 'confirmed') return 'not_confirmed';
    if (ticket.checked_in_at) return 'already_used';
    await tx.query(
      `UPDATE tickets SET checked_in_at = now() WHERE id = $1 AND status = 'confirmed' AND checked_in_at IS NULL`,
      [ticket.id],
    );
    return 'admitted';
  });
}
