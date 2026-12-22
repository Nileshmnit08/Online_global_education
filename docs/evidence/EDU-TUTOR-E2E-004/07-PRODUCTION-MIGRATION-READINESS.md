# EDU-TUTOR-E2E-004 — Production migration readiness

**Verdict: NOT READY. Production approval is withheld.**

No production database was read or changed during this sprint. Migrations 0037 and 0038 and `seed-rbac-roles.sql` were applied only to local throwaway PostgreSQL databases on 127.0.0.1.

## Required gates

| # | Gate | Status |
|---|---|---|
| 1 | Migrations reviewed | **DONE (findings open)**. See `03-MIGRATION-REVIEW.md`. |
| 2 | Rollback for 0037 restores the original state | **FAIL** (run locally). It removes the columns, but the event-type CHECK still allows UPDATED, STUDENT_JOINED_GROUP and STUDENT_LEFT_GROUP afterwards. |
| 3 | Rollback for 0038 | **PASS locally**: the table is removed and 0038 re-applies cleanly afterwards. **NOT TESTED** on a copy of production data. |
| 4 | Production backup verified by a restore | **NOT DONE**. Needs owner access; out of scope for an agent. |
| 5 | Applied and checked on staging | **NOT DONE**. There is no staging environment on record. |
| 6 | Explicit production approval | **NOT GIVEN** |
| 7 | Apply on a fresh local database from 0001 | **PASS**. Fresh databases built from 0001–0038; the lifecycle E2E ran 223/223 on `e2e004_b`. |
| 8 | Apply twice (re-runnable) | **PASS** locally. Fresh DB `e2e004_rerun` (38/38 applied). 0037 and 0038 applied a second time, then rolled back 0038 → 0037, then re-applied, with no errors. Log: scratchpad `e2e004/rerun-migrations.log`. |

## Open findings to fix before approval

1. **0037 rollback:** amend it to restore the 0033 event-type constraint.
2. **0037 dependency:** existing code already writes `UPDATED` events when a class is edited. A database without 0037 rejects them, so class edits fail there. Check whether production already sees this error. That needs an owner-approved, read-only log check.
3. **0037 cost:** the new CHECKs scan `live_classes`. Consider `NOT VALID` followed by a separate `VALIDATE CONSTRAINT`.
4. **0038 integrity:** `student_id`, `recorded_by` and `modified_by` have no foreign key to `users`.
5. **0038 tenancy:** no RLS policy on `attendance_records`, while `live_classes` has `tenant_isolation`.
6. **Order:** 0037 before 0038. `seed-rbac-roles.sql` is separate and needs its own review.
7. **Earlier release item:** memory records migration 0031 as not yet applied on live, from an earlier release. Confirm the live migration state before planning this one.

## Application release dependency

E2E-002/003 code (local commit `b117ecb`, not pushed) needs 0037 and 0038. **Pushing `main` deploys**, so the commit must not be pushed until gates 2–6 are met. Otherwise the deployed API would query tables and columns production does not have.

## Recommended sequence (each step needs owner approval)

1. Fix findings 1, 4 and 5. Review again.
2. Take a production backup and restore it to a scratch instance to prove it works.
3. Apply 0037 and 0038 to staging (or to the restored copy). Run the lifecycle E2E against it. Run both rollbacks and re-apply.
4. Get explicit written production approval naming the migrations.
5. Apply in a quiet window. Then deploy the application.
