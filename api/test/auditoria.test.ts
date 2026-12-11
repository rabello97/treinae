import { describe, expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';

// Auditoria nutricional (scripts/audit-cardapio.ts): 6 perfis × 7 preferências × semana inteira.
// Reprova se alguma restrição for violada, se a meta for insegura ou se mais de 1% das conferências falhar.
describe('auditoria nutricional do cardápio', () => {
  it('passa nos critérios', () => {
    let out = '';
    try { out = execFileSync('npx', ['tsx', 'scripts/audit-cardapio.ts'], { encoding: 'utf8', cwd: new URL('..', import.meta.url).pathname }); }
    catch (e: any) { out = e.stdout; throw new Error(out); }
    expect(out).toMatch(/taxa de acerto: (99|100)\./);
  }, 120_000);
});
