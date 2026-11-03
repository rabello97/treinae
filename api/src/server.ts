import { buildApp } from './app.js';
import { config } from './config.js';
import { runMigrations } from './db/migrate.js';
import { seedIfEmpty } from './seed/index.js';
import { startWorker } from './jobs/worker.js';

const app = await buildApp();
await runMigrations();
await seedIfEmpty(app.log);
if (config.RUN_WORKER === 'true') startWorker(app.log);
await app.listen({ port: config.PORT, host: '0.0.0.0' });

const stop = async () => { await app.close(); process.exit(0); };
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
