# Treinaê

> Ah vá, treina! 💪

App de treino e alimentação para a família, com um **personal de IA** que monta o plano, acompanha cada série e ajusta a carga conforme você evolui. Cada pessoa da casa tem seu perfil, sua anamnese e sua cor.

- **PWA**: instala na tela inicial, abre em tela cheia, funciona sem internet na academia
- **Personal IA**: plano gerado a partir da anamnese, troca de exercício, chat durante o treino, relato de dor
- **Execução de treino**: séries, timer de descanso com notificação, cronômetro para exercícios por tempo, anilhas por lado da barra, bi-set, anotação por exercício, tela sempre acesa, recordes
- **Plano**: aquecimento no início e alongamento no fim de cada treino; usa os ~1.600 exercícios (curados têm preferência); botão em Progresso para refazer avaliação e treino
- **Alimentação**: refeições com a tabela TACO, meta calórica e macros
- **Progresso**: histórico, recordes, mapa muscular, sequência de dias
- **Família**: vários perfis numa conta, cada um com sua paleta de cores
- **LGPD**: consentimento de dados de saúde, exportação e exclusão de conta

## Estrutura do repositório

```
treinae/
├── web/          # front-end PWA (React + Vite + Motion)
├── api/          # backend (Node + TypeScript, Fastify, Drizzle, Postgres)
├── contracts/    # contrato da API (OpenAPI) e JSON Schema do plano gerado pela IA
├── docs/         # especificação do backend e decisões
├── infra/        # docker-compose e deploy
└── .github/workflows/
    ├── web.yml   # roda só quando muda web/ ou contracts/
    └── api.yml   # roda só quando muda api/ ou contracts/
```

## Começando

### Front-end

```bash
cd web
npm install
npm run dev        # http://localhost:5173
```

Para abrir qualquer tela direto, use `#nome-da-tela` na URL (ex.: `#exec`, `#hoje`). A lista completa está em [`web/README.md`](web/README.md).

### Backend

```bash
docker compose -f infra/docker-compose.yml up -d   # Postgres + API em http://localhost:3000
cd web && cp .env.example .env.local && npm run dev  # front ligado na API
```

Sem `VITE_API_URL` o front roda em **modo demonstração** (dados de exemplo e links de revisão `#tela`). Detalhes da API em [`api/README.md`](api/README.md); especificação em [`docs/BACKEND.md`](docs/BACKEND.md); deploy em [`infra/README.md`](infra/README.md).

## Status

| Parte | Situação |
| --- | --- |
| Front-end (61 telas, modo real e demonstração) | ✅ pronto |
| Especificação do backend (revisada) | ✅ pronta |
| Contrato OpenAPI + schema do plano da IA | ✅ gerados |
| Backend (74 rotas, 49 testes) | ✅ pronto |
| Deploy (Railway + Vercel) | ⏳ configurar variáveis |
| IA do personal | ✅ ligada no Railway (`AI_PROVIDER` + chave); sem isso cai no template + regras |
| Login Google/Apple, pagamento, push | ⏳ preencher chaves |
| Publicação nas lojas | ⏳ a fazer |

## Princípios

- **A IA sugere, o código decide.** Cálculos (progressão de carga, recordes, metas calóricas) são determinísticos no backend. O modelo só gera o plano e conversa, e só pode usar exercícios do catálogo.
- **Offline primeiro.** O treino funciona sem internet e sincroniza depois, sem duplicar séries.
- **Segurança de verdade.** Anamnese com PAR-Q, alerta de dor, aviso de que a IA não substitui um profissional.

## Créditos

Exercícios: [free-exercise-db](https://github.com/yuhonas/free-exercise-db) (domínio público), [Workout Guide](https://github.com/bryllim/workout-guide) de Bryl Lim a partir de [Everkinetic](https://github.com/everkinetic/data) (ilustrações CC BY-SA 4.0) e [exercises-dataset](https://github.com/hasaneyldrm/exercises-dataset) (só os dados, MIT; os GIFs de lá são © Gym visual e não são usados). Tabela nutricional: TACO (NEPA/Unicamp).

### Catálogo de exercícios

São ~1.630 exercícios: 54 curados (passo a passo, erros comuns, usados pelo planejador) e ~1.580 do catálogo ampliado, traduzidos para o português. Para regenerar depois de corrigir um nome em `scripts/catalog/translations.tsv`:

```bash
python3 scripts/catalog/build_catalog.py   # gera api/src/seed/data/catalog-extra.json e web/src/data/catalog-extra.json
```

O servidor reaplica o seed sozinho na subida quando o catálogo do banco tem menos exercícios que o arquivo.
