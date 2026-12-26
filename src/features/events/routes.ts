import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { withTx, type Pool } from '../../db.ts';
import { newId } from '../../lib/ids.ts';
import { notFound, send } from '../../lib/layout.ts';
import { requireOrganizer } from '../auth/session.ts';
import { loadPanel } from '../dashboard/panel.ts';
import { countOccupied, listEventsOnSale } from '../purchases/seats.ts';
import * as events from './model.ts';
import { managePage, newEventPage, organizerPage, showcasePage, type ManageView } from './views.ts';

type ById = { Params: { id: string } };

const CANCELLED = 'Evento cancelado não pode ser alterado';

/** Responde com a página de gestão no estado atual do banco. */
export async function sendManagePage(pool: Pool, req: FastifyRequest, reply: FastifyReply, id: string, view: ManageView = {}, status = 200) {
  const event = await events.findOwnedEvent(pool, id, req.user!.id);
  if (!event) throw notFound();
  return send(reply, managePage(req, event, await loadPanel(pool, event), view), status);
}

export function registerEventRoutes(app: FastifyInstance, pool: Pool) {
  app.get('/', async (req, reply) => send(reply, showcasePage(req, await listEventsOnSale(pool))));

  const organizer = { preHandler: requireOrganizer };

  app.get('/organizador', organizer, async (req, reply) =>
    send(reply, organizerPage(req, await events.listOwnedEvents(pool, req.user!.id))),
  );

  app.get('/organizador/eventos/novo', organizer, async (req, reply) => send(reply, newEventPage(req)));

  app.post('/organizador/eventos', organizer, async (req, reply) => {
    const form = events.readEventForm(req.body);
    const parsed = events.parseEventForm(form);
    if ('errors' in parsed) return send(reply, newEventPage(req, form, parsed.errors), 422);
    const { name, starts_at, venue, capacity, price_cents } = parsed.data;
    const id = newId('evt');
    await pool.query(
      `INSERT INTO events (id, organizer_id, name, starts_at, venue, capacity, price_cents) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [id, req.user!.id, name, starts_at, venue, capacity, price_cents],
    );
    return reply.redirect(`/organizador/eventos/${id}`, 303);
  });

  app.get<ById>('/organizador/eventos/:id', organizer, (req, reply) => sendManagePage(pool, req, reply, req.params.id));

  app.post<ById>('/organizador/eventos/:id', organizer, async (req, reply) => {
    const { id } = req.params;
    const form = events.readEventForm(req.body);
    const rejected = await withTx(pool, async (tx): Promise<{ view: ManageView; status: number } | null> => {
      const event = await events.findOwnedEvent(tx, id, req.user!.id, { lock: true });
      if (!event) throw notFound();
      if (event.status === 'cancelled') return { view: { actionError: CANCELLED }, status: 409 };
      const parsed = events.parseEventForm(form);
      if ('errors' in parsed) return { view: { form, errors: parsed.errors }, status: 422 };
      const { name, starts_at, venue, capacity, price_cents } = parsed.data;
      const occupied = await countOccupied(tx, id);
      if (capacity < occupied) {
        return { view: { form, errors: [`A lotação não pode ser menor que as vagas ocupadas (${occupied})`] }, status: 422 };
      }
      await tx.query(
        `UPDATE events SET name = $2, starts_at = $3, venue = $4, capacity = $5, price_cents = $6 WHERE id = $1`,
        [id, name, starts_at, venue, capacity, price_cents],
      );
      return null;
    });
    if (rejected) return sendManagePage(pool, req, reply, id, rejected.view, rejected.status);
    return reply.redirect(`/organizador/eventos/${id}`, 303);
  });

  app.post<ById>('/organizador/eventos/:id/publicar', organizer, async (req, reply) => {
    const { id } = req.params;
    const status = await withTx(pool, async (tx) => {
      const event = await events.findOwnedEvent(tx, id, req.user!.id, { lock: true });
      if (!event) throw notFound();
      await tx.query(`UPDATE events SET status = 'published', published_at = now() WHERE id = $1 AND status = 'draft'`, [id]);
      return event.status;
    });
    if (status === 'cancelled') return sendManagePage(pool, req, reply, id, { actionError: CANCELLED }, 409);
    return reply.redirect(`/organizador/eventos/${id}`, 303);
  });
}
