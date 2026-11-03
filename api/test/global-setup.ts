import postgres from 'postgres';

// Banco de teste limpo a cada execução; migrações e seed rodam no primeiro arquivo.
export default async function setup() {
  const url = process.env.TEST_DATABASE_URL ?? 'postgres://treinae:treinae@localhost:5432/treinae_test';
  const sql = postgres(url, { onnotice: () => {} });
  await sql.unsafe('drop schema if exists public cascade; drop schema if exists drizzle cascade; create schema public;');
  await sql.end();
}
