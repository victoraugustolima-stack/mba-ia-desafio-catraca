import type { FastifyInstance } from 'fastify';
import type { Pool } from '../../db.ts';
import { notFound } from '../../lib/layout.ts';
import { requireOrganizer } from '../auth/session.ts';
import { sendManagePage } from '../events/routes.ts';
import { cancelEvent } from './cancel.ts';

const REFUSED = {
  draft: 'Só evento publicado pode ser cancelado',
  cancelled: 'O evento já está cancelado',
};

export function registerCancellationRoutes(app: FastifyInstance, pool: Pool) {
  app.post<{ Params: { id: string } }>('/organizador/eventos/:id/cancelar', { preHandler: requireOrganizer }, async (req, reply) => {
    const { id } = req.params;
    const result = await cancelEvent(pool, { eventId: id, organizerId: req.user!.id });
    if (result.ok) return reply.redirect(`/organizador/eventos/${id}`, 303);
    if (result.reason === 'not_found') throw notFound();
    return sendManagePage(pool, req, reply, id, { actionError: REFUSED[result.reason] }, 409);
  });
}
