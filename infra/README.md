# Infra

## Local

```bash
docker compose -f infra/docker-compose.yml up -d   # Postgres + API em http://localhost:3000
cd web && cp .env.example .env.local && npm run dev  # front em modo real, ligado na API
```

## Railway (produção)

1. **New Project → Deploy from GitHub repo** e escolha `treinae`.
2. No serviço criado, em **Settings → Root Directory**, coloque `api`. O `railway.json` dali usa o `Dockerfile`.
3. **New → Database → PostgreSQL** no mesmo projeto.
4. Em **Variables** do serviço da API:
   - `DATABASE_URL` = `${{Postgres.DATABASE_URL}}`
   - `JWT_SECRET` = string aleatória longa (`openssl rand -base64 48`)
   - `DATA_KEY` = `openssl rand -base64 32` (criptografia da anamnese; **não perca**, sem ela os dados não abrem)
   - `APP_URL` = URL do front (ex.: `https://treinae.vercel.app`)
   - `API_URL` = URL pública da API (aba **Networking → Generate Domain**)
   - `NODE_ENV` = `production`
5. Opcionais: `VAPID_PUBLIC_KEY`/`VAPID_PRIVATE_KEY` (`npx web-push generate-vapid-keys`), `RESEND_API_KEY`, `GOOGLE_CLIENT_ID`, `APPLE_CLIENT_ID`, `AI_PROVIDER` + chave, e as do Stripe. A lista completa está em `api/.env.example`.

A API aplica as migrações e popula o catálogo sozinha ao subir. O `/health` é o healthcheck.

## Front (Vercel)

1. **Add New → Project**, escolha `treinae`, **Root Directory** = `web`.
2. Framework: Vite. Build: `npm run build`. Output: `dist`.
3. Variável `VITE_API_URL` = URL da API no Railway. Opcionais: `VITE_GOOGLE_CLIENT_ID`, `VITE_APPLE_CLIENT_ID`.

Sem `VITE_API_URL` o front sobe em modo demonstração (dados de exemplo), útil para prévias.
