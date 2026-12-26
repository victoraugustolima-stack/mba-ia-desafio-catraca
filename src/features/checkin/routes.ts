import type { FastifyInstance } from 'fastify';
import type { Pool } from '../../db.ts';
import { field } from '../../lib/form.ts';
import { requireOrganizer } from '../auth/session.ts';
import { sendManagePage } from '../events/routes.ts';
import { CHECK_IN_MESSAGES, checkIn } from './checkin.ts';

export function registerCheckInRoutes(app: FastifyInstance, pool: Pool) {
  app.post<{ Params: { id: string } }>('/organizador/eventos/:id/checkin', { preHandler: requireOrganizer }, async (req, reply) => {
    const { id } = req.params;
    const result = await checkIn(pool, { eventId: id, organizerId: req.user!.id, code: field(req.body, 'codigo') });
    // Sem redirecionar, para a mensagem não ficar em URL. Reenviar a página só repete "já utilizado".
    return sendManagePage(pool, req, reply, id, { checkInMessage: CHECK_IN_MESSAGES[result] });
  });
}
