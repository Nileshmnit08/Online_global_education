# Online Global Education — System Architecture

## 1. High-Level Request & Data Flow

```mermaid
flowchart LR
  Browser["Browser (apps/web Next.js 16)"] -->|"/api/v1/* (same-origin)"| NextProxy["Next.js Rewrite Proxy (next.config.ts)"]
  NextProxy -->|"${API_URL}/api/v1/*"| NestAPI["NestJS API (services/api)"]
  NestAPI --> Guards["Throttler -> JwtAuth -> Roles -> Permission -> Policy"]
  Guards --> Controllers["38 Controllers / 18 Feature Modules"]
  Controllers --> Services["Domain Services & Rules"]
  Services --> Prisma["Shared DatabaseModule / PrismaService"]
  Prisma -->|"PostgreSQL + PgBouncer (:6543)"| Supabase["Supabase PostgreSQL"]
  Services -.->|"Mock / Unconfigured Adapters"| External["Email / SMS / Push / Storage / External Meeting URL"]
```

---

## 2. How Frontend Requests Reach the Backend

- `apps/web/src/lib/api.ts` sends all requests to `/api/v1${path}` with `credentials: 'same-origin'` and an in-memory `Authorization: Bearer <accessToken>` header.
- `apps/web/next.config.ts` rewrites `/api/v1/:path*` to `${API_URL}/api/v1/:path*` (resolved at **build time** by `apps/web/src/lib/apiUrl.ts`, defaulting to `https://api-brown-seven-35.vercel.app` on Vercel if `API_URL` is unset, or `http://localhost:3000` locally).
- Keeping `/api/v1/*` same-origin allows `edu_refresh_token` (`httpOnly`, `sameSite: 'lax'`, `path: '/api/v1/identity'`) to work as a first-party cookie.

---

## 3. Authentication, Session & Role Verification

1. **Login / Registration (`IdentityController`):**
   - Validates DTOs (`class-validator` + global `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true })`).
   - Hashes/verifies passwords using **Argon2id**.
   - Creates a `UserSession` row, issues a short-lived JWT access token (`sub`, `sid`, `roles`, `sv`, `type: 'access'`) and a rotating JWT refresh token (`sub`, `sid`, `jti`, `type: 'refresh'`), and sets the `edu_refresh_token` `httpOnly` cookie.
2. **Client Session Persistence (`apps/web/src/lib/session.tsx`):**
   - Stores `accessToken` **in memory only**; stores only `'edu.session' = '1'` in `localStorage` as a hint.
   - On page reload, calls `POST /api/v1/identity/refresh` coordinated across browser tabs using `navigator.locks` (`edu-token-refresh`).
3. **Server Request Authorization Pipeline (`services/api/src/app.module.ts`):**
   - `ThrottlerGuard` (in-memory rate limiter, default `60` req / `60s`)
   - `JwtAuthGuard` + `JwtStrategy` (verifies Bearer JWT signature, `type === 'access'`, active non-revoked/non-expired `UserSession`, `accountStatus === 'ACTIVE'`, and `payload.sv === user.securityVersion`)
   - `RolesGuard` (`@Roles(...)` OR-check on `user.roles`)
   - `PermissionGuard` (`@RequirePermissions(...)` checks `PermissionService`; `SUPER_ADMIN` receives `['*']`; validates optional `x-active-role`)
   - `PolicyGuard` (`@RequirePolicy(...)`, currently used for `SELF_OR_ADMIN` on `GET /api/v1/users/:id/profile`)
   - `GlobalExceptionFilter` & `ResponseEnvelopeInterceptor` (normalizes all responses into `{ data, meta: { requestId, timestamp }, error }`)

---

## 4. Database Access & Module Communication

- **Single Shared `PrismaClient`:** `@Global()` `DatabaseModule` (`services/api/src/database/database.module.ts`) provides and exports one `PrismaService` instance (`services/api/src/database/prisma.service.ts`) shared across all 18 feature modules.
- **Cold-Start & Shutdown Safety:** `PrismaService.onModuleInit()` catches connection errors and logs sanitized diagnostics (`services/api/src/database/database-diagnostics.ts`) so `/api/v1/health` remains reachable (`503` instead of `500` crash). `main.ts` calls `app.enableShutdownHooks()` for clean `$disconnect()`.
- **Inter-Module Communication:** Synchronous NestJS DI module imports (e.g., `LearningDeliveryModule` imports `LearningContentModule`; `ClassesModule` imports `TutorAvailability` / `Identity` / `Authorization` / `Notifications`). No message broker (SQS/BullMQ/Redis) is active in runtime code.

---

## 5. Background Tasks, Notifications, Files & Enrolments

- **Background Notification Jobs:** `NotificationMonitorController` (`POST/GET /api/v1/internal/notification-job`, guarded by `NOTIFICATION_JOB_SECRET` >= 32 chars) triggers `NotificationMonitorService.run()` for scheduled class reminders (24h/1h/15m) and retryable delivery processing.
- **Notifications:** Stored in `notifications`, `announcements`, `user_device_tokens`, `notification_preferences`, `notification_delivery_attempts`, and `notification_delivery_logs`. Email/push adapters in `NotificationsModule` are currently `UnconfiguredEmailProvider` / `UnconfiguredPushProvider` (in-app notifications work; external push/email delivery is unconfigured).
- **File Uploads:**
  - User profile photos use `MockStorageAdapter` (in-memory `Map`, validates JPEG/PNG/WebP/PDF magic bytes).
  - Learning content & assignment uploads use `PrivateObjectStorageAdapter` (HMAC-signed presigned URLs against `PRIVATE_STORAGE_BASE_URL`; no real S3/R2/Supabase Storage SDK wired; `completeAssignmentUpload` explicitly rejects uploads with `409 ConflictException`).
- **Course Enrolment:** `EnrolmentService` uses PostgreSQL transactions and advisory locks to prevent duplicate active enrolments and enforce course capacity before creating `StudentCourseEnrolment` records.
