import { z } from 'zod';

// Toda configuração vem do ambiente. Falha cedo e com mensagem clara se faltar algo obrigatório.
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(3000),
  LOG_LEVEL: z.string().default('info'),
  DATABASE_URL: z.string().default('postgres://treinae:treinae@localhost:5432/treinae'),
  JWT_SECRET: z.string().min(16).default('dev-secret-troque-em-producao-0000'),
  DATA_KEY: z.string().default(''),
  APP_URL: z.string().default('http://localhost:5173'),
  API_URL: z.string().default('http://localhost:3000'),
  CORS_ORIGINS: z.string().default(''),

  GOOGLE_CLIENT_ID: z.string().default(''),
  APPLE_CLIENT_ID: z.string().default(''),

  AI_PROVIDER: z.enum(['none', 'anthropic', 'openai']).default('none'),
  AI_MODEL: z.string().default(''),
  ANTHROPIC_API_KEY: z.string().default(''),
  OPENAI_API_KEY: z.string().default(''),

  VAPID_PUBLIC_KEY: z.string().default(''),
  VAPID_PRIVATE_KEY: z.string().default(''),
  VAPID_SUBJECT: z.string().default('mailto:contato@treinae.app'),

  RESEND_API_KEY: z.string().default(''),
  EMAIL_FROM: z.string().default('Treinaê <nao-responda@treinae.app>'),

  BILLING_GATEWAY: z.enum(['dev', 'stripe']).default('dev'),
  STRIPE_SECRET_KEY: z.string().default(''),
  STRIPE_WEBHOOK_SECRET: z.string().default(''),
  STRIPE_PRICE_MENSAL: z.string().default(''),
  STRIPE_PRICE_ANUAL: z.string().default(''),
  STRIPE_PRICE_FAMILIA: z.string().default(''),

  RUN_WORKER: z.enum(['true', 'false']).default('true'),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error('Configuração inválida:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}
export const config = parsed.data;

if (config.NODE_ENV === 'production') {
  const missing: string[] = [];
  if (config.JWT_SECRET.startsWith('dev-secret')) missing.push('JWT_SECRET');
  if (!config.DATA_KEY) missing.push('DATA_KEY');
  if (missing.length) {
    console.error(`Em produção estas variáveis são obrigatórias: ${missing.join(', ')}`);
    process.exit(1);
  }
}
