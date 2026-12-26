import { buildApp } from './app.ts';
import { loadConfig } from './config.ts';
import { createPool, migrate } from './db.ts';
import { seed } from './seed.ts';

const config = loadConfig();
const pool = createPool(config.databaseUrl);
await migrate(pool);
await seed(pool);

const app = await buildApp({ pool, config }, { logger: true });
await app.listen({ host: '0.0.0.0', port: config.port });
console.log(`Catraca ouvindo na porta ${config.port}`);

for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.once(signal, async () => {
    await app.close();
    await pool.end();
    process.exit(0);
  });
}
