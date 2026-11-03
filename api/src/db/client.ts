import postgres from 'postgres';
import { drizzle } from 'drizzle-orm/postgres-js';
import { config } from '../config.js';
import * as schema from './schema.js';

export const sqlClient = postgres(config.DATABASE_URL, {
  max: 10,
  onnotice: () => {},
  // Railway e outros provedores exigem SSL fora da rede interna
  ssl: /sslmode=require/.test(config.DATABASE_URL) ? 'require' : undefined,
});

export const db = drizzle(sqlClient, { schema, casing: 'snake_case' });
export type DB = typeof db;
export type Tx = Parameters<Parameters<DB['transaction']>[0]>[0];
export { schema };
