import {
  pgTable, uuid, text, timestamp, boolean, integer, jsonb, date, real, primaryKey, uniqueIndex, index,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

const now = () => timestamp({ withTimezone: true }).notNull().defaultNow();
const ts = () => timestamp({ withTimezone: true });

// ---------------------------------------------------------------------------
// Conta, login e sessões de login
// ---------------------------------------------------------------------------

export const accounts = pgTable('accounts', {
  id: uuid().primaryKey().defaultRandom(),
  email: text().notNull(),
  passwordHash: text(),
  // incrementar invalida todos os tokens de acesso emitidos (troca de senha, exclusão)
  tokenVersion: integer().notNull().default(0),
  householdGoalKg: real(), // meta da casa: quilos a perder somando todos
  createdAt: now(),
  deletedAt: ts(),
  purgeAfter: ts(),
}, (t) => [uniqueIndex('accounts_email_uq').on(t.email)]);

export const accountIdentities = pgTable('account_identities', {
  provider: text().notNull(), // google | apple
  subject: text().notNull(),
  accountId: uuid().notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  createdAt: now(),
}, (t) => [primaryKey({ columns: [t.provider, t.subject] })]);

export const refreshTokens = pgTable('refresh_tokens', {
  id: uuid().primaryKey().defaultRandom(),
  accountId: uuid().notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  tokenHash: text().notNull(),
  familyId: uuid().notNull(), // tokens da mesma cadeia de rotação
  expiresAt: ts().notNull(),
  revokedAt: ts(),
  userAgent: text(),
  createdAt: now(),
}, (t) => [uniqueIndex('refresh_tokens_hash_uq').on(t.tokenHash)]);

export const passwordResets = pgTable('password_resets', {
  id: uuid().primaryKey().defaultRandom(),
  accountId: uuid().notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  tokenHash: text().notNull(),
  expiresAt: ts().notNull(),
  usedAt: ts(),
  createdAt: now(),
}, (t) => [uniqueIndex('password_resets_hash_uq').on(t.tokenHash)]);

// ---------------------------------------------------------------------------
// Perfis (pessoas). Todo dado de treino, saúde e alimentação é do perfil.
// ---------------------------------------------------------------------------

export const profiles = pgTable('profiles', {
  id: uuid().primaryKey().defaultRandom(),
  accountId: uuid().notNull().references(() => accounts.id, { onDelete: 'cascade' }), // conta titular (cobrança)
  name: text().notNull(),
  palette: text().notNull().default('lima'),
  // mostra o próprio progresso (sequência, treino e proteína do dia, quilos perdidos) para os outros perfis da casa
  shareHousehold: boolean().notNull().default(false),
  birthDate: date(),
  sex: text(), // F | M | nao_informado
  heightCm: integer(),
  weightKg: real(),
  goal: text(), // hipertrofia | forca | emagrecimento | condicionamento
  experience: text(), // nunca | lt_6m | 6m_2a | gt_2a
  level: text().notNull().default('iniciante'), // iniciante | intermediario | avancado
  levelSince: ts().notNull().defaultNow(),
  daysPerWeek: integer().notNull().default(3),
  trainingWeekdays: integer().array().notNull().default(sql`'{1,3,5}'::int[]`), // 0 = domingo
  minutesPerSession: integer().notNull().default(45),
  place: text().notNull().default('academia'), // academia | casa | ambos
  homeEquipment: text().array().notNull().default(sql`'{}'::text[]`),
  limitations: text().array().notNull().default(sql`'{}'::text[]`),
  tempLimitations: jsonb().$type<{ region: string; until: string }[]>().notNull().default([]),
  units: text().notNull().default('kg'),
  tz: text().notNull().default('America/Sao_Paulo'),
  defaultRestSeconds: integer().notNull().default(90),
  medicalClearanceRecommended: boolean().notNull().default(false),
  onboardedAt: ts(),
  createdAt: now(),
  updatedAt: now(),
  deletedAt: ts(),
}, (t) => [index('profiles_account_idx').on(t.accountId)]);

// Quem pode acessar cada perfil. O titular é "owner" de todos os perfis da conta;
// quem aceita um convite vira "self" só do próprio perfil.
export const profileMembers = pgTable('profile_members', {
  profileId: uuid().notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  accountId: uuid().notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  role: text().notNull(), // owner | self
  createdAt: now(),
}, (t) => [primaryKey({ columns: [t.profileId, t.accountId] }), index('profile_members_account_idx').on(t.accountId)]);

// Consentimentos. Termos e privacidade são da conta; dados de saúde são de cada perfil.
// Nunca se apaga: revogar cria um registro novo com granted = false.
export const consents = pgTable('consents', {
  id: uuid().primaryKey().defaultRandom(),
  accountId: uuid().notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  profileId: uuid().references(() => profiles.id, { onDelete: 'cascade' }),
  kind: text().notNull(), // terms | privacy | health_data | marketing_email
  documentVersion: text().notNull(),
  granted: boolean().notNull(),
  // nome declarado por quem aceitou o consentimento de saúde (a própria pessoa do perfil)
  declaredName: text(),
  ip: text(),
  userAgent: text(),
  createdAt: now(),
}, (t) => [index('consents_account_idx').on(t.accountId), index('consents_profile_idx').on(t.profileId)]);

// Anamnese versionada. O conteúdo completo fica criptografado (dado sensível).
export const anamneses = pgTable('anamneses', {
  id: uuid().primaryKey().defaultRandom(),
  profileId: uuid().notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  version: integer().notNull(),
  dataEnc: text().notNull(),
  createdAt: now(),
}, (t) => [uniqueIndex('anamneses_profile_version_uq').on(t.profileId, t.version)]);

// ---------------------------------------------------------------------------
// Catálogo de exercícios (global). O id é um slug legível, não UUID.
// ---------------------------------------------------------------------------

export const exercises = pgTable('exercises', {
  id: text().primaryKey(),
  namePt: text().notNull(),
  nameEn: text(),
  muscle: text().notNull(),
  secondary: text().array().notNull().default(sql`'{}'::text[]`),
  equipment: text().notNull(), // texto exibido
  equipmentKind: text().notNull(), // barra | halter | maquina | polia | peso_corporal | kettlebell | elastico | smith
  requiresHome: text().array().notNull().default(sql`'{}'::text[]`), // itens de home_equipment necessários (qualquer um)
  place: text().notNull(), // academia | casa | ambos
  level: text().notNull(),
  pattern: text().notNull(),
  stresses: text().array().notNull().default(sql`'{}'::text[]`), // regiões exigidas: ombro, joelho, lombar, punho, quadril
  timed: boolean().notNull().default(false), // reps = segundos (prancha)
  category: text().notNull().default('forca'), // forca | alongamento | mobilidade | cardio | pliometria | olimpico | strongman
  baseKg: real(), // carga de referência (intermediário, 78 kg)
  chain: text(), // cadeia de progressão da calistenia (flexao, barra, pernas…)
  step: integer(), // posição na cadeia: 0 = mais fácil
  cues: text().array().notNull().default(sql`'{}'::text[]`),
  mistakes: text().array().notNull().default(sql`'{}'::text[]`),
  cuesSource: text(), // null = curado à mão · 'ia' = passo a passo gerado pela IA sob demanda
  search: text().notNull(),
  aliases: text().array().notNull().default(sql`'{}'::text[]`),
  curated: boolean().notNull().default(false),
  source: text(),
  sourceId: text(),
  updatedAt: now(),
}, (t) => [index('exercises_muscle_idx').on(t.muscle)]);

export const exerciseMedia = pgTable('exercise_media', {
  id: uuid().primaryKey().defaultRandom(),
  exerciseId: text().notNull().references(() => exercises.id, { onDelete: 'cascade' }),
  kind: text().notNull(), // start | end | gif | video
  url: text().notNull(),
  license: text(),
  attribution: text(),
}, (t) => [index('exercise_media_ex_idx').on(t.exerciseId)]);

// ---------------------------------------------------------------------------
// Plano
// ---------------------------------------------------------------------------

export const plans = pgTable('plans', {
  id: uuid().primaryKey().defaultRandom(),
  profileId: uuid().notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  status: text().notNull().default('active'), // active | archived
  generatedBy: text().notNull(), // template | llm
  llmModel: text(),
  editedByUser: boolean().notNull().default(false),
  originalSnapshot: jsonb().notNull(),
  coachNote: text(),
  createdAt: now(),
  updatedAt: now(),
}, (t) => [index('plans_profile_idx').on(t.profileId, t.status)]);

export const planWorkouts = pgTable('plan_workouts', {
  id: uuid().primaryKey().defaultRandom(),
  planId: uuid().notNull().references(() => plans.id, { onDelete: 'cascade' }),
  code: text().notNull(),
  name: text().notNull(),
  focus: text().array().notNull().default(sql`'{}'::text[]`),
  position: integer().notNull(),
}, (t) => [index('plan_workouts_plan_idx').on(t.planId)]);

export const planExercises = pgTable('plan_exercises', {
  id: uuid().primaryKey().defaultRandom(),
  planWorkoutId: uuid().notNull().references(() => planWorkouts.id, { onDelete: 'cascade' }),
  exerciseId: text().notNull().references(() => exercises.id),
  position: integer().notNull(),
  sets: integer().notNull(),
  repMin: integer().notNull(),
  repMax: integer().notNull(),
  targetKg: real(),
  restSeconds: integer().notNull(),
  supersetNext: boolean().notNull().default(false), // bi-set: faz o próximo exercício em seguida, sem descanso
  role: text().notNull().default('main'), // main | warmup (aquecimento) | cooldown (alongamento final)
}, (t) => [index('plan_exercises_pw_idx').on(t.planWorkoutId)]);

// ---------------------------------------------------------------------------
// Sessões de treino. O id da sessão e de cada série é gerado no aparelho (offline).
// ---------------------------------------------------------------------------

export const sessions = pgTable('sessions', {
  id: uuid().primaryKey(),
  profileId: uuid().notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  planWorkoutId: uuid().references(() => planWorkouts.id, { onDelete: 'set null' }),
  workoutCode: text(),
  workoutName: text(),
  startedAt: ts().notNull(),
  finishedAt: ts(),
  lastActivityAt: ts().notNull(),
  status: text().notNull().default('open'), // open | done | incomplete
  feel: text(), // facil | ok | pesado
  volumeKg: real().notNull().default(0),
  durationS: integer().notNull().default(0),
  setsDone: integer().notNull().default(0),
  setsPlanned: integer().notNull().default(0),
  updatedAt: now(),
}, (t) => [index('sessions_profile_started_idx').on(t.profileId, t.startedAt)]);

export const sessionSets = pgTable('session_sets', {
  id: uuid().primaryKey(),
  sessionId: uuid().notNull().references(() => sessions.id, { onDelete: 'cascade' }),
  exerciseId: text().notNull().references(() => exercises.id),
  position: integer().notNull(),
  setIndex: integer().notNull(),
  kg: real().notNull().default(0),
  reps: integer().notNull(),
  doneAt: ts().notNull(),
  updatedAt: now(),
}, (t) => [index('session_sets_session_idx').on(t.sessionId)]);

export const sessionSwaps = pgTable('session_swaps', {
  id: uuid().primaryKey().defaultRandom(),
  sessionId: uuid().notNull().references(() => sessions.id, { onDelete: 'cascade' }),
  position: integer().notNull(),
  fromExerciseId: text().notNull(),
  toExerciseId: text().notNull(),
  at: now(),
});

export const painReports = pgTable('pain_reports', {
  id: uuid().primaryKey().defaultRandom(),
  profileId: uuid().notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  sessionId: uuid().references(() => sessions.id, { onDelete: 'set null' }),
  exerciseId: text(),
  region: text().notNull(),
  intensity: text().notNull(), // leve | moderada | forte
  action: text().notNull(), // swap | reduce | drop_set | skip
  createdAt: now(),
}, (t) => [index('pain_reports_profile_idx').on(t.profileId, t.createdAt)]);

export const personalRecords = pgTable('personal_records', {
  id: uuid().primaryKey().defaultRandom(),
  profileId: uuid().notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  exerciseId: text().notNull().references(() => exercises.id),
  kg: real().notNull(),
  reps: integer().notNull(),
  est1rm: real().notNull(),
  previousKg: real(),
  previousReps: integer(),
  sessionId: uuid().references(() => sessions.id, { onDelete: 'set null' }),
  achievedAt: ts().notNull(),
}, (t) => [index('personal_records_idx').on(t.profileId, t.exerciseId)]);

// ---------------------------------------------------------------------------
// Personal (IA)
// ---------------------------------------------------------------------------

export const coachMessages = pgTable('coach_messages', {
  id: uuid().primaryKey().defaultRandom(),
  profileId: uuid().notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  role: text().notNull(), // user | assistant
  text: text().notNull(),
  context: jsonb(),
  actions: jsonb(),
  tokensIn: integer(),
  tokensOut: integer(),
  createdAt: now(),
}, (t) => [index('coach_messages_profile_idx').on(t.profileId, t.createdAt)]);

// Notas do personal geradas 1×/dia (hoje) ou 1×/semana (alimentação) e cacheadas.
export const coachNotes = pgTable('coach_notes', {
  profileId: uuid().notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  kind: text().notNull(), // daily | weekly_nutrition
  forDate: date().notNull(),
  text: text().notNull(),
  createdAt: now(),
}, (t) => [primaryKey({ columns: [t.profileId, t.kind, t.forDate] })]);

// ---------------------------------------------------------------------------
// Alimentação
// ---------------------------------------------------------------------------

export const foods = pgTable('foods', {
  id: text().primaryKey(),
  source: text().notNull(), // taco | off | custom
  name: text().notNull(),
  search: text().notNull(),
  category: text(),
  // nutrientes por 100 g
  kcal100: real().notNull(),
  protein100: real().notNull(),
  carbs100: real().notNull(),
  fat100: real().notNull(),
  // porção padrão exibida
  portionLabel: text().notNull(),
  portionG: real().notNull(),
  portions: jsonb().$type<{ label: string; g: number }[]>().notNull().default([]),
  popular: integer().notNull().default(0),
  barcode: text(),
});

export const nutritionEntries = pgTable('nutrition_entries', {
  id: uuid().primaryKey(), // gerado no aparelho
  profileId: uuid().notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  date: date().notNull(),
  meal: text().notNull(), // cafe | almoco | lanche | jantar
  foodId: text().notNull().references(() => foods.id),
  qty: real().notNull(),
  grams: real().notNull(),
  // snapshot no momento do registro
  kcal: real().notNull(),
  proteinG: real().notNull(),
  carbsG: real().notNull(),
  fatG: real().notNull(),
  createdAt: now(),
  updatedAt: now(),
  deletedAt: ts(),
}, (t) => [index('nutrition_entries_profile_date_idx').on(t.profileId, t.date)]);

export const nutritionGoals = pgTable('nutrition_goals', {
  profileId: uuid().primaryKey().references(() => profiles.id, { onDelete: 'cascade' }),
  kcal: integer().notNull(),
  proteinG: integer().notNull(),
  carbsG: integer().notNull(),
  fatG: integer().notNull(),
  source: text().notNull().default('auto'), // auto | manual
  updatedAt: now(),
});

// ---------------------------------------------------------------------------
// Notificações
// ---------------------------------------------------------------------------

export const notificationSettings = pgTable('notification_settings', {
  profileId: uuid().primaryKey().references(() => profiles.id, { onDelete: 'cascade' }),
  workoutReminder: boolean().notNull().default(true),
  time: text().notNull().default('07:00'),
  weekdays: integer().array().notNull().default(sql`'{1,3,5}'::int[]`),
  restEnd: boolean().notNull().default(true),
  weeklySummary: boolean().notNull().default(false),
  tz: text().notNull().default('America/Sao_Paulo'),
  lastReminderOn: date(),
  lastWeeklyOn: date(),
  // hábitos: proteína à tarde (se estiver abaixo), pesagem semanal e planejamento do fim de semana (sexta)
  proteinReminder: boolean().notNull().default(true),
  proteinTime: text().notNull().default('16:00'),
  weighReminder: boolean().notNull().default(true),
  weighWeekday: integer().notNull().default(1),
  weighTime: text().notNull().default('07:30'),
  weekendReminder: boolean().notNull().default(true),
  lastProteinOn: date(),
  lastWeighOn: date(),
  lastWeekendOn: date(),
  updatedAt: now(),
});

export const pushSubscriptions = pgTable('push_subscriptions', {
  id: uuid().primaryKey().defaultRandom(),
  accountId: uuid().notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  profileId: uuid().references(() => profiles.id, { onDelete: 'cascade' }),
  endpoint: text().notNull(),
  p256dh: text().notNull(),
  auth: text().notNull(),
  userAgent: text(),
  createdAt: now(),
  lastOkAt: ts(),
}, (t) => [uniqueIndex('push_subscriptions_endpoint_uq').on(t.endpoint)]);

export const scheduledPushes = pgTable('scheduled_pushes', {
  id: uuid().primaryKey().defaultRandom(),
  accountId: uuid().notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  profileId: uuid().notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  fireAt: ts().notNull(),
  title: text().notNull(),
  body: text().notNull(),
  sentAt: ts(),
  canceledAt: ts(),
  createdAt: now(),
}, (t) => [index('scheduled_pushes_fire_idx').on(t.fireAt)]);

// ---------------------------------------------------------------------------
// Família, assinatura e LGPD
// ---------------------------------------------------------------------------

export const invites = pgTable('invites', {
  id: uuid().primaryKey().defaultRandom(),
  accountId: uuid().notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  code: text().notNull(),
  name: text(), // nome sugerido para o perfil de quem vai aceitar
  expiresAt: ts().notNull(),
  status: text().notNull().default('pending'), // pending | accepted | canceled
  acceptedByAccountId: uuid().references(() => accounts.id, { onDelete: 'set null' }),
  profileId: uuid().references(() => profiles.id, { onDelete: 'set null' }),
  createdAt: now(),
}, (t) => [uniqueIndex('invites_code_uq').on(t.code)]);

export const subscriptions = pgTable('subscriptions', {
  accountId: uuid().primaryKey().references(() => accounts.id, { onDelete: 'cascade' }),
  planId: text().notNull(), // mensal | anual | familia
  status: text().notNull(), // trialing | active | past_due | canceled
  gateway: text().notNull(),
  gatewayCustomerId: text(),
  gatewaySubscriptionId: text(),
  currentPeriodEnd: ts(),
  trialEnd: ts(),
  updatedAt: now(),
});

export const billingEvents = pgTable('billing_events', {
  id: text().primaryKey(), // id do evento no gateway (idempotência do webhook)
  type: text().notNull(),
  receivedAt: now(),
});

export const dataExports = pgTable('data_exports', {
  id: uuid().primaryKey().defaultRandom(),
  accountId: uuid().notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  status: text().notNull().default('queued'), // queued | running | done | failed
  contentEnc: text(),
  tokenHash: text(),
  expiresAt: ts(),
  createdAt: now(),
});

// Jobs em segundo plano. Sempre têm dono (conta e, quando for o caso, perfil).
export const jobs = pgTable('jobs', {
  id: uuid().primaryKey().defaultRandom(),
  accountId: uuid().notNull().references(() => accounts.id, { onDelete: 'cascade' }),
  profileId: uuid().references(() => profiles.id, { onDelete: 'cascade' }),
  kind: text().notNull(), // plan_generate | export
  status: text().notNull().default('queued'), // queued | running | done | failed
  step: text(),
  payload: jsonb(),
  result: jsonb(),
  error: text(),
  attempts: integer().notNull().default(0),
  runAfter: ts().notNull().defaultNow(),
  createdAt: now(),
  updatedAt: now(),
}, (t) => [index('jobs_status_idx').on(t.status, t.runAfter)]);

// Medidas corporais (dado de saúde: exige consentimento, entra na exportação e na exclusão).
export const bodyMeasurements = pgTable('body_measurements', {
  id: uuid().primaryKey(), // gerado no aparelho
  profileId: uuid().notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  date: date().notNull(),
  weightKg: real(),
  bodyFatPct: real(),
  neckCm: real(),
  chestCm: real(),
  waistCm: real(),
  hipCm: real(),
  armCm: real(),
  thighCm: real(),
  calfCm: real(),
  note: text(),
  createdAt: now(),
  updatedAt: now(),
}, (t) => [index('body_measurements_profile_date_idx').on(t.profileId, t.date)]);

// Entrevista alimentar e cardápio gerado
export const nutritionPreferences = pgTable('nutrition_preferences', {
  profileId: uuid().primaryKey().references(() => profiles.id, { onDelete: 'cascade' }),
  data: jsonb().notNull(),
  updatedAt: now(),
});

export const mealPlans = pgTable('meal_plans', {
  id: uuid().primaryKey().defaultRandom(),
  profileId: uuid().notNull().references(() => profiles.id, { onDelete: 'cascade' }),
  status: text().notNull().default('active'), // active | archived
  kcal: integer().notNull(), proteinG: integer().notNull(), carbsG: integer().notNull(), fatG: integer().notNull(),
  seed: integer().notNull().default(0),
  days: integer().notNull().default(1), // 1 = cardápio de um dia (antigo) · 7 = semana (seg..dom)
  groupId: uuid(), // cardápio da casa: mesmo id para os perfis que comem a mesma comida
  createdAt: now(),
}, (t) => [index('meal_plans_profile_idx').on(t.profileId, t.status), index('meal_plans_group_idx').on(t.groupId)]);

export const mealPlanItems = pgTable('meal_plan_items', {
  id: uuid().primaryKey().defaultRandom(),
  mealPlanId: uuid().notNull().references(() => mealPlans.id, { onDelete: 'cascade' }),
  day: integer().notNull().default(0), // 0 = segunda … 6 = domingo
  meal: text().notNull(),
  mealPosition: integer().notNull(),
  position: integer().notNull(),
  role: text().notNull(),
  foodId: text().notNull().references(() => foods.id),
  grams: real().notNull(),
}, (t) => [index('meal_plan_items_plan_idx').on(t.mealPlanId)]);

export const legalDocuments = pgTable('legal_documents', {
  slug: text().notNull(), // termos | privacidade
  version: text().notNull(),
  title: text().notNull(),
  sections: jsonb().$type<{ title: string; body: string }[]>().notNull(),
  publishedAt: now(),
}, (t) => [primaryKey({ columns: [t.slug, t.version] })]);

// Registro mínimo de exclusões e de apagamentos para o /sync (tombstones).
export const deletionLog = pgTable('deletion_log', {
  id: uuid().primaryKey().defaultRandom(),
  anonId: text().notNull(),
  deletedAt: now(),
});

export const tombstones = pgTable('tombstones', {
  id: uuid().primaryKey().defaultRandom(),
  accountId: uuid().notNull(),
  profileId: uuid(),
  entity: text().notNull(), // profile | session | nutrition_entry
  entityId: text().notNull(),
  at: now(),
}, (t) => [index('tombstones_account_at_idx').on(t.accountId, t.at)]);

export const supportTickets = pgTable('support_tickets', {
  id: uuid().primaryKey().defaultRandom(),
  accountId: uuid().references(() => accounts.id, { onDelete: 'set null' }),
  subject: text().notNull(),
  message: text().notNull(),
  appVersion: text(),
  device: text(),
  createdAt: now(),
});
