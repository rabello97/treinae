// Gera contracts/openapi.json a partir das rotas (fonte única para back e front).
import { writeFileSync } from 'node:fs';
import { buildApp } from '../app.js';
import { sqlClient } from '../db/client.js';

const app = await buildApp({ logger: false });
await app.ready();
const spec = app.swagger();
writeFileSync(new URL('../../../contracts/openapi.json', import.meta.url), JSON.stringify(spec, null, 2));
console.log(`contracts/openapi.json: ${Object.keys((spec as any).paths).length} rotas`);
await app.close();
await sqlClient.end();
