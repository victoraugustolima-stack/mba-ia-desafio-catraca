import { withTx, type Pool } from '../../db.ts';
import { lockEvent } from '../events/model.ts';
import { looksLikeId, newId, newTicketCode } from '../../lib/ids.ts';
import { openCharge } from './gateway.ts';
import { countOccupied } from './seats.ts';

export type TicketStatus = 'pending' | 'confirmed' | 'declined' | 'cancelled' | 'refunded';

export const STATUS_LABELS: Record<TicketStatus, string> = {
  pending: 'pendente',
  confirmed: 'confirmado',
  declined: 'recusado',
  cancelled: 'cancelado',
  refunded: 'estornado',
};

export type PurchaseRequest = { eventId: string; cardNumber: string } & (
  | { channel: 'web'; buyerUserId: string; buyerEmail: string }
  | { channel: 'partner'; buyerUserId?: undefined; buyerEmail: string }
);

export type PurchaseResult =
  | { ok: true; ticket: { id: string; code: string; status: 'pending' } }
  | { ok: false; reason: 'invalid_card' | 'event_not_available' | 'sold_out' };

export const isCardNumber = (value: string) => /^[0-9]{16}$/.test(value);

/**
 * Única porta de venda, para a vitrine e para a API (R06, R07).
 *
 * A trava na linha do evento põe em fila as compras do mesmo evento. A contagem é um comando
 * separado, depois da trava, de propósito: no READ COMMITTED cada comando enxerga os commits
 * feitos até o seu início. Contar no mesmo SELECT do FOR UPDATE usaria a foto tirada antes da
 * espera e venderia a mesma vaga duas vezes.
 */
export async function purchaseTicket(pool: Pool, request: PurchaseRequest, delayScale: number): Promise<PurchaseResult> {
  if (!isCardNumber(request.cardNumber)) return { ok: false, reason: 'invalid_card' };
  if (!looksLikeId(request.eventId)) return { ok: false, reason: 'event_not_available' };

  return withTx(pool, async (tx): Promise<PurchaseResult> => {
    const event = await lockEvent(tx, request.eventId);
    if (event?.status !== 'published') return { ok: false, reason: 'event_not_available' };
    if ((await countOccupied(tx, event.id)) >= event.capacity) return { ok: false, reason: 'sold_out' };

    const id = newId('tkt');
    for (let attempt = 0; attempt < 5; attempt++) {
      const code = newTicketCode();
      const inserted = await tx.query(
        `INSERT INTO tickets (id, event_id, code, channel, buyer_user_id, buyer_email, price_cents)
         VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (code) DO NOTHING`,
        [id, event.id, code, request.channel, request.buyerUserId ?? null, request.buyerEmail, event.price_cents],
      );
      if (!inserted.rowCount) continue;
      await openCharge(tx, id, request.cardNumber, delayScale);
      return { ok: true, ticket: { id, code, status: 'pending' } };
    }
    throw new Error('não foi possível gerar um código de ingresso único');
  });
}
