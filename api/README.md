# Treinaê — API

Backend do Treinaê em **Node 22 + TypeScript**, com **Fastify 5**, **Drizzle ORM** e **PostgreSQL 16**. A especificação tela a tela está em [`../docs/BACKEND.md`](../docs/BACKEND.md) e o contrato gerado em [`../contracts/openapi.json`](../contracts/openapi.json).

## Rodar

```bash
cp .env.example .env            # ajuste DATABASE_URL se precisar
docker compose -f ../infra/docker-compose.yml up -d db
npm install
npm run dev                     # http://localhost:3000 (aplica migrações e popula o catálogo)
```

| Script | O que faz |
| --- | --- |
| `npm run dev` | servidor com recarga automática |
| `npm test` | 40 testes de integração contra um Postgres real (`TEST_DATABASE_URL`, padrão `treinae_test`) |
| `npm run typecheck` | checagem de tipos |
| `npm run build` / `npm start` | build de produção e execução |
| `npm run db:generate` | gera migração depois de mudar `src/db/schema.ts` |
| `npm run db:seed` | repopula catálogo de exercícios, TACO e documentos legais |
| `npm run contracts` | regenera `contracts/openapi.json` e `contracts/plan.schema.json` |

## Estrutura

```
src/
├── app.ts              # Fastify, CORS, rate limit, OpenAPI, erros padronizados
├── server.ts           # sobe: migra → seed → worker → escuta
├── config.ts           # variáveis de ambiente validadas
├── db/                 # schema Drizzle, cliente e migrador
├── modules/            # rotas por área (auth, profiles, sessions, nutrition, coach, …)
├── domain/             # regras puras: progressão, recordes, sequência, nível, kcal, similaridade, gerador de plano
├── ai/                 # provedor de IA plugável (none | anthropic | openai) e filtro de segurança
├── jobs/worker.ts      # fila de jobs, lembretes, timers de descanso, limpeza
├── lib/                # tokens, senha (Argon2id), criptografia, e-mail, push, datas
└── seed/               # 30 exercícios curados + 709 do free-exercise-db (em inglês, fora da biblioteca padrão), 594 alimentos, termos
```

## Decisões que importam

- **A IA sugere, o código decide.** Com `AI_PROVIDER=none` (padrão) o plano sai do template e o chat responde com regras. Ligando um provedor, a saída do plano passa por JSON Schema e por regras (só exercícios elegíveis, tempo, nº de treinos); reprovou duas vezes → template. Ações do chat só passam se forem ferramentas da lista, com limites.
- **Emergência não vai para a IA.** Dor no peito, falta de ar, desmaio etc. recebem resposta fixa mandando parar e ligar 192.
- **Offline primeiro.** Sessões, séries e refeições usam ids gerados no aparelho com `PUT` idempotente; série com `done_at` mais antigo que o salvo é ignorada.
- **Autorização por perfil.** Toda rota de perfil confere `profile_member`; sem acesso, 404.
- **LGPD.** Consentimento de saúde por perfil, anamnese e exportação criptografadas (AES-256-GCM com `DATA_KEY`), exportação completa, exclusão que bloqueia na hora e apaga em até 30 dias.
- **Tokens.** Acesso JWT de 15 min; refresh opaco com rotação e detecção de reuso (derruba a cadeia). Trocar senha derruba todas as sessões.

## Deploy

Railway com o `Dockerfile` desta pasta. Passo a passo em [`../infra/README.md`](../infra/README.md).
