import { withTx, type Pool } from '../../db.ts';
import { findOwnedEvent } from '../events/model.ts';

export type CancelResult = { ok: true } | { ok: false; reason: 'not_found' | 'draft' | 'cancelled' };

/**
 * Cancela o evento e acerta os ingressos na mesma transação (R11).
 *
 * Os UPDATEs dos ingressos são comandos separados, depois da trava, de propósito: no READ COMMITTED
 * só assim eles enxergam a compra que terminou enquanto esta transação esperava. A compra que ficar
 * esperando a trava encontra o evento já cancelado.
 */
export async function cancelEvent(pool: Pool, { eventId, organizerId }: { eventId: string; organizerId: string }): Promise<CancelResult> {
  return withTx(pool, async (tx): Promise<CancelResult> => {
    const event = await findOwnedEvent(tx, eventId, organizerId, { lock: true });
    if (!event) return { ok: false, reason: 'not_found' };
    if (event.status !== 'published') return { ok: false, reason: event.status };

    await tx.query(`UPDATE events SET status = 'cancelled', cancelled_at = clock_timestamp() WHERE id = $1`, [event.id]);
    await tx.query(`UPDATE tickets SET status = 'refunded' WHERE event_id = $1 AND status = 'confirmed'`, [event.id]);
    await tx.query(`UPDATE tickets SET status = 'cancelled' WHERE event_id = $1 AND status = 'pending'`, [event.id]);
    return { ok: true };
  });
}
