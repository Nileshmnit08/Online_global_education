# EDU-007 — Central Identity & Authentication Module Guide

**Sprint:** EDU-007  
**Service:** `services/api` (`@edu/api`)  
**ORM:** Prisma ([ADR-0013](../adr/0013-orm-selection-prisma.md))

---

## 1. Environment Variables

Copy `services/api/.env.example` to `services/api/.env`:

| Variable | Description | Example / Default |
|---|---|---|
| `NODE_ENV` | Runtime environment | `development` |
| `PORT` | HTTP listening port | `3000` |
| `CORS_ORIGINS` | Comma-separated allowed origins | `http://localhost:3001,http://localhost:3002` |
| `DATABASE_URL` | PostgreSQL connection string | `postgresql://edu_dev:edu_dev_password@localhost:5432/edu_platform?schema=public` |
| `JWT_ACCESS_SECRET` | Signing secret for 15m access JWTs | *(32+ char secret)* |
| `JWT_ACCESS_TTL_SECONDS` | Access token TTL in seconds | `900` |
| `JWT_REFRESH_SECRET` | Signing secret for refresh JWTs | *(32+ char secret)* |
| `JWT_REFRESH_TTL_SECONDS` | Refresh token TTL in seconds | `1209600` (14 days) |
| `COOKIE_SECURE` | Set `Secure` flag on refresh cookie | `true` in staging/prod; `false` local HTTP |
| `THROTTLE_TTL_MS` | Rate-limit window (ms) | `60000` |
| `THROTTLE_LIMIT` | Global requests per window | `60` |

---

## 2. Deployment & Database Migration Steps

1. **Start PostgreSQL & Redis (Local Dev):**
   ```bash
   docker compose -f infrastructure/docker/docker-compose.yml up -d
   ```
   *(Automatically applies `0001_initial_schema.sql`, `0002_security_auth_tables.sql`, and `0003_edu007_identity_alignment.sql`.)*
2. **Generate Prisma Client & Start API:**
   ```bash
   cd services/api
   npm install
   npx prisma generate
   npm run build
   npm test
   npm run start:dev
   ```
3. **Swagger / OpenAPI Documentation:** Available at `http://localhost:3000/api/docs`.
