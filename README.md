# Treinaê

> Ah vá, treina! 💪

App de treino e alimentação para a família, com um **personal de IA** que monta o plano, acompanha cada série e ajusta a carga conforme você evolui. Cada pessoa da casa tem seu perfil, sua anamnese e sua cor.

- **PWA**: instala na tela inicial, abre em tela cheia, funciona sem internet na academia
- **Personal IA**: plano gerado a partir da anamnese, troca de exercício, chat durante o treino, relato de dor
- **Execução de treino**: séries, timer de descanso com notificação, tela sempre acesa, recordes
- **Alimentação**: refeições com a tabela TACO, meta calórica e macros
- **Progresso**: histórico, recordes, mapa muscular, sequência de dias
- **Família**: vários perfis numa conta, cada um com sua paleta de cores
- **LGPD**: consentimento de dados de saúde, exportação e exclusão de conta

## Estrutura do repositório

```
treinae/
├── web/          # front-end PWA (React + Vite + Motion)
├── api/          # backend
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

Ainda não iniciado. A especificação completa — tela a tela, endpoints, modelo de dados, contrato da IA e regras de negócio — está em [`docs/BACKEND.md`](docs/BACKEND.md).

## Status

| Parte | Situação |
| --- | --- |
| Front-end (53 telas, dados mock) | ✅ pronto |
| Especificação do backend | ✅ pronta |
| Contrato OpenAPI | ⏳ a fazer |
| Backend | ⏳ a fazer |
| Publicação nas lojas | ⏳ a fazer |

## Princípios

- **A IA sugere, o código decide.** Cálculos (progressão de carga, recordes, metas calóricas) são determinísticos no backend. O modelo só gera o plano e conversa, e só pode usar exercícios do catálogo.
- **Offline primeiro.** O treino funciona sem internet e sincroniza depois, sem duplicar séries.
- **Segurança de verdade.** Anamnese com PAR-Q, alerta de dor, aviso de que a IA não substitui um profissional.

## Créditos

Fotos dos exercícios: [free-exercise-db](https://github.com/yuhonas/free-exercise-db) (domínio público). Tabela nutricional: TACO (NEPA/Unicamp).
