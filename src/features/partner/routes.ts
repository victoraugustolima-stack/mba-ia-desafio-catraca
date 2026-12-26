import { createHash, timingSafeEqual } from 'node:crypto';
import type { FastifyError, FastifyInstance } from 'fastify';
import type { Config } from '../../config.ts';
import type { Pool } from '../../db.ts';
import { toIso } from '../../lib/dates.ts';
import { listEventsOnSale } from '../purchases/seats.ts';

const sha256 = (text: string) => createHash('sha256').update(text).digest();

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
}
