# ADR-0013: ORM Selection for Core Backend (Prisma)

- **Status:** Accepted
- **Date:** 2026-12-09
- **Sprint:** EDU-007

## Context
EDU-007 requires selecting either Prisma or TypeORM for the NestJS core backend (`services/api`) to manage PostgreSQL access and version-controlled migrations.

## Decision
Select **Prisma** (`@prisma/client` + `prisma` CLI) as the ORM and schema-client generator for `services/api`.

## Rationale
- End-to-end compile-time TypeScript type safety generated directly from `prisma/schema.prisma`.
- Clean declarative schema mapping cleanly to our 16 PostgreSQL domains.
- Predictable forward-only SQL migrations (`prisma migrate deploy`) compatible with CI/CD gates and our raw SQL migration files.
- Strong repository pattern compatibility (`IdentityRepository` encapsulates all Prisma calls so business services remain decoupled from ORM internals).
