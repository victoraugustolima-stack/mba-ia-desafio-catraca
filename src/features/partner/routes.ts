import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyError, FastifyInstance } from 'fastify';
import type { Config } from '../../config.ts';
import type { Pool } from '../../db.ts';
import { toIso } from '../../lib/dates.ts';
import { isEmail } from '../../lib/form.ts';
import { looksLikeId } from '../../lib/ids.ts';
import { isCardNumber, purchaseTicket, type TicketStatus } from '../purchases/purchase.ts';
import { listEventsOnSale } from '../purchases/seats.ts';

const sha256 = (text: string) => createHash('sha256').update(text).digest();

/** Como cada recusa da venda aparece no contrato. */
const REJECTIONS = {
  invalid_card: { status: 422, error: 'invalid_request' },
  event_not_available: { status: 404, error: 'event_not_available' },
  sold_out: { status: 409, error: 'sold_out' },
} as const;

/** Corpo da compra, ou null se inválido. Sem aparar nem converter: o parceiro manda o valor exato. */
function parsePurchase(body: unknown): { buyerEmail: string; cardNumber: string } | null {
  const { buyerEmail, cardNumber } = (body ?? {}) as Record<string, unknown>;
  if (typeof buyerEmail !== 'string' || !isEmail(buyerEmail)) return null;
  if (typeof cardNumber !== 'string' || !isCardNumber(cardNumber)) return null;
  return { buyerEmail, cardNumber };
}

/** API de parceiros (contrato fixo do brief). Registre com prefixo: hooks e erros em JSON valem só aqui. */
export async function partnerApi(app: FastifyInstance, { pool, config }: { pool: Pool; config: Config }) {
  const expectedKey = sha256(config.partnerApiKey);

  // Em onRequest, antes de ler o corpo: sem chave é 401 mesmo com JSON quebrado.
  app.addHook('onRequest', async (req, reply) => {
    const key = req.headers['x-api-key'];
    if (typeof key !== 'string' || !timingSafeEqual(sha256(key), expectedKey)) {
      return reply.code(401).send({ error: 'unauthorized' });
    }
  });

  // Só JSON: sem isto, o formulário das páginas também seria aceito como corpo.
  app.removeContentTypeParser('application/x-www-form-urlencoded');

  app.setErrorHandler<FastifyError>((error, req, reply) => {
    // Erros 4xx do Fastify aqui são de leitura do corpo: JSON quebrado, vazio, grande demais ou de outro tipo.
    if ((error.statusCode ?? 500) < 500) return reply.code(422).send({ error: 'invalid_request' });
    req.log.error(error);
    return reply.code(500).send({ error: 'internal_error' });
  });
  app.setNotFoundHandler((_req, reply) => reply.code(404).send({ error: 'not_found' }));

  app.get('/events', async () =>
    (await listEventsOnSale(pool)).map((event) => ({
      id: event.id,
      name: event.name,
      startsAt: toIso(event.starts_at),
      priceCents: event.price_cents,
      availableSeats: event.available,
    })),
  );

  app.post<{ Params: { id: string } }>('/events/:id/purchases', async (req, reply) => {
    const purchase = parsePurchase(req.body);
    if (!purchase) return reply.code(422).send({ error: 'invalid_request' });
    const result = await purchaseTicket(pool, { eventId: req.params.id, channel: 'partner', ...purchase }, config.gatewayDelayScale);
    if (!result.ok) {
      const { status, error } = REJECTIONS[result.reason];
      return reply.code(status).send({ error });
    }
    const { id, code, status } = result.ticket;
    return reply.code(202).send({ ticketId: id, code, status });
  });

  app.get<{ Params: { id: string } }>('/tickets/:id', async (req, reply) => {
    const { id } = req.params;
    const { rows } = looksLikeId(id)
      ? await pool.query<{ event_id: string; code: string; status: TicketStatus; checked_in: boolean }>(
          'SELECT event_id, code, status, checked_in_at IS NOT NULL AS checked_in FROM tickets WHERE id = $1',
          [id],
        )
      : { rows: [] };
    const ticket = rows[0];
    if (!ticket) return reply.code(404).send({ error: 'ticket_not_found' });
    return { ticketId: id, code: ticket.code, eventId: ticket.event_id, status: ticket.status, checkedIn: ticket.checked_in };
  });
}
