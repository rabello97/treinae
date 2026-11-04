# Treinaê — Especificação do backend

Documento derivado das telas da v2 do front (PWA). Para cada tela: o que ela mostra, de onde vêm os dados, o que ela dispara e as regras que o backend precisa garantir. No fim, o modelo de dados completo, a lista de endpoints e a ordem sugerida de implementação.

> Convenções: API REST com JSON, autenticação por token (JWT de acesso curto + refresh), datas em ISO 8601 UTC, IDs em UUID (exceção: catálogo de exercícios e alimentos usa slug legível, ex. `supino-reto`, `feijao`), pesos em kg (conversão para lb só na exibição), valores monetários em centavos. Os nomes de tela entre crases são os mesmos do `?tela=` do front.

> **Implementação:** `api/` (Node 22 + TypeScript, Fastify 5, Drizzle ORM, PostgreSQL 16). Contrato gerado em `contracts/openapi.json`; schema do plano da IA em `contracts/plan.schema.json`. 74 rotas (89 operações), 49 testes de integração.

## 0. Revisão desta versão (o que mudou em relação ao rascunho)

| # | Problema no rascunho | Como ficou |
| --- | --- | --- |
| 1 | Treino offline quebrava: série precisava do `session_id` do servidor | O aparelho gera o id da sessão: `PUT /profiles/{id}/sessions/{session_id}` (idempotente). Séries: `PUT /sessions/{sid}/sets/{set_id}` |
| 2 | Consentimento de saúde era da conta | Termos e privacidade são da conta; **dados de saúde são por perfil**, dados pela própria pessoa (`POST /profiles/{id}/consents/health` ou `health_consent` ao criar o perfil) |
| 3 | Menores de 13–17 sem regra de responsável (LGPD art. 14) | **v1 só para maiores de 18** (`422 min_age`). Menores ficam para depois, com fluxo de responsável |
| 4 | Convite sem tabela de acesso | `profile_member (profile_id, account_id, role)`. Convidado é `self` só do próprio perfil; o titular **não** lê os dados dele, só remove |
| 5 | `GET /jobs/{id}` sem dono | `job` guarda `account_id` e `profile_id`; leitura só pelo dono |
| 6 | Anamnese guardava `age` | Guarda `birth_date` (aceita `age` por compatibilidade). Sexo "não informado" usa a média das constantes de Mifflin (−78) |
| 7 | Perfil identificado por cabeçalho **e** por caminho | Só pelo caminho (`/profiles/{id}/…`). Cabeçalho `X-Profile-Id` removido |
| 8 | Recorde calculado diferente no front e no back | O servidor fecha a sessão e devolve os recordes; o front mostra o que veio |
| — | `streak_days` gravado no perfil | Sempre calculado a partir das sessões |
| — | Nível da anamnese × nível ganho treinando | Primeira anamnese define; as seguintes só **sobem** o nível |
| — | `/sync` sem exclusões | Tabela `tombstones` + `deleted_at` nas entradas de alimentação |
| — | Loja de apps | Se virar app nativo na App Store/Play Store, assinatura digital precisa ir pela compra no app (IAP). Stripe/Pix valem para o PWA |

---

## 1. Princípios que guiam o backend

1. **Conta ≠ perfil.** Uma *conta* (login, cobrança) tem de 1 a 6 *perfis* (pessoas da família). Todo dado de treino, alimentação e saúde pertence a um **perfil**, nunca à conta. Quem acessa cada perfil está em `profile_member`; um perfil não lê dados de outro.
2. **Cálculo é do backend, conversa é do LLM.** Somas de calorias, volume, recordes, sequência, nível, progressão de carga e similaridade de exercícios são determinísticos e ficam no código. O LLM só **gera/ajusta plano** (saída em JSON validada) e **conversa** no chat do personal.
3. **O LLM nunca inventa exercício.** Ele só pode referenciar `exercise_id` que existe no catálogo. Toda saída do LLM passa por validação de schema antes de ser salva.
4. **Treino funciona offline.** O front registra séries sem internet e sincroniza depois. O backend precisa aceitar envios atrasados e repetidos (idempotência).
5. **LGPD por padrão.** Dados de anamnese, medidas, lesões e dores são **dados pessoais sensíveis** (art. 11). Coleta só com consentimento registrado, exportação e exclusão completas.

---

## 2. Telas e o que o backend fornece

### 2.1 Entrada e conta

#### `splash`
- **Mostra:** logo enquanto decide para onde ir.
- **Lê:** `GET /me` (se houver token salvo) → define se vai para `welcome`, `who` ou direto para `hoje`.
- **Regra:** token expirado → tenta `POST /auth/refresh`; falhou → `welcome`.

#### `welcome`
- Conteúdo estático, sem backend.

#### `auth` — Entrar / criar conta
- **Ações:**
  - `POST /auth/apple` `{ id_token, nonce }` → Sign in with Apple JS
  - `POST /auth/google` `{ id_token }` → Google Identity Services
  - Resposta: `{ access_token, refresh_token, account, is_new }`
- **Regra:** `is_new = true` → front segue para `consent`; `false` → `who`.
- **Regra:** se o e-mail do provedor já existe numa conta de e-mail/senha, **vincular** o provedor à conta existente (não criar outra).

#### `auth-email`
- **Ações:** `POST /auth/signup` `{ email, password }` · `POST /auth/login` `{ email, password }`
- **Validação:** e-mail válido; senha ≥ 8 caracteres; hash com Argon2id ou bcrypt.
- **Erros que o front exibe:** `email_in_use`, `invalid_credentials`, `too_many_attempts` (rate limit por IP + e-mail).

#### `forgot`
- **Ação:** `POST /auth/password/forgot` `{ email }` → **sempre 202**, exista a conta ou não (não vaza quem tem conta). Link de redefinição com token de uso único, validade 1 h.
- `POST /auth/password/reset` `{ token, new_password }` → invalida todas as sessões.

#### `consent` — Antes de começar
- **Ação (conta):** `POST /me/consents` `{ terms_version, privacy_version, marketing_email: bool }`
- **Ação (saúde, por perfil):** `POST /profiles/{id}/consents/health` `{ granted: true, declared_name }`, ou `health_consent: true` em `POST /profiles` quando quem cria é a própria pessoa (primeiro perfil).
- Perfis criados para outra pessoa no mesmo celular abrem a tela `health-consent`, onde a própria pessoa aceita.
- **Regra:** sem consentimento de saúde **do perfil**, o backend recusa gravar anamnese e gerar plano (`403 consent_required`).
- `GET /me` devolve `consents.needs_acceptance = true` quando há versão nova de termos/privacidade.
- **Guardar:** versão do documento aceito, data/hora, IP e user-agent (prova do consentimento). Revogação gera novo registro, não apaga o antigo.

#### `who` — Quem está treinando?
- **Lê:** `GET /profiles` → `[{ id, name, palette, level, is_owner, has_plan }]`
- **Ação:** escolher perfil é só estado do cliente; as chamadas seguintes usam o id no caminho (`/profiles/{id}/…`).
- **Regra:** todo endpoint de dados de perfil valida em `profile_member` que a conta do token acessa aquele perfil. Sem acesso → `404` (não revela que existe).
- `GET /profiles` também devolve `family` (perfis de convidados, só nome e cor) e `max_profiles`.

#### `new-profile` / `add-profile` — Nome e cor
- **Ação:** `POST /profiles` `{ name, palette }`
- **Validação:** nome 2–20 caracteres; `palette ∈ {lima, brasa, oceano, menta, orquidea, ametista, sol}`.
- **Limite:** plano gratuito = 2 perfis; Família = 6 → `402 plan_limit` (front abre o `paywall` com `reason=familia`).

#### `anamnese` (7 passos)
- **Ação:** `PUT /profiles/{id}/anamnesis` (salva o passo a passo também, para retomar):
  ```json
  {
    "goal": "hipertrofia | forca | emagrecimento | condicionamento",
    "experience": "nunca | lt_6m | 6m_2a | gt_2a",
    "sex": "F | M | nao_informado",
    "birth_date": "1994-05-10", "height_cm": 175, "weight_kg": 78.0,
    "days_per_week": 4, "minutes_per_session": 60,
    "place": "academia | casa | ambos",
    "home_equipment": ["halteres", "elastico", "barra_fixa", "banco", "kettlebell", "colchonete"],
    "limitations": ["ombro", "joelho", "lombar", "punho", "quadril", "outra"],
    "limitations_notes": "texto livre",
    "parq": [false, false, true, false, false]
  }
  ```
- **Regras derivadas (no backend):**
  - `level` = Iniciante (nunca, < 6 m) · Intermediário (6 m–2 a) · Avançado (> 2 a).
  - `parq` com algum `true` → `profile.medical_clearance_recommended = true` e o gerador de plano começa conservador (sem séries até a falha, RPE ≤ 7).
  - Idade < 18 → recusar (`422 min_age`) nesta versão.
  - Envio parcial vira rascunho (`complete: false`) e é completado nos passos seguintes; anamnese concluída gera versão nova. O conteúdo é guardado criptografado (AES-256-GCM).

#### `install` / `install-app`
- Sem backend. (Opcional: `POST /events` para medir taxa de instalação.)

#### `perm-notif` — Lembretes
- **Ação, se a pessoa permitir:** `POST /push/subscriptions` com a `PushSubscription` do navegador `{ endpoint, keys: { p256dh, auth } }`.
- **Backend:** guarda por **dispositivo + perfil**; usa VAPID para enviar Web Push.

#### `generating` — Personal montando o plano
- **Ação:** `POST /profiles/{id}/plans/generate` → `202 { job_id }`
- **Lê:** `GET /jobs/{job_id}` (polling a cada 1 s) ou SSE em `GET /jobs/{job_id}/events` → `{ status: queued | running | done | failed, step, plan_id }`
- Os 5 passos do front ("Lendo seu objetivo…", "Escolhendo exercícios…") podem vir do `step` real.
- **Falha:** `status = failed` → front mostra "Tentar de novo" ou "Usar plano básico" → `POST /profiles/{id}/plans/generate?fallback=template` (plano pronto por regra, sem LLM).
- Ver **§4 Contrato do gerador de plano**.

#### `plan-ready`
- **Lê:** `GET /profiles/{id}/plans/current` (resumo: dias, minutos, treinos A–D com contagem de exercícios).

---

### 2.2 Aba Hoje

#### `hoje`
- **Lê (um endpoint agregador, para abrir rápido):** `GET /profiles/{id}/today`
  ```json
  {
    "greeting_name": "Rodrigo",
    "today_workout": { "plan_workout_id": "…", "code": "A", "name": "Peito e Tríceps", "exercises": 6, "sets": 19, "minutes": 50, "place": "academia", "thumbnails": ["supino-reto", "…"] },
    "in_progress_session": null,
    "coach_note": "Hoje o foco é peito. Subi 2,5 kg no supino reto…",
    "week": { "done": 1, "target": 4, "days": [{ "date": "2026-11-02", "status": "today|done|planned|rest" }] },
    "streak_days": 5,
    "next_workout": { "weekday": "Qui", "code": "C" },
    "level": { "name": "Intermediário", "progress": 0.7, "workouts_to_next": 6 },
    "nutrition": { "kcal": 1043, "goal": 2400 }
  }
  ```
- **Regras:**
  - *Treino do dia*: próximo treino da rotação A→B→C→D que ainda não foi feito na semana, respeitando os dias escolhidos.
  - *Sequência (streak)*: dias seguidos cumprindo o planejado (dia de descanso planejado **não quebra** a sequência).
  - *Nota do personal*: gerada **uma vez por dia** (job noturno ou na primeira abertura) e cacheada — não chamar o LLM a cada abertura.
- **Estados do front:** `vazio` (sem histórico), `carregando` (skeleton), `offline` (usa cache local).

---

### 2.3 Treino

#### `workout` — Visão do treino
- **Lê:** `GET /plan-workouts/{id}` → exercícios em ordem, com `target` ("4 × 8–10"), `rest_seconds`, séries planejadas (`kg`, `reps`) e `last` (melhor série da última vez).
- **Ação:** "Começar treino" → `POST /profiles/{id}/sessions` (ver `exec`).

#### `exec` — Execução
- **Ação ao começar:** `PUT /profiles/{id}/sessions/{session_id}` `{ plan_workout_id, started_at }` → `201` (criou) ou `200` (já existia)
  - `session_id` é um UUID gerado no aparelho, então o treino começa e registra séries **sem internet**. Repetir a chamada devolve a mesma sessão.
  - `POST /profiles/{id}/sessions` com `client_id` continua aceito, por compatibilidade.
- **Registrar série:** `PUT /sessions/{sid}/sets/{client_set_id}` `{ exercise_id, order, set_index, kg, reps, done_at }` — **idempotente** (PUT por id do cliente).
- **Desmarcar série:** `DELETE /sessions/{sid}/sets/{client_set_id}`
- **Editar carga/reps** (`set-edit`): mesmo `PUT`; "aplicar nas próximas" é só do cliente.
- **Encerrar:** `POST /sessions/{sid}/finish` `{ finished_at, feel? }` → devolve o resumo do `finish`.
- **Offline:** o front acumula as chamadas numa fila e reenvia na ordem quando a conexão volta. O backend ordena por `done_at`, não por hora de chegada.
- **Regra:** sessão aberta há mais de 6 h sem série nova → fechar automaticamente como "incompleta".

#### `swap` — Máquina ocupada? Troque por
- **Lê:** `GET /exercises/{id}/substitutes?place=academia|casa&profile_id=…`
  ```json
  [{ "exercise_id": "supino-halter", "name": "Supino reto com halteres", "equipment": "Halteres + banco reto", "similarity": 94, "tag": "mesmo padrão", "suggested_kg": 26, "home_ok": false }]
  ```
- **Regra de similaridade (determinística, sem LLM):**
  - +70 mesmo músculo principal · +45 músculo principal está nos secundários do original
  - +22 mesmo padrão de movimento (empurrar horizontal, puxar vertical, agachar, dobradiça…)
  - +4 mesmo tipo de equipamento
  - −∞ exercícios que forçam uma `limitation` do perfil
  - `place=casa` → só exercícios possíveis com `home_equipment` do perfil
  - teto 96
- **Carga sugerida:** carga atual × fator de conversão entre equipamentos (tabela por par de padrão; padrão 0,85) arredondado para 2,5 kg (barra) ou 2 kg (halter).
- **Ação ao trocar:** `POST /sessions/{sid}/swaps` `{ order, from_exercise_id, to_exercise_id }` — fica registrado para o personal aprender preferências e para o histórico mostrar "no lugar de…".

#### `rest` — Descanso
- Sem backend durante o descanso (timer local).
- **Opcional (Web Push):** se o app for para segundo plano, o front pode pedir `POST /push/rest-timer` `{ fire_at, title, body }` e o backend envia o push na hora. Cancelar com `DELETE /push/rest-timer/{id}`.

#### `coach` — Seu personal (chat)
- **Ação:** `POST /profiles/{id}/coach/messages` `{ text, context: { screen: "exec|hoje", session_id?, exercise_id? } }` → resposta em **streaming** (SSE) para o "digitando…".
- **Lê:** `GET /profiles/{id}/coach/messages?before=…` (histórico paginado).
- **Contexto injetado pelo backend** (não pelo cliente): perfil, objetivo, nível, limitações, exercício atual e suas últimas 3 sessões, resumo da semana. Só o recorte necessário, nunca o histórico inteiro.
- **Ações que o personal pode disparar** (tool calls validadas pelo backend, nunca texto livre virando dado):
  - `bump_remaining_sets(kg_delta)` — "Quero mais difícil" → +2,5 kg nas séries restantes
  - `reduce_remaining_sets(percent)`
  - `drop_set()`
  - `suggest_swap(exercise_id)` — precisa existir no catálogo
- **Limites:** gratuito = N mensagens/dia (`402 coach_limit`); Premium = sem limite prático (rate limit anti-abuso).
- **Segurança:** se a mensagem fala de dor aguda, peito, falta de ar ou desmaio → resposta fixa orientando parar e procurar atendimento, sem LLM.
- **Falha:** `503 coach_unavailable` → front mostra "Tentar de novo".

#### `pain` — Senti dor ou desconforto
- **Ação:** `POST /sessions/{sid}/pain-reports` `{ exercise_id, region, intensity: leve|moderada|forte, action: swap|reduce|drop_set|skip }`
- **Regras:**
  - `forte` → o exercício é pulado e a região vira **limitação temporária** do perfil por 14 dias (o gerador evita).
  - Duas ou mais ocorrências na mesma região em 30 dias → sugerir procurar um profissional na próxima nota do personal.
- **Dado sensível:** entra na exportação e na exclusão.

#### `finish` — Treino concluído
- **Lê:** resposta de `POST /sessions/{sid}/finish`:
  ```json
  {
    "volume_kg": 5991, "duration_seconds": 2892, "sets_done": 19, "sets_planned": 19,
    "records": [{ "exercise_id": "supino-reto", "kg": 62.5, "reps": 10, "delta_kg": 2.5 }],
    "streak_days": 6
  }
  ```
- **Ação "Como foi?":** `PATCH /sessions/{sid}` `{ feel: facil | ok | pesado }`
- **Regras calculadas no fechamento:**
  - *Volume* = Σ kg × reps das séries feitas (peso corporal = 0 no volume; contar reps à parte).
  - *Recorde* = maior carga já feita no exercício com reps ≥ meta mínima. Guardar também o 1RM estimado (Epley: kg × (1 + reps/30)) para comparar séries diferentes.
  - *Progressão para o próximo treino* (ver §5).

#### `edit-workout` — Editar treino
- **Ações:** `PUT /plan-workouts/{id}/exercises` `[{ exercise_id, order, sets, reps, rest_seconds }]` (substitui a lista inteira — simples e atômico).
- "Adicionar exercício" usa a `library` com `pickFor`.
- **Regra:** edição manual marca `plan.edited_by_user = true`; a próxima regeneração pergunta antes de sobrescrever.

#### `edit-plan` — Ajustar plano
- **Ações:** `PATCH /profiles/{id}` `{ days_per_week, minutes_per_session, place }` + `POST …/plans/generate` (fluxo do `generating`).
- "Voltar ao plano original" → `POST /plans/{id}/restore` (o backend guarda a versão gerada antes das edições).

#### `library` — Biblioteca
- **Lê:** `GET /exercises?q=&muscle=&place=&page=` → lista com `id, name, muscle, equipment, place, thumb_url`.
- Catálogo é público e quase estático: **cache longo** (ETag + `Cache-Control: max-age=86400`) e o front pode guardar offline.
- Busca sem acento e por sinônimo ("supino", "bench").

#### `exercise` — Detalhe do exercício
- **Lê:** `GET /exercises/{id}` → `{ name, muscle, secondary, equipment, place, level, media: { start_url, end_url, gif_url? }, cues[], mistakes[], pattern }`
- **Lê (do perfil):** `GET /profiles/{id}/exercises/{eid}/stats` → `{ best_kg, best_reps, delta_8w_kg }`
- Variações vêm do mesmo endpoint de substitutos.

---

### 2.4 Alimentação

#### `alimentacao` — Diário do dia
- **Lê:** `GET /profiles/{id}/nutrition/days/{date}` →
  ```json
  {
    "goal": { "kcal": 2400, "protein_g": 150, "carbs_g": 260, "fat_g": 70 },
    "totals": { "kcal": 1043, "protein_g": 94, "carbs_g": 117, "fat_g": 22 },
    "meals": { "cafe": [{ "entry_id": "…", "food_id": "taco-…", "name": "Ovo cozido", "portion_label": "1 unidade (50 g)", "qty": 2, "kcal": 144 }], "almoco": [], "lanche": [], "jantar": [] }
  }
  ```
- **Ação remover:** `DELETE /nutrition/entries/{entry_id}` (o "Desfazer" do front recria com `POST`).
- **Regra:** totais sempre calculados no backend a partir das entradas (nunca confiar no total enviado pelo cliente).
- **Meta calórica:** calculada no backend (Mifflin-St Jeor × fator de atividade pelos dias de treino ± ajuste do objetivo), editável pelo usuário.

#### `meal-add` — Adicionar alimento
- **Lê:** `GET /foods?q=` (TACO; busca sem acento) e `GET /profiles/{id}/foods/frequent` (top 5 dos últimos 30 dias).
- **Ação (sheet `food`):** `PUT /profiles/{id}/nutrition/entries/{entry_id}` `{ date, meal: cafe|almoco|lanche|jantar, food_id, qty, portion_g? }` (id gerado no aparelho). Reenviar o mesmo id depois de apagar = desfazer.
- **Dados:** porções em medidas caseiras (colher, concha, unidade) convertidas para gramas — base TACO + medidas da POF/IBGE.
- Futuro: `GET /foods/barcode/{ean}` (Open Food Facts).

#### `meal-week` — Resumo da semana
- **Lê:** `GET /profiles/{id}/nutrition/weeks/{iso_week}` → `{ days: [{ date, kcal }], avg_kcal, days_near_goal, max_day }` + nota curta do personal (cacheada, gerada 1×/semana).
- "Perto da meta" = |kcal − meta| ≤ 200.

#### `diet-interview` — Entrevista do cardápio (5 passos)
- Refeições por dia (3–6) · restrições (vegetariano, vegano, sem lactose, sem glúten) · o que a pessoa come (`likes`, mínimo 3) · o que não come (`dislikes`) · orçamento (`economico|moderado|livre`) e rotina (`cozinho|marmita|pratico`).
- **Lê:** `GET /diet/foods` (catálogo da entrevista, com grupo, papel no prato e flags de restrição).
- **Ação:** `PUT /profiles/{id}/nutrition/preferences` e depois `POST /profiles/{id}/meal-plan/generate`. Exige consentimento de dados de saúde.

#### `meal-plan` — Cardápio
- **Lê:** `GET /profiles/{id}/meal-plan` (`404 no_meal_plan` antes da entrevista) → `{ goal, totals, meals: [{ key, label, diary_meal, kcal, protein_g, items: [{ id, food_id, name, role, grams, measure, kcal, protein_g, carbs_g, fat_g }] }] }`.
- **Montagem (sem IA, determinística, `domain/mealplan.ts`):** divide a meta do dia entre as refeições; cada refeição tem papéis fixos (café: pão/cereal, proteína, fruta, bebida; almoço/jantar: carboidrato, feijão, proteína, 2 vegetais, azeite). Escolhe primeiro o que a pessoa marcou, nunca o que ela não come, sempre respeitando restrições; o orçamento barra os caros, menos os que ela marcou. Proteína cobre ~85% da meta de proteína, carboidrato fecha as calorias, um laço ajusta porções até ±5% da refeição e o azeite corrige gordura baixa. Porções saem em medida caseira ("1½ × pão francês (75 g)").
- **Ações:** `POST …/meal-plan/generate { vary: true }` (outra combinação) · `POST …/meal-plan/meals/{meal}/log { date, entry_ids[] }` (o "Comi isso": vira entradas no diário, ids gerados no aparelho).

#### `meal-swap` — Trocar alimento (sheet)
- **Lê:** `GET …/meal-plan/items/{itemId}/alternatives` → mesmo papel; proteína troca por proteína equivalente, o resto por calorias equivalentes.
- **Ação:** `PUT …/meal-plan/items/{itemId} { food_id }` (`400 invalid_swap` se o alimento não serve para aquele papel).

---

### 2.5 Progresso

#### `progresso`
- **Lê:** `GET /profiles/{id}/progress/summary` → `{ workouts_this_month, streak_days }`
- `GET /profiles/{id}/progress/loads?exercise_id=&weeks=8` → `[{ week_start, best_kg }]` (alimenta o gráfico)
- `GET /profiles/{id}/progress/muscles?week=` → `{ peito: "hi", triceps: "hi", costas: "mid", … }` (mapa do corpo)
  - *hi* = top 2 grupos por séries efetivas na semana; *mid* = trabalhado ao menos 1×.
- `GET /profiles/{id}/records?limit=3`

#### `measurements` / `measure-add` — Medidas corporais
- **Lê:** `GET /profiles/{id}/measurements` → registros com peso, % de gordura, pescoço, peito, cintura, quadril, braço, coxa e panturrilha (todos opcionais).
- **Ação:** `PUT /profiles/{id}/measurements/{mid}` (id gerado no aparelho; funciona offline) · `DELETE` para apagar. Registrar peso atualiza o peso do perfil (e a meta calórica).

#### `history`
- **Lê:** `GET /profiles/{id}/sessions/calendar?month=2026-10` → `[{ date, plan_code }]`
- `GET /profiles/{id}/sessions?limit=20&before=…`

#### `session`
- **Lê:** `GET /sessions/{sid}` → resumo + exercícios + séries + trocas + marcações de recorde.

#### `records`
- **Lê:** `GET /profiles/{id}/records`

---

### 2.6 Perfil e conta (tela que sobe pelo avatar)

#### `perfil`
- **Lê:** `GET /me` (conta, assinatura) + `GET /profiles`.
- **Trocar de perfil:** só cliente (o id vai no caminho das chamadas).

#### `family`
- **Lê:** `GET /profiles`
- **Regra:** só o titular (`is_owner`) remove perfis.

#### `invite` — Convidar para outro celular
- **Ações:** `POST /invites` → `{ code: "TREINO-4F7K", url, expires_at }` (uso único, 7 dias)
- `GET /invites?status=pending` · `DELETE /invites/{id}`
- Quem aceita: `POST /invites/{code}/accept` `{ name, palette }` (com o próprio login) → cria o perfil dentro da conta do titular (conta no limite de perfis dele) e grava `profile_member(role = self)` só para quem aceitou.
- **O titular não recebe acesso aos dados do convidado**: vê nome e cor em `family` e pode remover o perfil. O convidado aceita o próprio consentimento de saúde.

#### `edit-profile`
- **Ações:** `PATCH /profiles/{id}` `{ name?, palette? }` · `DELETE /profiles/{id}` (apaga em cascata: plano, sessões, refeições, anamnese).

#### `appearance`
- **Ação:** `PATCH /profiles/{id}` `{ palette }` (a cor é do perfil e vai junto para qualquer aparelho).
- Modo claro/escuro, reduzir animações e transparência são **do aparelho**: ficam no cliente.

#### `notifications`
- **Lê/Ação:** `GET/PUT /profiles/{id}/notification-settings` `{ workout_reminder: bool, time: "07:00", weekdays: [1,3,4,6], rest_end: bool, weekly_summary: bool, tz: "America/Sao_Paulo" }`
- **Backend:** agendador (cron a cada minuto) envia Web Push de lembrete no horário local de cada perfil; resumo semanal domingo 20h.
- Push que volta `410 Gone` → apagar a assinatura.

#### `units`
- **Ação:** `PATCH /profiles/{id}` `{ units: kg|lb, default_rest_seconds }`

#### `data-export` — Exportar meus dados (LGPD)
- **Ação:** `POST /me/exports` → `202 { export_id }`; job gera um JSON (ou ZIP) com **todos** os dados da conta e dos perfis; `GET /me/exports/{id}` → `{ status, download_url }` (URL assinada, validade 24 h) + e-mail avisando.

#### `help`
- Conteúdo estático. Opcional: `POST /support/tickets` `{ subject, message, app_version, device }`.

#### `legal` / `legal-doc`
- **Lê:** `GET /legal/{termos|privacidade}` → `{ version, updated_at, sections[] }` — versionar para registrar qual versão cada um aceitou.

#### `about`
- Estático (versão vem do build).

#### `account`
- **Lê:** `GET /me` → `{ email, providers: ["google"] }`

#### `delete-account` — Excluir conta
- **Ação:** `DELETE /me` (com reautenticação recente: token emitido há < 5 min ou senha).
- **Regras:**
  - Desativa login imediatamente, cancela assinatura no gateway, apaga assinaturas de push.
  - Exclusão definitiva de todos os dados em até 30 dias (job), exceto o que a lei exigir (notas fiscais).
  - Log mínimo da exclusão (id anônimo + data) para auditoria.

#### `paywall` — Premium
- **Lê:** `GET /billing/plans` → `[{ id: anual|familia|mensal, price_cents, interval, trial_days: 7, max_profiles }]`
- **Ação:** `POST /billing/checkout` `{ plan_id }` → URL/token do gateway (Stripe, Mercado Pago, Pix recorrente).
- **Webhook:** `POST /billing/webhook` (assinado) → atualiza `subscription` (`trialing | active | past_due | canceled`).
- "Restaurar compras": `GET /me` já reflete a assinatura da conta em qualquer aparelho.
- **Regra:** o direito (entitlement) é sempre checado no backend (`402` com o motivo), nunca só no front.

---

## 3. Modelo de dados

```
account ─┬─< profile ─┬─ anamnesis (versionada, criptografada)
         ├─< profile_member >─ profile   (quem acessa cada perfil)
         │            ├─< plan ─< plan_workout ─< plan_exercise
         │            ├─< session ─< session_set
         │            │           ├─< session_swap
         │            │           └─< pain_report
         │            ├─< personal_record
         │            ├─< coach_message
         │            ├─< nutrition_entry >─ food
         │            ├─ nutrition_goal (1:1)
         │            └─ notification_settings (1:1)
         ├─< consent
         ├─< push_subscription
         ├─< invite
         ├─ subscription (1:1)
         └─< data_export
exercise (catálogo global) ─< exercise_media
```

| Tabela | Campos principais |
| --- | --- |
| **account** | id, email (único), password_hash?, token_version, created_at, deleted_at?, purge_after? |
| **account_identity** | provider (google, apple), subject, account_id |
| **refresh_token** | id, account_id, token_hash, family_id (cadeia de rotação), expires_at, revoked_at? |
| **profile_member** | profile_id, account_id, role (owner, self) |
| **profile** | id, account_id (titular), name, palette, birth_date, sex, height_cm, weight_kg, level, level_since, goal, experience, days_per_week, training_weekdays int[], minutes_per_session, place, home_equipment text[], limitations text[], temp_limitations jsonb `[{region, until}]`, units, tz, default_rest_seconds, medical_clearance_recommended, onboarded_at, created_at, updated_at |
| **anamnesis** | profile_id, version, data jsonb (payload do passo a passo), parq bool[], created_at |
| **consent** | id, account_id, profile_id? (obrigatório em health_data), kind (terms, privacy, health_data, marketing_email), document_version, granted bool, declared_name, ip, user_agent, created_at |
| **exercise** | id (slug: `supino-reto`), name_pt, name_en, muscle, secondary text[], equipment, place, level, pattern, cues text[], mistakes text[], source (free-exercise-db), source_id |
| **exercise_media** | exercise_id, kind (start, end, gif, video), url, width, height, license, attribution |
| **plan** | id, profile_id, status (active, archived), generated_by (llm, template), llm_model, edited_by_user, original_snapshot jsonb, created_at |
| **plan_workout** | id, plan_id, code (A–D), name, focus, est_minutes, weekday_hint |
| **plan_exercise** | id, plan_workout_id, exercise_id, order, sets, rep_min, rep_max, target_kg, rest_seconds |
| **session** | id (gerado no aparelho), profile_id, plan_workout_id, started_at, finished_at?, status (open, done, incomplete), feel?, volume_kg, duration_s |
| **session_set** | id, client_set_id (único), session_id, exercise_id, order, set_index, kg, reps, done_at |
| **session_swap** | session_id, order, from_exercise_id, to_exercise_id, at |
| **pain_report** | id, profile_id, session_id, exercise_id, region, intensity, action, created_at |
| **personal_record** | profile_id, exercise_id, kg, reps, est_1rm, session_id, achieved_at |
| **coach_message** | id, profile_id, role (user, assistant, tool), text, context jsonb, tokens_in, tokens_out, created_at |
| **food** | id, source (taco, off), name, portion_label, portion_g, kcal, protein_g, carbs_g, fat_g, barcode? |
| **nutrition_entry** | id (gerado no aparelho), profile_id, date, meal, food_id, qty, grams, kcal/proteína/carbo/gordura (snapshot), created_at, updated_at, deleted_at? |
| **nutrition_goal** | profile_id, kcal, protein_g, carbs_g, fat_g, source (auto, manual) |
| **body_measurement** | id (gerado no aparelho), profile_id, date, weight_kg, body_fat_pct, neck_cm, chest_cm, waist_cm, hip_cm, arm_cm, thigh_cm, calf_cm, note |
| **nutrition_preferences** | profile_id (pk), data jsonb (respostas da entrevista do cardápio) |
| **meal_plan** | id, profile_id, kcal, protein_g, carbs_g, fat_g, seed, status (active, archived), created_at |
| **meal_plan_item** | id, meal_plan_id, meal, meal_position, position, role, food_id, grams |
| **notification_settings** | profile_id, workout_reminder, time, weekdays int[], rest_end, weekly_summary, tz |
| **push_subscription** | id, account_id, profile_id, endpoint (único), p256dh, auth, user_agent, created_at, last_ok_at |
| **invite** | id, account_id, code, expires_at, accepted_by_account_id?, profile_id?, status |
| **subscription** | account_id, plan_id, status, gateway, gateway_customer_id, current_period_end, trial_end |
| **data_export** | id, account_id, status, file_url, expires_at |
| **job** | id, account_id, profile_id?, kind (plan_generate, export), status, step, payload, result jsonb, error, attempts, run_after, created_at |
| **coach_note** | profile_id, kind (daily, weekly_nutrition), for_date, text (cache das notas do personal) |
| **scheduled_push** | id, profile_id, fire_at, title, body, sent_at?, canceled_at? (fim do descanso) |
| **tombstone** | account_id, profile_id?, entity, entity_id, at (exclusões para o `/sync`) |
| **billing_event** | id do evento no gateway (idempotência do webhook) |

Índices importantes: `session(profile_id, started_at desc)`, `session_set(session_id)`, `nutrition_entry(profile_id, date)`, `personal_record(profile_id, exercise_id)`, `exercise` com busca *unaccent* + trigram em `name_pt`.

---

## 4. Contrato do gerador de plano (LLM)

**Entrada que o backend monta:** anamnese, nível, limitações (permanentes + temporárias), equipamentos, minutos e dias, e a **lista de exercícios elegíveis** já filtrada pelo backend (local, equipamento, limitações) — o LLM escolhe só dentro dela.

**Saída exigida (validar com JSON Schema; reprovou → 1 nova tentativa → fallback por template):**

```json
{
  "workouts": [
    {
      "code": "A",
      "name": "Peito e Tríceps",
      "focus": ["peito", "triceps"],
      "exercises": [
        { "exercise_id": "supino-reto", "sets": 4, "rep_min": 8, "rep_max": 10, "rest_seconds": 120, "start_kg_hint": "moderada" }
      ]
    }
  ],
  "coach_note": "Começamos com cargas conservadoras…"
}
```

**Validações do backend:** todo `exercise_id` existe e é elegível; nº de treinos = dias por semana (até 4 rotativos); tempo estimado (séries × (execução ~40 s + descanso)) ≤ minutos + 10 %; nenhum exercício que force limitação; volume semanal por grupo dentro da faixa do nível.

**Carga inicial:** o LLM não define kg. O backend estima: sem histórico → tabela por exercício × nível × peso corporal (conservadora); com histórico → última carga.

---

## 5. Regras de negócio calculadas

| Regra | Como calcular |
| --- | --- |
| **Progressão de carga** | Fechou todas as reps no topo da faixa em 2 sessões seguidas → +2,5 kg (barra/máquina) ou +2 kg (halter). `feel = pesado` ou reps abaixo do mínimo → mantém. Falhou 2× → −5 %. `feel = facil` → antecipa a subida. |
| **Nível** | Sobe ao completar X treinos no nível com aderência ≥ 75 % (Iniciante→Intermediário 24; Intermediário→Avançado 48). O "faltam N treinos" vem daqui. |
| **Sequência** | Conta dias planejados cumpridos em sequência; descanso planejado não quebra; treino fora do dia planejado conta. |
| **Recorde** | Maior kg com reps ≥ rep_min da meta; empate de kg → mais reps. Também compara 1RM estimado. |
| **Mapa muscular** | Séries efetivas por grupo na semana (principal = 1, secundário = 0,5). |
| **Meta calórica** | Mifflin-St Jeor × fator de atividade (1,375 a 1,55 pelos dias) ± objetivo (−15 % emagrecer, +10 % massa). |
| **Gasto médio estimado do treino** | Só exibição (não entra na meta, que já considera os dias de treino). MET × peso × tempo: série = reps × 3 s com MET 3 + 4 × (carga ÷ 1RM Epley do exercício na sessão), peso do corpo = 60 %, prancha = 4; descanso entre séries (até 5 min) com MET 1,8; +8 % EPOC. Faixa ±25 %. Sem peso no perfil: 62 kg (F), 78 kg (M), 70 kg. Volta como `energy` em `POST /sessions/{sid}/finish` e `GET /sessions/{sid}`, e `kcal_estimate` na lista de sessões. Mesma regra em `web/src/lib/energy.js` para offline. |
| **Limitação temporária** | Dor forte → região bloqueada 14 dias no gerador e nos substitutos. |

---

## 6. Sincronização offline

- Toda criação feita no aparelho usa um id gerado ali mesmo (UUID v4) no caminho da chamada (`PUT …/{id}`). Repetir a chamada não duplica.
- O front guarda a fila em `localStorage` e reenvia em ordem quando a conexão volta; erro de rede ou 5xx mantém na fila, erro de dado (4xx) descarta.
- Séries usam `PUT` por `client_set_id` (último valor vence, desempate por `done_at`).
- O cliente guarda uma fila (IndexedDB) e reenvia em ordem; o backend aceita `done_at` no passado (até 7 dias).
- `GET /sync?since=<cursor>` devolve mudanças feitas em outro aparelho (perfil, plano, metas) para o cliente atualizar o cache.

---

## 7. Segurança e LGPD

- Autorização em **toda** rota por conta + perfil (o perfil precisa pertencer à conta do token; convidado só acessa o próprio perfil).
- Rate limit: login, forgot, coach, generate.
- Dados sensíveis (anamnese, lesões, dores, medidas): criptografia em repouso no banco; nunca em logs; nunca enviados ao LLM além do mínimo necessário (sem nome, sem e-mail).
- Provedor de LLM com contrato de não-uso dos dados para treino.
- Exportação e exclusão cobrem **todas** as tabelas do perfil e da conta.
- Registro de consentimento com versão do documento.

---

## 8. Dados iniciais (seeds)

- **Exercícios:** importar o [free-exercise-db](https://github.com/yuhonas/free-exercise-db) (Unlicense, domínio público, ~870 exercícios, 2 fotos por exercício). Traduzir nome, dicas e erros para PT-BR uma vez (o repositório `exercicios-bd-ptbr` já tem uma tradução) e revisar os mais usados. Adicionar `pattern` (padrão de movimento) e `place` manualmente nos ~150 exercícios principais.
- **Mídia:** começar com as 2 fotos (o front já anima início ↔ fim como um GIF). GIFs ou vídeos próprios podem entrar depois em `exercise_media` sem mudar a API.
- **Alimentos:** TACO 4ª edição + medidas caseiras (ex.: repositório `brolesi/taco`). Open Food Facts para código de barras depois.
- **Documentos legais:** termos e privacidade versionados.

---

## 9. Ordem sugerida de implementação

> Status: as 10 etapas estão implementadas em `api/` e ligadas ao front. Pendente só o que depende de chave externa: provedor de IA, login Google/Apple, Stripe, VAPID e e-mail.

1. **Auth + conta + perfis + consentimento** (`auth`, `consent`, `who`, `new-profile`)
2. **Catálogo de exercícios** com seed e busca (`library`, `exercise`)
3. **Anamnese + plano por template** (sem LLM ainda) → já dá para usar o app inteiro
4. **Sessões e séries com idempotência** (`exec`, `finish`) + recordes, volume, sequência
5. **Substitutos** (`swap`) e **dor** (`pain`)
6. **Hoje e Progresso** (agregadores)
7. **Alimentação** com TACO
8. **LLM:** gerador de plano (com validação) → chat do personal → notas diárias cacheadas
9. **Web Push** (lembretes, fim do descanso)
10. **Assinatura**, convites, exportação e exclusão de conta

---

## 10. Endpoints — lista de referência

Gerada de `contracts/openapi.json` (`npm run contracts` em `api/`). Rotas de perfil exigem que a conta do token acesse o perfil.

| Área | Método | Rota | Acesso |
| --- | --- | --- | --- |
| auth | POST | `/auth/apple` | pública |
| auth | POST | `/auth/google` | pública |
| auth | POST | `/auth/login` | pública |
| auth | POST | `/auth/logout` | token |
| auth | POST | `/auth/password/forgot` | pública |
| auth | POST | `/auth/password/reset` | pública |
| auth | POST | `/auth/refresh` | pública |
| auth | POST | `/auth/signup` | pública |
| conta | GET | `/legal/{doc}` | pública |
| conta | DELETE | `/me` | token |
| conta | GET | `/me` | token |
| conta | POST | `/me/consents` | token |
| conta | POST | `/me/exports` | token |
| conta | GET | `/me/exports/{id}` | token |
| conta | GET | `/me/exports/{id}/download` | pública |
| conta | POST | `/support/tickets` | token |
| perfis | GET | `/profiles` | token |
| perfis | POST | `/profiles` | token |
| perfis | DELETE | `/profiles/{id}` | token |
| perfis | GET | `/profiles/{id}` | token |
| perfis | PATCH | `/profiles/{id}` | token |
| perfis | GET | `/profiles/{id}/anamnesis` | token |
| perfis | PUT | `/profiles/{id}/anamnesis` | token |
| perfis | POST | `/profiles/{id}/consents/health` | token |
| notificações | GET | `/profiles/{id}/notification-settings` | token |
| notificações | PUT | `/profiles/{id}/notification-settings` | token |
| notificações | POST | `/push/rest-timer` | token |
| notificações | DELETE | `/push/rest-timer/{id}` | token |
| notificações | DELETE | `/push/subscriptions` | token |
| notificações | POST | `/push/subscriptions` | token |
| notificações | GET | `/push/vapid-key` | pública |
| catálogo | GET | `/exercises` | pública |
| catálogo | GET | `/exercises/{id}` | pública |
| catálogo | GET | `/exercises/{id}/substitutes` | token |
| catálogo | GET | `/profiles/{id}/exercises/{eid}/stats` | token |
| alimentação | GET | `/foods` | pública |
| alimentação | GET | `/foods/{id}` | pública |
| alimentação | DELETE | `/nutrition/entries/{eid}` | token |
| alimentação | GET | `/profiles/{id}/foods/frequent` | token |
| alimentação | GET | `/profiles/{id}/nutrition/days/{date}` | token |
| alimentação | POST | `/profiles/{id}/nutrition/entries` | token |
| alimentação | PUT | `/profiles/{id}/nutrition/entries/{eid}` | token |
| alimentação | GET | `/profiles/{id}/nutrition/goal` | token |
| alimentação | PUT | `/profiles/{id}/nutrition/goal` | token |
| alimentação | GET | `/profiles/{id}/nutrition/weeks/{week}` | token |
| plano | GET | `/jobs/{id}` | token |
| plano | GET | `/jobs/{id}/events` | token |
| plano | GET | `/plan-workouts/{id}` | token |
| plano | PUT | `/plan-workouts/{id}/exercises` | token |
| plano | POST | `/plans/{id}/restore` | token |
| plano | GET | `/profiles/{id}/plans/current` | token |
| plano | POST | `/profiles/{id}/plans/generate` | token |
| treino | POST | `/profiles/{id}/sessions` | token |
| treino | PUT | `/profiles/{id}/sessions/{sid}` | token |
| treino | GET | `/sessions/{sid}` | token |
| treino | PATCH | `/sessions/{sid}` | token |
| treino | POST | `/sessions/{sid}/finish` | token |
| treino | POST | `/sessions/{sid}/pain-reports` | token |
| treino | DELETE | `/sessions/{sid}/sets/{setId}` | token |
| treino | PUT | `/sessions/{sid}/sets/{setId}` | token |
| treino | POST | `/sessions/{sid}/swaps` | token |
| progresso | GET | `/profiles/{id}/progress/loads` | token |
| progresso | GET | `/profiles/{id}/progress/muscles` | token |
| progresso | GET | `/profiles/{id}/progress/summary` | token |
| progresso | GET | `/profiles/{id}/records` | token |
| progresso | GET | `/profiles/{id}/sessions` | token |
| progresso | GET | `/profiles/{id}/sessions/calendar` | token |
| hoje | GET | `/profiles/{id}/today` | token |
| personal | GET | `/profiles/{id}/coach/messages` | token |
| personal | POST | `/profiles/{id}/coach/messages` | token |
| família | GET | `/invites` | token |
| família | POST | `/invites` | token |
| família | POST | `/invites/{code}/accept` | token |
| família | DELETE | `/invites/{id}` | token |
| assinatura | POST | `/billing/cancel` | token |
| assinatura | POST | `/billing/checkout` | token |
| assinatura | GET | `/billing/plans` | pública |
| sync | GET | `/sync` | token |
| medidas | GET | `/profiles/{id}/measurements` | token |
| medidas | DELETE | `/profiles/{id}/measurements/{mid}` | token |
| medidas | PUT | `/profiles/{id}/measurements/{mid}` | token |
| cardápio | GET | `/diet/foods` | pública |
| cardápio | GET | `/profiles/{id}/meal-plan` | token |
| cardápio | POST | `/profiles/{id}/meal-plan/generate` | token |
| cardápio | PUT | `/profiles/{id}/meal-plan/items/{itemId}` | token |
| cardápio | GET | `/profiles/{id}/meal-plan/items/{itemId}/alternatives` | token |
| cardápio | POST | `/profiles/{id}/meal-plan/meals/{meal}/log` | token |
| cardápio | GET | `/profiles/{id}/nutrition/preferences` | token |
| cardápio | PUT | `/profiles/{id}/nutrition/preferences` | token |