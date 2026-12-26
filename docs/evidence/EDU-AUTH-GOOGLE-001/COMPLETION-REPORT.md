# EDU-AUTH-GOOGLE-001 — Preflight & Schema Proposal Report

**Sprint ID:** `EDU-AUTH-GOOGLE-001`  
**Date:** 2026-12-26  
**Status:** **BLOCKED — Awaiting Schema/Migration Approval & OAuth Configuration**  
**Branch:** `main` (Commit `d59f4b4`) — All existing uncommitted changes preserved untouched.

---

## 1. Preflight Audit Findings

### A. Standards & Existing Auth Architecture
- Reviewed `docs/engineering/EDU-ENGINEERING-STANDARD-001.md`, `docs/engineering/EDU-ENGINEERING-QA-002.md`, `docs/architecture/technical-standards.md`, and `docs/adr/0002-api-communication-standards.md`.
- **Backend Identity (`services/api/src/modules/identity/`):** `IdentityController` (`@Controller('api/v1/identity')`) handles `register`, `login`, `refresh`, `logout`, `logout-all`, issuing a 15-min in-memory access JWT + `edu_refresh_token` HttpOnly cookie (`path: '/api/v1/identity'`, `sameSite: 'lax'`).
- **Frontend Auth (`apps/web/src/app/(public)/login/page.tsx`, `register/page.tsx`, `src/lib/session.tsx`, `src/lib/api.ts`):** Uses Next.js `/api/v1/:path*` proxy rewrite so HttpOnly cookies share first-party origin.

### B. Provider-Linking Schema Audit (Blocker #1)
- `infra/database/migrations/0001_initial_schema.sql` (lines 180–189) created `authentication_providers` (`id`, `user_id`, `provider_code`, `provider_subject`, `linked_at`, `created_at`, `updated_at`, `UNIQUE(provider_code, provider_subject)`).
- **Gap:** `services/api/prisma/schema.prisma` has **no** `AuthenticationProvider` model, and `User` (`model User`) has **no** relation to `authentication_providers`. Therefore `@prisma/client` cannot query or write provider links without updating `schema.prisma` and generating Prisma client, and `authentication_providers` lacks `provider_email`, `email_verified`, `@@index([userId])`, and `UNIQUE(user_id, provider_code)`.
- Per **Section 18** ("If provider-linking schema is missing, stop before applying a migration and provide an approval-ready schema proposal") and **EDU-ENGINEERING-STANDARD-001 §5.2**, implementation is paused pending owner approval.

### C. OAuth Configuration Audit (Blocker #2)
- **Approved Client ID:** `791209012366-3pc4r58qql8q7p0ihl5n8s5odm9ss70r.apps.googleusercontent.com`
- **Missing Backend Env Vars:** `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_CALLBACK_URL` are not yet present in `services/api/.env.example` or configured in the runtime environment.
- **Unverified Console Settings:** Google Cloud Console Authorized JavaScript Origins, Authorized Redirect URIs, and OAuth Consent Screen require owner verification.

---

## 2. Approval-Ready Schema & Migration Proposal

### Prisma Model (`services/api/prisma/schema.prisma`)
```prisma
model AuthenticationProvider {
  id              String   @id @default(dbgenerated("gen_random_uuid()")) @db.Uuid
  userId          String   @map("user_id") @db.Uuid
  providerCode    String   @map("provider_code") @db.VarChar(32)
  providerSubject String   @map("provider_subject") @db.VarChar(255)
  providerEmail   String?  @map("provider_email") @db.VarChar(255)
  emailVerified   Boolean  @default(false) @map("email_verified")
  linkedAt        DateTime @default(now()) @map("linked_at") @db.Timestamptz(6)
  createdAt       DateTime @default(now()) @map("created_at") @db.Timestamptz(6)
  updatedAt       DateTime @updatedAt @map("updated_at") @db.Timestamptz(6)

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([providerCode, providerSubject])
  @@unique([userId, providerCode])
  @@index([userId])
  @@map("authentication_providers")
}
```
*(Plus `authenticationProviders AuthenticationProvider[]` on `model User`.)*

### Forward-Only Expand SQL Migration (`0039_edu_auth_google_provider.sql`)
- **Impact:** Additive `ALTER TABLE authentication_providers ADD COLUMN IF NOT EXISTS ...` + `CREATE UNIQUE INDEX IF NOT EXISTS` + `CREATE INDEX IF NOT EXISTS`. Zero data loss, backward-compatible with `0001_initial_schema.sql`.
- **Rollback:** `DROP INDEX` / `ALTER TABLE authentication_providers DROP COLUMN IF EXISTS provider_email, DROP COLUMN IF EXISTS email_verified;`

---

## 3. Proposed Callback URLs & Environment Variables

| Environment | `GOOGLE_CALLBACK_URL` | Authorized JS Origin |
|---|---|---|
| **Local Dev** | `http://localhost:3001/api/v1/identity/google/callback` | `http://localhost:3001` |
| **Vercel Preview** | `https://<preview-domain>/api/v1/identity/google/callback` | `https://<preview-domain>` |
| **Production** | `https://online-global-education-web.vercel.app/api/v1/identity/google/callback` | `https://online-global-education-web.vercel.app` |

Required backend env vars (secrets never committed):
```env
GOOGLE_CLIENT_ID=791209012366-3pc4r58qql8q7p0ihl5n8s5odm9ss70r.apps.googleusercontent.com
GOOGLE_CLIENT_SECRET=<owner-provided-secret>
GOOGLE_CALLBACK_URL=http://localhost:3001/api/v1/identity/google/callback
```

---

## 4. Verification Status

| Item | Status | Notes |
|---|---|---|
| Preflight Git & Standards Audit | **PASS** | Uncommitted changes preserved; standards reviewed |
| Provider-Linking Schema Audit | **BLOCKED** | `AuthenticationProvider` missing in `schema.prisma`; proposal ready |
| Google OAuth Env & Console Verification | **BLOCKED** | `GOOGLE_CLIENT_SECRET` / `GOOGLE_CALLBACK_URL` & Console URIs require owner |
| Backend / Frontend Implementation & Tests | **NOT TESTED** | Paused per Section 18 until schema & OAuth config approved |
