import cookie from '@fastify/cookie';
import formbody from '@fastify/formbody';
import Fastify, { type FastifyError, type FastifyInstance } from 'fastify';
import type { Config } from './config.ts';
import type { Pool } from './db.ts';
import { registerAuthRoutes } from './features/auth/routes.ts';
import { registerSession } from './features/auth/session.ts';
import { registerCancellationRoutes } from './features/cancellation/routes.ts';
import { registerCheckInRoutes } from './features/checkin/routes.ts';
import { registerEventRoutes } from './features/events/routes.ts';
import { partnerApi } from './features/partner/routes.ts';
import { startGatewayDelivery } from './features/purchases/gateway.ts';
import { registerPurchaseRoutes } from './features/purchases/routes.ts';
import { html } from './lib/html.ts';
import { notFound, page, send } from './lib/layout.ts';

export type Deps = { pool: Pool; config: Config };

export async function buildApp({ pool, config }: Deps, options: { logger?: boolean } = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: options.logger ? { level: 'warn' } : false,
    // ID comprido demais na URL chega à rota e vira "não encontrado", em vez do 414 do roteador.
    routerOptions: { maxParamLength: 16_384 },
  });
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
  registerEventRoutes(app, pool);
  registerCheckInRoutes(app, pool);
  registerPurchaseRoutes(app, pool, config);
  registerCancellationRoutes(app, pool);
  await app.register(partnerApi, { prefix: '/api/partner', pool, config });

  let stopGateway: (() => Promise<void>) | undefined;
  app.addHook('onReady', async () => void (stopGateway = startGatewayDelivery(pool, app.log)));
  app.addHook('onClose', async () => stopGateway?.());
  return app;
}
