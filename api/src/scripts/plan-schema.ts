// Gera contracts/plan.schema.json a partir do schema zod usado para validar a saída da IA.
import { writeFileSync } from 'node:fs';
import { zodToJsonSchema } from 'zod-to-json-schema';
import { planOutputSchema } from '../domain/planner.js';
import { sqlClient } from '../db/client.js';

writeFileSync(new URL('../../../contracts/plan.schema.json', import.meta.url), JSON.stringify(zodToJsonSchema(planOutputSchema, 'PlanoGerado'), null, 2));
console.log('contracts/plan.schema.json gerado');
await sqlClient.end();
