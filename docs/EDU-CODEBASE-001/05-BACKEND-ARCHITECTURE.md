# 05 — Backend Architecture (`services/api`)

**Sprint:** `EDU-CODEBASE-001`  
**Audit Date:** 2026-12-22  

---

## 1. Framework & Bootstrap Configuration

- **Package:** `@edu/api` (`services/api/package.json`)
- **Framework:** NestJS `^10.4.0` (Express platform via `@nestjs/platform-express`), TypeScript `^5.6.2` (`strict: true`, `noImplicitAny: true`, `strictNullChecks: true`, `target: "ES2022"`).
- **ORM:** Prisma `^5.20.0` (`@prisma/client`).
- **Bootstrap (`services/api/src/main.ts`):**
  - `app.enableShutdownHooks()`
  - `helmet()` and `cookieParser()` enabled globally.
  - CORS: `origin: CORS_ORIGINS` (default `http://localhost:3001`), `credentials: true`.
  - Global `ValidationPipe`: `{ whitelist: true, forbidNonWhitelisted: true, transform: true }`.
  - Swagger/OpenAPI mounted at `/api/docs` with `addBearerAuth()`.
  - **No `app.setGlobalPrefix()`**: controllers explicitly declare `@Controller('api/v1/...')`.

---

## 2. Global Request Pipeline (`src/app.module.ts`)

```mermaid
flowchart LR
    Req["Incoming HTTP Request"] --> Helmet["helmet() + cookieParser() + CORS"]
    Helmet --> Throttle["ThrottlerGuard (60 req / 60s default)"]
    Throttle --> JWT["JwtAuthGuard (@Public bypass)"]
    JWT --> Roles["RolesGuard (@Roles)"]
    Roles --> Perm["PermissionGuard (@RequirePermissions)"]
    Perm --> Policy["PolicyGuard (@RequirePolicy)"]
    Policy --> Pipe["ValidationPipe (whitelist + forbidNonWhitelisted)"]
    Pipe --> Ctrl["Controller -> Service -> Repository / PrismaService"]
    Ctrl --> Env["ResponseEnvelopeInterceptor ({ data, meta, error })"]
    Ctrl -.->|Exception| Filter["GlobalExceptionFilter"]
```

- **Global Providers in `AppModule`:**
  - `ConfigModule.forRoot({ isGlobal: true })`
  - `DatabaseModule` (`@Global()`, exports `PrismaService`)
  - `ThrottlerModule` (`THROTTLE_TTL_MS` = 60000, `THROTTLE_LIMIT` = 60)
  - `APP_GUARD` chain: `ThrottlerGuard` → `JwtAuthGuard` → `RolesGuard` → `PermissionGuard` → `PolicyGuard`
  - `APP_FILTER`: `GlobalExceptionFilter` (`src/common/filters/global-exception.filter.ts`)
  - `APP_INTERCEPTOR`: `ResponseEnvelopeInterceptor` (`src/common/interceptors/response-envelope.interceptor.ts`)

---

## 3. WebSockets, Queues & CLI Tooling

- **WebSocket Gateways:** **None** implemented (`@WebSocketGateway` / `@SubscribeMessage` absent).
- **Job Queues / Cron:** **None** implemented (no BullMQ, `@nestjs/schedule`, or `@Cron`). Background notification dispatch uses an HTTP trigger (`POST/GET /api/v1/internal/notification-job`) protected by `NOTIFICATION_JOB_SECRET` (`>= 32` chars, `crypto.timingSafeEqual`).
- **CLI Scripts (`src/cli/`):**
  - `bootstrap-admin.ts`: One-time `PLATFORM_ADMIN` provisioning using `pg_advisory_xact_lock` and Argon2id.
  - `reset-admin-password.ts`: Resets `SUPER_ADMIN` password, revokes sessions, increments `securityVersion`.
- **Shared Integrations (`src/integrations/`):**
  - `email/`: `EmailService` with `SmtpEmailAdapter` (raw Node `net`/`tls` SMTP), `MockEmailAdapter`, `UnconfiguredEmailAdapter`.
  - `sms/`: `SmsService` with `MockSmsAdapter`.
  - `storage/`: `MockStorageAdapter` (in-memory `Map`) + `learning-content/storage/private-object-storage.adapter.ts` (local filesystem + HMAC-SHA256 signed URLs).
