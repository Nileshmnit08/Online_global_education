# EDU-PERF-002 — Final report

**Status: two of three performance targets met, one not; CLS met; index migration proposed and validated but NOT applied. Nothing committed, pushed, deployed or migrated.** All work is uncommitted in the working tree, awaiting review.

Conditions (same before and after): throwaway local PostgreSQL, synthetic data, API through a delay proxy (**≈ 80 ms round trip — an assumption**) with `connection_limit=1`, production builds, real Edge for CLS. Nothing was measured on production. Evidence: `docs/evidence/EDU-PERF-002/`; per-topic detail in the other nine `EDU-PERF-002-*.md` documents.

## 1. Before / after

| Measure | Before | After | Target | |
|---|---|---|---|---|
| Admin tutor oversight, warm p50 / p95 | 1 822 / 1 925 ms (cold 2 963) | **604 / 706 ms** (spaced: 606 / 790; cold 1 098–1 181) | < 1 s | **PASS warm**; cold 1.1–1.2 s not met |
| Student notifications, warm p50 / p95 | 2 934 / 3 053 ms (cold 5 242) | **321 / 439 ms** spaced (back-to-back p50 298, but one sample 2 436 ms behind a background refresh) | < 800 ms | **PASS warm** with caveats below |
| Student notifications, heavy user (3 000) | 2 968 / 3 073 ms, 60 KB | **319 / 408 ms**, 20 KB | < 800 ms | PASS |
| Student dashboard API p95 | 2 121 ms (p50 2 017; 20 queries) | **691–722 ms** (p50 603–605; 7 queries) | < 500 ms | **FAIL — 3× faster, target not met** |
| Tutor profile edit CLS desktop / mobile | 0.2152 / 0.2297 | **0 / 0** (10 runs each) | < 0.1 | **PASS** |
| Student dashboard CLS desktop / mobile | 0.0583 median, **0.1791 max** / 0.0421 | **0.0037 median, 0.0154 max** / 0.0001 | < 0.1 | **PASS** |
| Button feedback | — | ≤ 30 ms (13 buttons, local) | < 100 ms | PASS (limited sample) |

Local, no delay: oversight 54 → 31 ms, notifications 62 → 27 ms, dashboard 34 → 37 ms (all fine; the problem is round trips).

Not improved / not in scope and still slow in the simulation: `/admin/oversight/summary` (16 queries, ≈ 1.6 s), `/learning/courses` (12, ≈ 1.2 s), `/students/me/classes/summary` (11, ≈ 1.1 s), `/students/me/assignments` (19, ≈ 1.9 s); tutor `/assignments` is 34 queries. These are the next candidates.

## 2. Foreign-key audit totals

539 foreign keys (all single-column, 178 tables). 177 already have a leading index; **362 uncovered** (the brief's 360 + 2 with only a partial index). Classified: INDEX_REQUIRED 11 · ALREADY_COVERED 177 · LOW_PRIORITY 20 · NEEDS_INVESTIGATION 10 · NOT_RECOMMENDED 321. Method and per-key records in `EDU-PERF-002-FOREIGN-KEY-INDEX-AUDIT.md`, `fk-audit-full.md/.csv`.

## 3. Indexes recommended: **11**
## 4. Already covered: **177**
## 5. Not recommended: **321** (plus 20 low-priority and 10 needing investigation, none proposed)

## 6. Exact proposed migration SQL (`0036_perf002_foreign_key_indexes.PROPOSED.sql`; rollback alongside)

```sql
SET statement_timeout = 0;
SET lock_timeout = '5s';
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_group_subjects_course            ON group_subjects (course_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_group_subjects_group             ON group_subjects (group_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_group_subjects_instructor        ON group_subjects (instructor_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_group_instructors_group          ON group_instructors (group_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_student_course_enrolments_course ON student_course_enrolments (course_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_tutor_subject_expertise_course   ON tutor_subject_expertise (course_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_live_classes_course              ON live_classes (course_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_student_course_progress_course   ON student_course_progress (course_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_student_module_progress_module   ON student_module_progress (module_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_examination_attempts_student     ON examination_attempts (student_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS idx_certificates_course              ON certificates (course_id);
```

Rollback: `DROP INDEX CONCURRENTLY IF EXISTS <same 11 names>;`. Needs autocommit (no transaction), a direct/session connection (not the 6543 transaction pooler), and PostgreSQL ≥ 9.2 (for `DROP INDEX CONCURRENTLY`) (the throwaway DB is 17.12; production version unverified). Validated on a fresh migrated DB and a 150 000-row scale DB: applies, is idempotent, 0 invalid indexes, 0 name collisions, 0 redundant indexes, rolls back cleanly. See `EDU-PERF-002-INDEX-MIGRATION-PROPOSAL.md`. None of these indexes was needed for the three reported slow endpoints; they are preventive.

## 7. Query-plan comparisons

* Index proposal (150 000 rows, seq scan → bitmap index scan): 9.1–11.9 ms → 0.15–0.37 ms, 25×–80× (`migration-validation-scale.json`); certificates 1.45 → 0.05 ms.
* Notifications: page of 30 = index scan on `idx_notif_recipient_created`, 16 buffers, 0.12 ms (page of 100: 27 buffers, 0.20 ms); summary = one 1.3 ms scan instead of two counts (`query-plans-new-queries.json`).
* Oversight: one grouped query for all tutors on the page replaces ≈ 5 statements per tutor; dashboard basics = 3 index scans in one statement, 6 buffers.
* Statement-by-statement before/after: `sql-baseline-sim.json` vs `sql-final-sim.json`.

## 8. Slow-route results

Oversight tutors **PASS warm** (cold not met); notifications **PASS warm** (head-of-line tail and first-after-restart ≈ 4.5 s documented); dashboard API **not met** (≈ 700 ms vs 500 ms target; remaining levers in `EDU-PERF-002-STUDENT-DASHBOARD.md`).

## 9. CLS results

All four page/viewport combinations below 0.1; tutor edit 0.22 → 0; dashboard max 0.179 → 0.015 (`EDU-PERF-002-CLS-RESULTS.md`, `cls-*.json`).

## 10. Dynamic-route findings

All 126 routes are `ƒ` dynamic because the root layout reads `cookies()`/`headers()` for the locale. Server render cost is 12–28 ms median, so this is not a bottleneck; **no route was converted** because that needs a URL-based locale design for public pages and must never apply to private pages. Authenticated and admin routes were classified as must-stay-dynamic, never shared-cached (`EDU-PERF-002-ROUTE-RENDERING-AUDIT.md`).

## 11. Regression and security test results

API `tsc` clean; API Jest **105 suites / 598 tests pass** (fresh DB, `--runInBand`); web `tsc` clean; Vitest 414 pass (2 skipped); production build passes; mocked Playwright 599 pass / 17 fail / 34 skipped, **the same 17 fail on the committed web code** (pre-existing label/mock drift). Authorisation: notifications private per student, admin endpoints guarded, dashboard scoped by JWT identity, no shared caching added. Seeded/`*-real` Playwright and Lighthouse **NOT RUN** (`EDU-PERF-002-REGRESSION-RESULTS.md`).

## 12. Remaining blockers and caveats

1. **Dashboard API p95 < 500 ms not met** (≈ 700 ms at the assumed 80 ms RTT). Needs ≤ 5 statements (merge enrolment/group reads or a combined dashboard summary endpoint — contract change) and/or API–database co-location / `connection_limit` > 1.
2. **Cold oversight call 1.1–1.2 s** (> 1 s) after idle; not diagnosed.
3. **Notification tails:** a request that arrives while the background refresh runs queues behind it on `connection_limit=1` (one 2.4 s sample out of ten back-to-back; 0.44 s p95 when spaced); the **first inbox open after an API restart waits ≈ 4.5 s** for the first records look.
4. **Measurement validity:** 80 ms RTT is assumed; data is synthetic; the FK audit's skew is synthetic; no production row counts, index-usage statistics or PostgreSQL version. The migration must be re-checked against production before approval.
5. The 10 NEEDS_INVESTIGATION keys could not be sized on synthetic data.
6. Other slow endpoints listed under section 1 are untouched.
7. 17 pre-existing mocked Playwright failures (selector/mock drift) still need their own fix.
8. `schema.prisma` has no matching `@@index` entries (deliberately, until the migration is approved).
9. Route conversion to static/ISR needs a locale-in-URL decision.
10. Behaviour change: a due notice may appear on the next inbox open rather than the current one (≤ one 15 s window; first look per instance still waits).

## 13. Production migration applied?

**NO.** No migration, index, DDL or data change was applied to production, Supabase or any shared database. The proposed SQL exists only under `docs/evidence/EDU-PERF-002/` and was executed only on local throwaway databases. No commit, push or deployment was made.

## Changed files (uncommitted)

API: `notifications/*` (repository, service, sync service, controller, DTO, interfaces, in-memory test double), `learning-content/tutor-course-access.ts`, `academic-oversight/academic-oversight.service.ts`, `students/*` (repository, service, controller, interfaces), `academic/calendar/*` (interfaces, repository). Web: `StudentWelcome.tsx`, `StudentOverviewCards.tsx`, `tutor/dashboard.tsx`, `tutor/account/edit.tsx`, `ui.tsx`. Tests: 2 new specs + 5 extended. Docs: 10 `EDU-PERF-002-*.md`, `docs/evidence/EDU-PERF-002/`, regenerated `docs/api/edu024-phase4-openapi.json` (limit default 30). `SMTP-CONFIG-TEMPLATE.txt` (untracked) is not part of this work and was not touched.

Awaiting your review and explicit approval before any commit, push, deploy or migration.
