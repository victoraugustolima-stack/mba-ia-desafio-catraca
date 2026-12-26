import cookie from '@fastify/cookie';
import formbody from '@fastify/formbody';
import Fastify, { type FastifyError, type FastifyInstance } from 'fastify';
import type { Config } from './config.ts';
import type { Pool } from './db.ts';
import { registerAuthRoutes } from './features/auth/routes.ts';
import { registerSession, requireOrganizer } from './features/auth/session.ts';
import { html } from './lib/html.ts';
import { notFound, page, send } from './lib/layout.ts';

export type Deps = { pool: Pool; config: Config };

export async function buildApp({ pool }: Deps, options: { logger?: boolean } = {}): Promise<FastifyInstance> {
  const app = Fastify({ logger: options.logger ? { level: 'warn' } : false });
  await app.register(cookie);
  await app.register(formbody);
  registerSession(app, pool);

  app.setErrorHandler<FastifyError>((error, req, reply) => {
    const status = error.statusCode ?? 500;
    if (status >= 500) req.log.error(error);
    return send(reply, page(req, status >= 500 ? 'Algo deu errado' : error.message, html`<p><a href="/">Voltar à vitrine</a></p>`), status);
  });
  app.setNotFoundHandler(() => {
    throw notFound();
  });

  app.get('/healthz', async () => {
    await pool.query('SELECT 1');
    return { ok: true };
  });

  registerAuthRoutes(app, pool);
  app.get('/', async (req, reply) => send(reply, page(req, 'Eventos', html`<p>Nenhum evento à venda.</p>`)));
  app.get('/organizador', { preHandler: requireOrganizer }, async (req, reply) =>
    send(reply, page(req, 'Meus eventos', html`<p>Nenhum evento.</p>`)),
  );
  return app;
}
