# EDU-ENGINEERING-STANDARDS-001 — Standards review report

Date: 2026-12-22. Starting point: `main` at `547b9f6` (+ the pre-existing uncommitted work, preserved). Scope: documents only. No application source, schema, environment variable, production data or git history was changed; nothing committed, pushed, deployed or migrated.

## 1. Deliverables
| File | State |
|---|---|
| `docs/engineering/EDU-ENGINEERING-STANDARD-001.md` | DRAFT, awaiting owner approval |
| `docs/engineering/EDU-ENGINEERING-QA-002.md` | DRAFT, awaiting owner approval |
Both are new, uncommitted files. Every clause is tagged **[R]** recovered from a named repository document, **[O]** an owner instruction from earlier sprint briefs (not previously written anywhere), or **[P]** newly proposed. I did not present any [O] or [P] clause as existing policy.

## 2. What I read
`docs/architecture/technical-standards.md` (EDU-002), ADR-0001 to 0013 and the ADR register, `docs/security/rbac-abac-matrix.md` and `threat-model.md`, `docs/EDU-CODEBASE-001/` (notably 10 security, 16 testing, 17 performance and memory, 19 known gaps), `docs/sprints/EDU-012-release-gate-signoff.md`, `docs/devops/deployment-and-dr-runbook.md`, `.github/workflows/ci-frontend.yml` and `ci-backend.yml`, prior completion reports under `docs/engineering/`, plus migrations, `jwt.strategy.ts`, `package.json` scripts. Not read in full: ADR-0001/0006-0010, the data dictionary, `ci-ai.yml`, `deploy.yml`, the other EDU-0xx sprint guides.

## 3. Coverage of the requested topics
Architecture and coding (Std §2), authentication and RBAC (§3), API (§4), database (§5), validation and data protection (§6), performance and queries (§7), memory and cleanup (§8), frontend and accessibility (§9), unit/integration/database/E2E testing (QA §1, §3-5), regression and release gates (QA §3, §8), evidence and reporting (Std §10, QA §10).

## 4. Conflicts between existing documents and the repository
These are inconsistencies I found; I did not resolve them by editing anything. Each needs an owner decision (§5).

| ID | Existing document says | Repository shows | Effect on the new standards |
|---|---|---|---|
| C-1 | ADR-0003: refresh tokens in Redis for immediate revocation. ADR-0005: BullMQ queue for notifications. ADR-0012: Redis for rate limiting. | No Redis or queue dependency in `services/api/package.json`; sessions are rows in PostgreSQL (`user_sessions`, read by `jwt.strategy.ts` on every request); login lockout is in-memory. | Std §3.1 describes the implemented behaviour (session row checked per request) and cites ADR-0003 only for token lifetimes and rotation. |
| C-2 | Technical standards §3: primary keys are UUIDv7. | All 277 `gen_random_uuid()` uses in migrations are UUIDv4; none v7. | Std §5.1 omits the UUIDv7 requirement pending a decision. |
| C-3 | Technical standards §5: 80 % coverage on business logic; "Lint + Typecheck + Unit + Integration + SAST" before merge. | No coverage threshold configured; no ESLint configuration in `apps/web` (and none found for the API); CI has no lint, no SAST, and `npm audit` is `continue-on-error`. | QA §3.5 states lint as BLOCKED and allows a stated substitute; coverage target not adopted until decided. |
| C-4 | Technical standards §2: cross-module imports forbidden and "enforced via lint rules". | No lint rules exist. | Std §2.1 keeps the rule, QA §9 records it is unenforced. |
| C-5 | ADR-0004 and runbook: migrations run as a CI/CD step before rollout. | Raw SQL in `infra/database/migrations/` (37+ files), no Prisma migrations; `ci-backend.yml` applies only 0001 and 0002; applying to live is manual and some migrations (0037, 0038, seed-rbac) are deliberately not applied. `deploy.yml` contains placeholders and `Dockerfile.api` uses pnpm while the repo uses npm. | Std §5.2/5.4 keeps the owner's approval rule; the pipeline statement is not adopted. |
| C-6 | ADR-0002 / technical standards: envelope includes `meta.requestId` (uuid). | The API returns `"requestId": null` in responses I observed during the PAR-005 and STU verification runs. | Std §4.1 keeps the requirement; the gap is listed. |
| C-7 | ADR statuses: ADR-0001 to 0012 are "Proposed"; only ADR-0013 is "Accepted". | The code depends on several of them. | The new standard cites them as [R] but notes they were never formally accepted; approval question D-3. |
| C-8 | Threat model T-03/T-04 and TS§3: server-side relationship and institution checks, RLS. | `x-institution-id` is read from a client header; `PolicyGuard` never fills `linkedStudentIds`/`assignedStudentIds`; several self-service controllers have no `@Roles()` (codebase audit 10 and 19). | Std §3.5 and §3.6 state the rule; the existing violations are recorded as known gaps, not as compliance. |
| C-9 | Threat model T-02/T-07/T-05 and security audit. | Hard-coded JWT fallback secrets; client-trusted `scanStatus`; ephemeral storage signing secret. | Std §6.2/6.3 forbid these for new code. Existing instances remain open defects and need their own sprint. |
| C-10 | QA gate wording in sprint briefs requires mocked and real tests to be distinguished. | 27+ mocked browser specs versus about 35 real-API ones; several specs still use the pre-i18n sidebar label ("Parent navigation" vs "Parent Main"). | QA §2 and §9 record this; stale locators are a separate cleanup. |

Documents I did not find any conflict in: the role matrix (matches the code's `@Roles` model in principle), ADR-0002 REST/envelope decision, ADR-0013 Prisma.

## 5. Approval decisions required from the owner
**A. Approve the two documents.** (D-1) Approve, edit or reject `EDU-ENGINEERING-STANDARD-001.md`; (D-2) same for `EDU-ENGINEERING-QA-002.md`. Until approved, sprints keep using the per-sprint waiver.
**B. Status of the sources.** (D-3) Should ADR-0001 to 0012 be formally accepted, accepted with amendments (C-1, C-2, C-5) or left Proposed? (D-4) Which wins when documents conflict: my proposed order (accepted ADR > Std > technical-standards) or another order?
**C. Items marked [O] (owner instructions I wrote down).** (D-5) Confirm each [O] clause reflects your intent: Std 2.5, 2.6, 5.2, 5.3, 5.4 (a status note, not a rule), 7.4, 9.2, 10.1-10.3; QA 2, 3.4, 4 (reporting), 5, 8, 10.
**D. Items marked [P] (new).** (D-6) Approve or strike each: Std 2.7, 3.6, 3.7, 4.2, 4.3, 5.5, 5.6, 6.3 second sentence, 6.4, 7.1-7.3, 8.2, 9.3; QA 3.5 substitute, 5 (lock check), 6, 7 contrast.
**E. Targets and tooling.** (D-7) Coverage: adopt 80 % as a gate, adopt a lower start value, or leave as a target. (D-8) Lint: approve a separate sprint to add an ESLint configuration (I did not add tooling). (D-9) SAST and a blocking dependency audit in CI: yes/no/later. (D-10) Add browser tests to CI: yes/no.
**F. Existing defects.** (D-11) The confirmed security gaps in C-8 and C-9 remain unfixed; decide whether and when they get a sprint. The standards do not wave them through.
**G. Process.** (D-12) Is the waiver mechanism ("sprint-specific, not carried over") still wanted after approval, or does an approved standard remove it? (D-13) Should these two documents and this report be committed once approved (I made no commit).

## 6. Limits of this review
Document review only: I did not run the applications or tests in this sprint. I did not re-verify the statements quoted from `EDU-CODEBASE-001` beyond the checks above (UUID use, Redis dependencies, CI contents, `requestId` observed null). Documents listed as not read in full may contain further requirements.

## 7. Stop point (original)
EDU-PLATFORM-UX-002 and any later implementation sprint stay stopped until both standards are reviewed and approved.

## 8. Owner decisions and their disposition (added by EDU-ENGINEERING-STANDARDS-002, source: Official Owner Decision Register dated 2026-12-22)
The first register reached me cut off in the middle of D-11 with D-12 and D-13 missing; the owner then sent the Final Owner Decision Addendum (2026-12-22), which resolves D-11, D-12 and D-13. The table below shows the final dispositions; the rows for D-11 to D-13 replace the earlier "undecided" entries.

| Decision | Owner decision | Disposition |
|---|---|---|
| D-1 | Engineering Standard: approve with amendments | APPLIED. Document rewritten with all amendments; status APPROVED — OWNER APPROVED WITH AMENDMENTS, approval date 2026-12-22 |
| D-2 | QA Standard: approve with amendments | APPLIED, same status |
| D-3 | ADR-0001 to 0012 stay Proposed; ADR-0013 stays Accepted; no collective acceptance | APPLIED (Std §1). No ADR file was touched |
| D-4 | Exact six-level precedence; Proposed ADR cannot override an approved standard; Accepted ADR may define a specific exception; code behaviour is evidence, not policy; no silent conflict resolution | APPLIED verbatim (Std §1). Conflicts C-1, C-2, C-5, C-6 remain documented and unresolved (Appendix A G-8, G-9, G-6, G-10) |
| D-5 | Confirm all [O] clauses (list given) | APPLIED. Every [O] clause is retained and labelled as owner-confirmed; the listed items map to Std 2.5, 2.6, 5.2-5.4, 7.4, 10.2, 10.3 and QA 2, 3.4, 8, 10 |
| D-6 | Approve all [P] clauses with listed amendments; others as drafted | APPLIED. Amended (marked [P-A]): Std 2.7, 3.6, 3.7, 4.2, 4.3, 5.5, 5.6, 6.3, 6.4, 7.1, 7.2, 7.3, 8.2, 9.3; QA 3.5, 5, 6, 7. Approved as drafted: Std 7.4 (also [O]) and the remaining [P] text, QA 6 examples. Note: Std 2.7 no longer requires a source comment; 7.1 is a target, not an SLA; 7.3 forbids silently losing security-critical audit events |
| D-7 | 80 % coverage as a target, not a blocking gate; critical logic needs direct tests; measure baseline first | APPLIED (Std §11, QA 3.6). Baseline not measured: G-2 OPEN |
| D-8 | Approve a separate ESLint sprint | RECORDED. Not implemented; lint stays BLOCKED (G-1) |
| D-9 | Phased SAST; dependency audit blocking for defined high/critical; documented exceptions visible to owner | RECORDED. Not implemented (G-3, G-4). The thresholds "defined high/critical" still need a definition in that sprint |
| D-10 | Playwright smoke tests in CI first, expand later | RECORDED. Not implemented (G-5). Which tests count as "critical smoke" is not defined |
| D-11 | Security programme EDU-SECURITY-FOUNDATION-001: APPROVED — EXPANDED SCOPE, eight findings: (1) spoofable x-institution-id and tenant-context trust; (2) hard-coded JWT fallback secrets; (3) client-trusted scanStatus; (4) missing effective @Roles() and resource-level authorisation; (5) incomplete policy-guard context incl. linkedStudentIds/assignedStudentIds; (6) ephemeral storage signing secret and file-access implications; (7) parent-invitation enumeration and related disclosure; (8) unbounded base64 upload DTOs and resource exhaustion. Audit the full affected surface; record further related findings separately; no silent scope expansion; evidence and a per-finding status (OPEN / FIXED AND VERIFIED / BLOCKED / NOT TESTED) required; code change alone is not "fixed". Scope approved, **execution not authorised** | RECORDED in Std §11 and Appendix A G-7. Not started; no remediation; all eight findings remain OPEN |
| D-12 | APPROVED: retain the sprint-specific waiver mechanism in Std §10.1; each waiver records the requirement affected, why it does not apply, risk and impact, compensating controls, explicit owner approval, sprint ID and scope, expiry/review condition; never carried forward; exceptions need explicit owner approval; a missing tool is reported honestly, not as passed or an unapproved substitute | APPLIED in Std §10.1 and QA §3.5 |
| D-13 | NOT AUTHORIZED: no commit, push, merge, deployment, migration, or production configuration/data change from this standards work | APPLIED in Std §10.2. All documents remain uncommitted; nothing was committed |

Technical decisions still UNDECIDED / OPEN (owner addendum 2026-12-22; Std Appendix B; they do not authorise any ADR status change): (1) UUIDv7 vs v4 defaults; (2) Proposed ADR Redis session/queue architecture vs the current implementation; (3) missing `requestId`; (4) exact high/critical dependency thresholds; (5) definition and scope of the critical Playwright smoke tests.

Document-only note: the register's instruction to follow its text where the draft differed was applied; the only wording of my own is the status notes in the documents, which add no rule.