import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Config } from '../../config.ts';
import type { Pool } from '../../db.ts';
import { formatDateTime } from '../../lib/dates.ts';
import { field } from '../../lib/form.ts';
import { html } from '../../lib/html.ts';
import { errorText, notFound, page, send } from '../../lib/layout.ts';
import { requireParticipant } from '../auth/session.ts';
import { findPublishedEvent } from '../events/model.ts';
import { eventPage } from '../events/views.ts';
import { purchaseTicket, STATUS_LABELS, type TicketStatus } from './purchase.ts';
import { availableSeats, countOccupied } from './seats.ts';

export const SOLD_OUT = 'Ingressos esgotados';

function purchaseSection(req: FastifyRequest, eventId: string, available: number, error?: string) {
  if (available === 0) return html`<p class="error" role="alert">${SOLD_OUT}</p>`;
  if (!req.user) return html`<p><a href="/entrar?next=/eventos/${eventId}">Entre na sua conta para comprar</a></p>`;
  if (req.user.role !== 'participant') return html`<p>Entre com uma conta de participante para comprar.</p>`;
  return html`<h2>Comprar ingresso</h2>${errorText(error)}
<form method="post" action="/eventos/${eventId}/comprar" novalidate>
<label>Número do cartão (16 dígitos) <input name="cartao" inputmode="numeric" autocomplete="cc-number" maxlength="16" required></label>
<button>Comprar</button></form>`;
}

export function registerPurchaseRoutes(app: FastifyInstance, pool: Pool, config: Config) {
  /** Página pública do evento com a compra, no estado atual do banco. */
  async function renderEvent(req: FastifyRequest, id: string, error?: string) {
    const event = await findPublishedEvent(pool, id);
    if (!event) throw notFound();
    const available = availableSeats(event, await countOccupied(pool, id));
    return eventPage(req, event, purchaseSection(req, id, available, error));
  }

  app.get<{ Params: { id: string } }>('/eventos/:id', async (req, reply) => send(reply, await renderEvent(req, req.params.id)));

  app.post<{ Params: { id: string } }>('/eventos/:id/comprar', { preHandler: requireParticipant }, async (req, reply) => {
    const user = req.user!;
    const result = await purchaseTicket(
      pool,
      { eventId: req.params.id, cardNumber: field(req.body, 'cartao'), channel: 'web', buyerUserId: user.id, buyerEmail: user.email },
      config.gatewayDelayScale,
    );
    if (result.ok) return reply.redirect('/meus-ingressos', 303);
    if (result.reason === 'event_not_available') throw notFound();
    const [status, message] = result.reason === 'sold_out' ? [409, SOLD_OUT] : [422, 'O número do cartão precisa ter 16 dígitos'];
    return send(reply, await renderEvent(req, req.params.id, message), status);
  });

  app.get('/meus-ingressos', { preHandler: requireParticipant }, async (req, reply) => {
    const { rows } = await pool.query<{ code: string; status: TicketStatus; name: string; starts_at: Date; venue: string }>(
      `SELECT t.code, t.status, e.name, e.starts_at, e.venue FROM tickets t JOIN events e ON e.id = t.event_id
       WHERE t.buyer_user_id = $1 ORDER BY t.created_at DESC`,
      [req.user!.id],
    );
    const table = html`<section><table><thead><tr><th>Evento</th><th>Status</th><th>Código</th></tr></thead><tbody>
${rows.map((t) => html`<tr><td>${t.name}<br><small>${formatDateTime(t.starts_at)} · ${t.venue}</small></td><td>${STATUS_LABELS[t.status]}</td><td><code>${t.code}</code></td></tr>`)}
</tbody></table></section>`;
    return send(reply, page(req, 'Meus ingressos', rows.length ? table : html`<p>Você ainda não comprou ingressos.</p>`));
  });
}
