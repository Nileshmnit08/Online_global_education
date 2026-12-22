# EDU-ENGINEERING-QA-002 — QA, Testing and Release Gates

**Status: APPROVED — OWNER APPROVED WITH AMENDMENTS**
**Approval date:** 2026-12-22. **Source:** the Official Owner Decision Register for EDU-ENGINEERING-STANDARDS-001 plus the Final Owner Decision Addendum of 2026-12-22 (D-11 expanded security scope approved but not started; D-12 waiver mechanism retained; D-13 commit/push/merge/deployment not authorised). Incorporated by sprint EDU-ENGINEERING-STANDARDS-002. These documents remain uncommitted. Open technical decisions are listed in Appendix B of EDU-ENGINEERING-STANDARD-001.
Classification tags are as in EDU-ENGINEERING-STANDARD-001 §0: **[R]** recovered, **[O]** owner instruction confirmed on 2026-12-22 (D-5), **[P]** proposal approved (D-6), **[P-A]** approved with the owner's amendment (final wording below), **[D]** owner decision. Precedence of documents is Standard §1 (D-4). No tool, threshold or test listed as a goal here exists unless Appendix A of the Standard says so.

## 1. Test layers and where they live (as of 2026-12-22) [R EDU-CODEBASE-001/16]
| Layer | Location | Runner |
|---|---|---|
| Web unit and helper tests | `apps/web/tests/*.test.ts` | Vitest |
| Web browser tests, mocked API | `apps/web/e2e/*.spec.ts` using `page.route()` | Playwright (Edge channel) |
| Web browser tests, real API | `apps/web/e2e/*-seeded.spec.ts`, `*-real.spec.ts` | Playwright; needs a running API and seeded database |
| API unit | `services/api/src/**/*.spec.ts` | Jest |
| API database tests | `*.db.spec.ts` | Jest; skipped without a test database |
| API integration | `*.integration.spec.ts` | Jest + Supertest |
| API end-to-end | `services/api/src/tests/*e2e*.spec.ts` | Jest |
| SQL schema validation | `infra/database/tests/*.sql` | psql |
Component tests: none exist today.

## 2. What each kind of test may claim [O]
- A mocked-API browser test proves UI behaviour only. It is never reported as proof that the real API, authorisation or data are correct.
- Production or live-database verification is never claimed from mocked or local tests.
- Real-API and database tests run only against a throwaway local PostgreSQL (all migrations applied) or an approved test environment; never the live Supabase database and never with production data. No accounts or test data are created on live Supabase.

## 3. Minimum gate for any code change
1. [R CI] Typecheck passes (`tsc --noEmit` in the affected app).
2. [R CI] Unit tests pass (Vitest / Jest).
3. [R CI] The production build passes (`npm run build`).
4. [O] Browser tests relevant to the changed area pass. A test is never edited, skipped or weakened to obtain a green result. A failure caused outside the change is investigated, its cause recorded and the test left unmodified unless the sprint's scope includes fixing it.
5. [P-A, D-12] **Lint:** report lint as **BLOCKED** until a lint configuration exists (G-1). Typecheck and unused-symbol checks are supplementary checks and are **not equivalent to lint**; a sprint may run them and must say so, but may not report them as lint results and may not treat them as an equivalent substitute without explicit owner approval recorded as a waiver (Standard §10.1). A missing tool or test capability is reported as BLOCKED or NOT TESTED, never as passed.
6. [D, D-7] **Coverage:** 80 % overall is a **target**, not an immediate universal blocking gate. Critical authentication, authorisation, security and business logic require meaningful direct tests. The actual coverage baseline is measured before enforcement is proposed; until then coverage is reported as measured or NOT VERIFIED (G-2).

## 4. Security tests [R technical-standards §4, threat model T-03; O]
For any endpoint or screen that returns user data, the sprint states and tests:
- no token → 401; garbage or expired token → 401; revoked session → 401 on the next request;
- user A cannot read or write user B's data by changing an id or query parameter (IDOR): 403 or 404 and no data in the body;
- a different role is refused or sees nothing;
- guardian access respects each permission code and the link status (active, suspended, revoked);
- validation: unknown fields are rejected and out-of-set values refused server-side;
- no secrets or personal data in logs or error bodies.
Report each check with its observed HTTP status; unexercised checks are NOT TESTED.

## 5. Database tests
- [R CI; O] Integration tests use an ephemeral PostgreSQL (CI uses a `postgres:16-alpine` service; local practice is a throwaway embedded PostgreSQL).
- [O] A new migration is applied from an empty database together with all earlier migrations before it is proposed, and its impact and rollback are documented. It is not applied to any shared or live database without the owner's separate approval.
- [P-A] **Lock and rewrite checks:** migrations that may be expensive (table rewrite, long lock, large backfill, index build on a large table) are checked for lock and rewrite behaviour on the PostgreSQL version in use, and the result is reported.

## 6. Performance and memory evidence
- [O] Report measured values with the method (tool, network conditions, number of runs). If a change did not improve a metric, say so.
- [P-A] **Proportionality:** evidence requirements for performance and memory apply proportionately to the affected functionality. Report limitations honestly.
- [P] Examples of evidence, used where relevant: first-load API request count and duplicates for a changed page; repeating a long-lived interaction many times and comparing heap, DOM nodes, listeners and idle requests after forced garbage collection (one run is evidence, not proof); database statements per request on server hot paths.

## 7. Accessibility and responsive checks
- [R technical-standards §4] WCAG 2.2 AA.
- [P-A, D-6] Approved: accessibility and responsive checks including keyboard-only operation, visible focus, accessible names and reduced motion; **contrast testing for every theme once more than one theme exists**.
- [O] Layouts checked without overlap or sideways scrolling at 1440, 1280, 768, 390 and 360 px.

## 8. Release gates
- [R `docs/sprints/EDU-012-release-gate-signoff.md`] Gate A functional; Gate B security (no unresolved P0/P1, cross-user isolation verified); Gate C technical (build, tests, migrations applied to the target database, staging and rollback evidence); Gate D product acceptance by the owner.
- [O] Commit, push, merge, deploy and migrate are separate actions, each needing the owner's explicit approval. Before pushing, fetch and compare `origin/main` and stage only the sprint's allowlist; if the remote has moved, stop and report. A deployment status is reported only if verified, otherwise "not verified".

## 9. CI and tooling roadmap approved by the owner (none implemented) [D]
- D-8 ESLint: separate sprint approved; until then lint is BLOCKED (G-1).
- D-9 SAST and dependency audit: phased. SAST progressively; the dependency audit becomes blocking for defined high and critical vulnerabilities, with documented exceptions visible to the owner. The exact thresholds are UNDECIDED / OPEN (Standard Appendix B item 4). (G-3, G-4).
- D-10 Browser tests in CI: critical Playwright smoke tests first; expand after a stability and execution-time review. The definition and scope of the smoke tests are UNDECIDED / OPEN (Standard Appendix B item 5). (G-5).
- D-7 Coverage: baseline first, then a proposal (G-2).
Until each item is delivered, CI does not enforce it and reports must not imply that it does.

## 10. Evidence and reporting [O]
Each sprint writes `docs/evidence/<SPRINT-ID>/COMPLETION-REPORT.md` (or the numbered reports its brief lists) with: starting commit; files changed and files deliberately excluded; the standards and any waiver in force; commands run with actual results; each requirement as PASS, FAIL, BLOCKED or NOT TESTED with the reason; open items. A failure not caused by the change is reported, not hidden and not "fixed" by editing unrelated tests.

## Appendix — current gaps
The register of known compliance gaps, with OPEN, BLOCKED and NOT VERIFIED status, is Appendix A of EDU-ENGINEERING-STANDARD-001 (G-1 to G-17). It is not repeated here to avoid two copies diverging.