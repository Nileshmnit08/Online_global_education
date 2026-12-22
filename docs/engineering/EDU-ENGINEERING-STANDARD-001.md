# EDU-ENGINEERING-STANDARD-001 — Engineering Standard

**Status: APPROVED — OWNER APPROVED WITH AMENDMENTS**
**Approval date:** 2026-12-22. **Source:** the Official Owner Decision Register for EDU-ENGINEERING-STANDARDS-001 (decisions D-1 to D-11 as received). Incorporated by sprint EDU-ENGINEERING-STANDARDS-002.
**Final owner addendum (2026-12-22):** D-11 (expanded eight-item security scope), D-12 (waiver mechanism retained) and D-13 (commit, push, merge and deployment NOT authorized) are resolved and incorporated below. Five technical questions stay UNDECIDED / OPEN (Appendix B). Nothing in this document is a claim that a listed gap has been fixed or a listed tool exists (see Appendix A).

## 0. Classification of clauses
- **[R]** recovered from a named repository document (its source is given).
- **[O]** existing owner instruction, **confirmed by the owner on 2026-12-22 (D-5)**; written down here for the first time.
- **[P]** proposal approved by the owner on 2026-12-22 (D-6), either as drafted or **[P-A]** with the owner's amendment, whose final wording is the text below.
- **[D]** a decision stated directly in the owner's register.
A clause's classification records where it came from; every clause below is approved policy. Whether the repository complies is a separate question, answered in Appendix A.

## 1. Governing documents and precedence [D, D-4]
Order, highest first; use exactly this order:
1. Applicable laws, regulatory obligations and binding contractual requirements.
2. This Engineering Standard and EDU-ENGINEERING-QA-002 (owner-approved).
3. Individually **Accepted** ADRs, for their specific architectural decisions.
4. `docs/architecture/technical-standards.md`, where not superseded.
5. Proposed ADRs and other proposed architecture documents.
6. Sprint briefs and supporting technical documentation.
Rules: a Proposed ADR cannot override an approved standard. An Accepted ADR may define a specific architectural exception, but any conflict must be documented and explicitly resolved by the owner. Actual code behaviour is implementation evidence, not automatically approved policy. Conflicts are never resolved silently.
ADR status [D, D-3]: ADR-0001 to ADR-0012 remain **Proposed**; ADR-0013 (Prisma) remains **Accepted**. ADRs are not accepted collectively. Where this standard cites a Proposed ADR it does so as supporting material (rank 5), not as binding policy.

## 2. Architecture and coding conventions
- 2.1 [R technical-standards §2; ADR-0011 Proposed] TypeScript `strict: true` in NestJS and Next.js. Modules expose approved services only; no direct import of another module's entities or repositories. Technical-standards says this is enforced by lint rules; lint is not configured (Appendix A, G-1).
- 2.2 [R technical-standards, ADR-0001/0004 Proposed] Modular monolith; each table is owned by one module; cross-module data through service interfaces or events.
- 2.3 [R technical-standards §2] No hard-coded countries, grades, subjects, currencies or secrets; environment variables validated at startup with typed schemas.
- 2.4 [R ADR-0013 Accepted] Prisma is the ORM; business services call repositories, not Prisma directly.
- 2.5 [O] Reuse existing components, hooks, endpoints, models and state mechanisms. No duplicate endpoints, models or state systems; no new library without a stated reason.
- 2.6 [O] A change touches only files in its stated scope. Uncommitted work is preserved: never `git add .` or `git add -A`; never reset, clean or stash; stage named paths.
- 2.7 [P-A] Data-fetching components must document their API/data source and their authenticated-identity assumptions (for example, that the subject comes from the token). A source-code comment is not mandatory; the documentation may be in the sprint report or architecture notes.

## 3. Authentication, sessions and RBAC
- 3.1 [R ADR-0003 Proposed (token lifetimes, rotation); EDU-CODEBASE-001/10 (observed behaviour)] Authentication (identity) is separate from authorisation. Access token 15 minutes, held in memory in the web app; refresh token in an httpOnly cookie, rotated, with reuse revoking the session. The API validates the session row and account status on every authenticated request. Note: ADR-0003 describes Redis-backed sessions; the implementation uses PostgreSQL session rows (Appendix A, G-9).
- 3.2 [R rbac-abac-matrix] Authorisation is enforced on the server (`@Roles`, `@RequirePolicy`, permission checks), never by hiding UI. Effective access is the union of active roles narrowed by resource attributes (self, verified guardian with granted permission codes, assigned tutor, institution).
- 3.3 [R technical-standards §4] ASVS L2 controls: input validation at every boundary, parameterised queries, output encoding, strict CORS, Helmet, rate limiting.
- 3.4 [R EDU-CODEBASE-001/10] The global `ValidationPipe` keeps `whitelist: true` and `forbidNonWhitelisted: true`. It may not be relaxed to make a test pass.
- 3.5 [R threat model T-03] "Me" endpoints derive the subject from the authenticated user. Client-supplied user ids, `studentId` or institution headers are not trusted for authorisation. Existing violations are open (Appendix A, G-7).
- 3.6 [P-A] New self-service endpoints must explicitly enforce appropriate server-side roles and resource permissions.
- 3.7 [P-A] Preference and profile endpoints must reject unauthorised role or permission changes.
- 3.8 [R threat model T-05] No passwords, OTPs, tokens or personal data in logs.

## 4. API standards
- 4.1 [R technical-standards §1; ADR-0002 Proposed] REST under `/api/v1`, OpenAPI decorators, envelope `{ data, meta, error }`, structured errors (`code`, `message`, `details`, `requestId`), no stack traces or SQL errors outside development, `Idempotency-Key` on payment, enrolment and webhook endpoints. Observed gap: `requestId` is null (G-10).
- 4.2 [P-A] Lists are paginated and a maximum page size is enforced, unless a documented exception is justified.
- 4.3 [P-A] Avoid unbounded page requests and unnecessary aggregate calls. When a page is changed, document its request-count impact.

## 5. Database standards
- 5.1 [R technical-standards §3; ADR-0004 Proposed] Forward-only versioned migrations; no `synchronize` outside local unit tests; every table has `id`, `created_at`, `updated_at`; institutional tables carry nullable `institution_id`; financial, IAM, grade and configuration changes write to `audit_logs`. The UUIDv7 key requirement in technical-standards §3 conflicts with the repository (all UUID defaults are v4) and is **not adopted by this standard**; the owner has not decided it (G-8).
- 5.2 [O] A migration is first documented (schema, impact, rollback) and is not run without the owner's separate approval. Production data is not modified for testing; database-backed tests use a throwaway PostgreSQL.
- 5.3 [O] No accounts, sign-ins or test rows are created on the live Supabase database.
- 5.4 [O] Status note, not a rule: migrations 0037 and 0038 and `seed-rbac-roles.sql` are not applied to production, and applying them needs the owner's separate approval (as of 2026-12-22).
- 5.5 [P-A] Use expand-and-contract migration design and preserve backward compatibility where practical.
- 5.6 [P-A] Add indexes to foreign keys where justified by query patterns and database characteristics; document exceptions.

## 6. Input validation and data protection
- 6.1 [R technical-standards §4] PII is tagged in schemas; minors need verifiable parental consent before full activation; AI prompts strip PII.
- 6.2 [R threat model T-07] Uploads use private storage, MIME and size limits, and a malware scan before a resource is `READY`; the client is not trusted for scan status (existing violation: G-7).
- 6.3 [R technical-standards §4; P-A] Secrets live only in the secrets manager or environment and are never committed. Production-relevant secrets must not have insecure fallback values; startup must fail safely when a required secret is missing (existing violations: G-7).
- 6.4 [P-A] User-facing errors must not disclose internal server details.

## 7. Performance and query efficiency
- 7.1 [P-A] An under-500-ms local interaction response is an initial UX target, not a universal SLA. Measure and report actual performance.
- 7.2 [P-A] Avoid N+1 queries and use appropriate database aggregation.
- 7.3 [P-A] Nonessential audit or analytics processing may be removed from a response's critical path only when reliable persistence, retry and failure-handling mechanisms exist. Security-critical audit events must not be silently lost.
- 7.4 [O] Performance claims require measurements; "no improvement" and "not measured" are valid reported results.

## 8. Memory and resource cleanup
- 8.1 [R EDU-CODEBASE-001/17] Observed practice: matching removal for listeners, timers cleared on unmount, requests with an AbortSignal and a 25 s timeout.
- 8.2 [P-A] Require resource cleanup for listeners, observers, timers, subscriptions and in-flight requests (including uploads). Avoid unbounded caches. Test teardown closes its handles.

## 9. Frontend rendering and accessibility
- 9.1 [R technical-standards §4] WCAG 2.2 AA: contrast, keyboard operation, screen-reader semantics.
- 9.2 [O] Web UI follows the existing visual identity (navy/blue, white content cards); responsive checks at 1440, 1280, 768, 390 and 360 px; every visible control works or is not shown; loading, empty, error and retry states are honest; no sample or invented data.
- 9.3 [P-A] Respect reduced motion, provide accessible names and visible keyboard focus.

## 10. Change control and reporting
- 10.1 [O, D-12 approved] Every sprint begins by checking that this standard and EDU-ENGINEERING-QA-002 exist and, if not, stops for an explicit sprint-specific waiver recorded in the sprint report. The waiver mechanism is retained. Every waiver, and every exception to an approved standard, records: (a) the exact standard or QA requirement affected; (b) why it cannot or does not apply to the sprint; (c) the risk and impact; (d) compensating controls, where applicable; (e) explicit owner approval; (f) the sprint ID and scope; (g) an expiry or review condition. A waiver is sprint-specific and never carries forward automatically. Exceptions need explicit owner approval. A missing tool or test capability is reported honestly (for example as BLOCKED or NOT TESTED); it is not described as passed and not treated as an equivalent substitute without owner approval.
- 10.2 [O, D-13] No commit, push, merge, deployment, database migration, or production configuration or data change without the owner's separate, explicit approval for that action. Fetch and compare `origin/main` before pushing; never force-push. As of 2026-12-22 (D-13) the documentation finalisation of these standards is **not** authorised to be committed, pushed, merged or deployed; those documents remain uncommitted.
- 10.3 [O] Evidence goes in `docs/evidence/<SPRINT-ID>/` with a completion report. Results are PASS, FAIL, BLOCKED or NOT TESTED, each with its reason.

## 11. Programme decisions recorded from the owner's register [D]
These are decisions about future work. None is implemented by this document.
- D-7 Coverage: **80 % overall is a target, not an immediate universal blocking gate.** Critical authentication, authorisation, security and business logic require meaningful direct tests. The actual baseline is measured before any enforcement is proposed.
- D-8 ESLint: a separate sprint to introduce and configure it is approved. Not started.
- D-9 SAST and dependency audit: phased CI integration approved. SAST is added progressively; the dependency audit becomes blocking for defined high and critical vulnerabilities, with documented exceptions visible to the owner. Not started.
- D-10 Browser tests in CI: critical Playwright smoke tests first; expand progressively after a stability and execution-time review. Not started.
- D-11 [APPROVED — EXPANDED SCOPE] Security programme **EDU-SECURITY-FOUNDATION-001** must audit and remediate eight findings: (1) spoofable `x-institution-id` and tenant-context trust; (2) hard-coded JWT fallback secrets; (3) client-trusted `scanStatus`; (4) missing effective `@Roles()` and resource-level authorisation; (5) incomplete policy-guard context, including `linkedStudentIds` and `assignedStudentIds`; (6) ephemeral storage signing secret and the secure file-access implications; (7) parent-invitation enumeration and related information disclosure; (8) unbounded base64 upload DTOs and the associated resource-exhaustion risk. It audits the full affected surface (related controllers, services, guards, DTOs, storage flows, tenant boundaries, authorisation paths). Directly related further vulnerabilities found are recorded separately with severity, affected components, evidence and recommended remediation; implementation scope is not silently expanded to unrelated findings. Required evidence: root cause and affected surface per finding; API and database authorisation tests; cross-user and cross-institution isolation tests; input-validation, abuse and resource-exhaustion tests where applicable; regression evidence; an explicit status per finding (OPEN, FIXED AND VERIFIED, BLOCKED or NOT TESTED). A finding is not fixed because code changed: verification evidence is required. **This decision approves the scope only; it does not authorise starting the work. The programme needs separate explicit execution authorisation. Not started.**

## Appendix A — Known repository compliance gaps (none fixed by this document)
Status values: OPEN (known, not remediated), BLOCKED (cannot proceed until a prerequisite exists), NOT VERIFIED (reported by an earlier audit, not re-checked in this sprint).
| ID | Gap | Status | Source |
|---|---|---|---|
| G-1 | No ESLint configuration or lint script in the web app; none found for the API; module-boundary lint rule (2.1) therefore unenforced. Lint reported as BLOCKED. | BLOCKED until the ESLint sprint (D-8) | checked 2026-12-22 |
| G-2 | No coverage threshold configured; actual coverage baseline never measured (the 80 % target cannot be assessed). | OPEN | package.json, jest config |
| G-3 | No SAST step in CI. | OPEN | `.github/workflows/` |
| G-4 | Backend `npm audit` runs with `continue-on-error`; no blocking audit; frontend CI has none. | OPEN | `ci-backend.yml` |
| G-5 | Browser (Playwright) tests do not run in CI. | OPEN | `ci-frontend.yml` |
| G-6 | CI applies only migrations 0001-0002; `deploy.yml` has placeholder steps; `Dockerfile.api` uses pnpm while the repo uses npm. | OPEN / NOT VERIFIED (deploy.yml, Dockerfile not re-read) | EDU-CODEBASE-001/19; CI read |
| G-7 | Security defects, now the eight-item scope of EDU-SECURITY-FOUNDATION-001 (D-11): (1) spoofable `x-institution-id` and tenant-context trust; (2) hard-coded JWT fallback secrets; (3) client-trusted `scanStatus`; (4) missing effective `@Roles()` and resource authorisation on several self-service controllers; (5) incomplete `PolicyGuard` context (`linkedStudentIds`, `assignedStudentIds` never populated); (6) ephemeral `STORAGE_SIGNING_SECRET` fallback and file-access implications; (7) parent-invitation enumeration and raw token return; (8) unbounded base64 upload DTO. All eight from EDU-CODEBASE-001/10, 19; none re-verified or fixed in this documentation work. | OPEN for all eight; programme scope APPROVED, execution NOT yet authorised | EDU-CODEBASE-001/10, 19 |
| G-8 | technical-standards requires UUIDv7; all 277 migration UUID defaults are `gen_random_uuid()` (v4). Owner has not decided; see Appendix B item 1. | OPEN — UNDECIDED | migrations |
| G-9 | ADR-0003/0005/0012 (Proposed) describe Redis sessions, BullMQ and Redis rate limiting; no Redis or queue dependency exists in `services/api/package.json`; sessions are PostgreSQL rows; login lockout is in memory. Owner has not decided; see Appendix B item 2. ADR statuses are not changed by this. | OPEN — UNDECIDED | package.json, jwt.strategy.ts |
| G-10 | API envelope `meta.requestId` observed as null. Owner has not decided; see Appendix B item 3. | OPEN — UNDECIDED (observed in test runs, not audited across endpoints) | |
| G-11 | 85 foreign-key columns without an index; `0036_perf002_foreign_key_indexes.PROPOSED.sql` is not in the migrations folder or applied. | OPEN / NOT VERIFIED | EDU-CODEBASE-001/17, 19 |
| G-12 | Jest reports a worker that fails to exit gracefully (leaked handle). | OPEN / NOT VERIFIED | EDU-CODEBASE-001/16 |
| G-13 | `components/tutor/course/materials.tsx` keeps an upload abort ref with no unmount cleanup. | OPEN / NOT VERIFIED | EDU-CODEBASE-001/17 |
| G-14 | N+1 pattern in `ParentsService.listLinkedChildren`. | OPEN / NOT VERIFIED | EDU-CODEBASE-001/17 |
| G-15 | No component (`.tsx`) tests; mocked browser tests far outnumber real-API ones; several browser tests use the pre-i18n sidebar label ("Student navigation" vs "Student Main") and fail. | OPEN | EDU-CODEBASE-001/16; PAR-005 and STU-DASH runs |
| G-16 | Logout awaits a serial three-statement server call (including an audit-event insert) before clearing local state; relevant to 7.3. Not changed. | OPEN | EDU-PLATFORM-UX-001 audit |
| G-17 | Migrations 0037, 0038 and `seed-rbac-roles.sql` not applied to production (status note, 5.4). | BLOCKED on owner approval | project decision |

## Appendix B — Technical decisions that remain UNDECIDED / OPEN (owner addendum, 2026-12-22)
None of these is decided, none is resolved silently, and none authorises a change to any ADR status. They are tracked for separate owner review.
1. UUIDv7 requirement (technical-standards §3) versus the UUIDv4 `gen_random_uuid()` defaults in existing migrations. UNDECIDED / OPEN.
2. Proposed ADR Redis session and queue architecture (ADR-0003, ADR-0005, ADR-0012) versus the current implementation (PostgreSQL session rows, in-memory lockout, no queue). UNDECIDED / OPEN.
3. Missing `requestId` in API responses versus the envelope requirement in 4.1. UNDECIDED / OPEN.
4. Exact high/critical dependency-vulnerability thresholds for the blocking audit (D-9). UNDECIDED / OPEN.
5. Exact definition and scope of the "critical Playwright smoke tests" for CI (D-10). UNDECIDED / OPEN.