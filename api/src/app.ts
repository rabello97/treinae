import Fastify, { type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import { serializerCompiler, validatorCompiler, jsonSchemaTransform, type ZodTypeProvider } from 'fastify-type-provider-zod';
import { ZodError } from 'zod';
import { config } from './config.js';
import { AppError } from './lib/errors.js';
import { routes } from './modules/index.js';

export async function buildApp(opts: { logger?: boolean } = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: opts.logger === false ? false : {
      level: config.LOG_LEVEL,
      // nunca logar corpo nem cabeçalho de autorização (dados de saúde e tokens)
      redact: ['req.headers.authorization', 'req.headers.cookie'],
    },
    trustProxy: true,
    bodyLimit: 1024 * 1024,
  }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  // origem do navegador nunca tem barra no fim: "https://x.app/" na variável viraria bloqueio de CORS
  const origins = [config.APP_URL, ...config.CORS_ORIGINS.split(',')].map((s) => s.trim().replace(/\/+$/, '')).filter(Boolean);
  await app.register(cors, {
    origin: config.NODE_ENV === 'production' ? origins : true,
    credentials: false,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  });
  // nos testes o limite só vale quando o teste pede (cabeçalho x-test-rate-limit)
  await app.register(rateLimit, { global: false, allowList: (req) => config.NODE_ENV === 'test' && !req.headers['x-test-rate-limit'] });

  await app.register(swagger, {
    openapi: {
      info: { title: 'Treinaê API', version: '1.0.0', description: 'API do Treinaê. Veja docs/BACKEND.md.' },
      components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } } },
      security: [{ bearer: [] }],
    },
    transform: jsonSchemaTransform,
  });

  // O webhook do gateway precisa do corpo cru para validar a assinatura.
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (req, body, done) => {
    (req as any).rawBody = body;
    if (!body) return done(null, undefined);
    try { done(null, JSON.parse(body as string)); } catch (e) { (e as any).statusCode = 400; done(e as Error, undefined); }
  });

  app.setErrorHandler((err, req, reply) => {
    if (err instanceof AppError) {
      return reply.status(err.status).send({ error: err.code, message: err.message, details: err.details });
    }
    if (err instanceof ZodError || (err as any).validation || (err as any).code === 'FST_ERR_VALIDATION') {
      return reply.status(400).send({ error: 'validation_error', message: 'Dados inválidos', details: (err as any).validation ?? (err as any).issues });
    }
    if ((err as any).statusCode === 429) {
      return reply.status(429).send({ error: 'too_many_attempts', message: 'Muitas tentativas. Tente de novo em instantes.' });
    }
    if ((err as any).statusCode && (err as any).statusCode < 500) {
      return reply.status((err as any).statusCode).send({ error: 'bad_request', message: (err as Error).message });
    }
    req.log.error(err);
    return reply.status(500).send({ error: 'internal_error', message: 'Erro interno' });
  });

  app.get('/health', { schema: { hide: true } }, async () => ({ ok: true }));
  await app.register(routes);
  return app;
}
