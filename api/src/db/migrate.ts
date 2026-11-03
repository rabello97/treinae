import { migrate } from 'drizzle-orm/postgres-js/migrator';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { db, sqlClient } from './client.js';

const here = path.dirname(fileURLToPath(import.meta.url));
// funciona tanto em src/ (tsx) quanto em dist/ (node)
const folder = path.resolve(here, '../../drizzle');

export async function runMigrations() {
  await migrate(db, { migrationsFolder: folder });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  runMigrations()
    .then(() => { console.log('migrações aplicadas'); return sqlClient.end(); })
    .catch((e) => { console.error(e); process.exit(1); });
}
