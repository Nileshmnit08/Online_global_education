# Database Design Review Document

**Sprint:** EDU-003 — Database Schema Design & Entity Relationship Diagram  
**Schema Version:** `0001_initial_schema.sql`  
**Target Engine:** PostgreSQL 16+

---

## 1. Architecture Compliance Checklist

| Rule / Requirement | Verification | Location |
|---|---|---|
| Single `users` table + separate role/profile tables | Verified: `users` linked 1:1 to `students`, `parents`, `tutors`; M:N `user_roles` | [0001_initial_schema.sql](../../infra/database/migrations/0001_initial_schema.sql) |
| Zero hardcoded classes/countries/currencies | Verified: `countries`, `currencies`, `education_verticals`, `education_systems`, `education_levels` | [data-dictionary.md](./data-dictionary.md) |
| School & Professional vertical separation | Verified: `education_verticals` (`SCHOOL`, `PROFESSIONAL`) with configurable `taxonomy_config` | [EDU-003](../sprints/EDU-003-database-schema-design.md) |
| Parent-child M:N + Verifiable Parental Consent | Verified: `parent_student_relationships` & `parent_consents` | [0001_initial_schema.sql](../../infra/database/migrations/0001_initial_schema.sql) |
| Institutional tenancy without forcing B2C users into institutions | Verified: Nullable `institution_id` + PostgreSQL RLS policies on 7 tenant-scoped tables | [0001_initial_schema.sql](../../infra/database/migrations/0001_initial_schema.sql) |
| Immutable financial & audit history | Verified: `prevent_immutable_mutation()` triggers on `audit_logs`, `payment_transactions`, `financial_ledger_entries` | [0001_initial_schema.sql](../../infra/database/migrations/0001_initial_schema.sql) |
| No raw media blobs in PostgreSQL | Verified: `content_assets` stores S3 bucket/key/checksum metadata only | [data-dictionary.md](./data-dictionary.md) |
| Versioned academic & question-bank content | Verified: `curriculum_versions` & `question_versions` | [0001_initial_schema.sql](../../infra/database/migrations/0001_initial_schema.sql) |

---

## 2. Validation Status

- **Static & Structural Review:** All 16 domains (A–P), 117 tables, foreign keys, unique constraints, indexes, RLS policies, and immutability triggers have been authored in dependency order.
- **Development Database Execution (Pending Environment):** `psql` / Docker PostgreSQL is not installed in the current workspace environment. Before closing EDU-003 (Acceptance Criteria #8 & #9), run the migration and validation suite against a PostgreSQL 16+ dev instance:
  ```bash
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f infra/database/migrations/0001_initial_schema.sql
  psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f infra/database/tests/0001_schema_validation.sql
  ```

---

## 3. Sign-Off Tracker

- [ ] Architecture Review Approved
- [ ] Business Owner Review Approved
- [ ] PostgreSQL Dev Migration & Validation Suite Executed (`0001_schema_validation.sql`)

**Next Sprint:** EDU-004 — Security, Authentication & Authorisation Architecture.
