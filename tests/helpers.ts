import { randomBytes } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.ts';
import { loadConfig, type Config } from '../src/config.ts';
import { createPool, migrate, type Pool } from '../src/db.ts';
import { seed, SEED } from '../src/seed.ts';

export { SEED };

/** Navegador mínimo: guarda cookies e envia formulários, sem abrir porta. */
export class Client {
  private cookies = new Map<string, string>();
  private app: FastifyInstance;
  constructor(app: FastifyInstance) {
    this.app = app;
  }

  private async request(method: 'GET' | 'POST', url: string, form?: Record<string, string>) {
    const res = await this.app.inject({
      method,
      url,
      headers: {
        cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '),
        ...(form && { 'content-type': 'application/x-www-form-urlencoded' }),
      },
      ...(form && { payload: new URLSearchParams(form).toString() }),
    });
    for (const c of res.cookies) this.cookies.set(c.name, c.value);
    return { status: res.statusCode, body: res.body, location: res.headers.location as string | undefined };
  }

  get(url: string) {
    return this.request('GET', url);
  }
  post(url: string, form: Record<string, string> = {}) {
    return this.request('POST', url, form);
  }
}

export type TestEnv = {
  app: FastifyInstance;
  pool: Pool;
  config: Config;
  visitor(): Client;
  login(user: { email: string; password: string }): Promise<Client>;
  close(): Promise<void>;
};

/** App completo sobre um banco novo, só deste arquivo de teste. */
export async function createTestEnv(overrides: Partial<Config> = {}): Promise<TestEnv> {
  const base = loadConfig();
  const name = `test_${randomBytes(6).toString('hex')}`;
  const admin = createPool(base.databaseUrl);
  await admin.query(`CREATE DATABASE ${name}`);
  const url = new URL(base.databaseUrl);
  url.pathname = `/${name}`;

  const config = { ...base, gatewayDelayScale: 0.01, ...overrides, databaseUrl: url.href };
  const pool = createPool(config.databaseUrl);
  await migrate(pool);
  await seed(pool);
  const app = await buildApp({ pool, config });
  await app.ready();

  return {
    app,
    pool,
    config,
    visitor: () => new Client(app),
    async login(user) {
      const client = new Client(app);
      const res = await client.post('/entrar', { email: user.email, senha: user.password });
      if (res.status !== 303) throw new Error(`login falhou: ${res.status}`);
      return client;
    },
    async close() {
      await app.close();
      await pool.end();
      await admin.query(`DROP DATABASE ${name} WITH (FORCE)`);
      await admin.end();
    },
  };
}

/** Repete até a condição valer ou o prazo acabar. */
export async function waitFor<T>(probe: () => Promise<T | false | null | undefined>, timeoutMs = 5000): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await probe();
    if (value) return value;
    if (Date.now() > deadline) throw new Error('waitFor: prazo esgotado');
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}
