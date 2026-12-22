# EDU-TUTOR-E2E-004 — Documentation debt

The waiver for this sprint covers **EDU-TUTOR-E2E-004 only**. It is not permanent. Every later sprint that names these gate documents is blocked again until they exist, or until management approves a new waiver for that sprint.

## Missing gate documents

| Document named by the sprint brief | Searched | Result |
|---|---|---|
| `EDU-ENGINEERING-STANDARD-001.md` | Whole repository, including untracked `docs/` | Not found |
| `EDU-ENGINEERING-QA-002.md` | Whole repository, including untracked `docs/` | Not found |

Substitutes used for this sprint (see `01-STANDARDS-REVIEW.md`):
- `docs/architecture/technical-standards.md` at `a994324`
- `docs/adr/0002-api-communication-standards.md` at `a994324`. Its status is **Proposed**, not accepted.

## What the missing documents need to define

The substitutes leave these rules undefined. This sprint applied them from existing project practice, but they are not written down anywhere:

1. **Object-level authorisation (ABAC/IDOR).** Who may read a student's records, by role and relationship. The rule against taking a foreign id where a "me" route will do.
2. **PII given to other roles.** Exactly which student fields a tutor, a parent and an admin may receive. The management decision for this sprint was: tutors get the name and academic ID only; never the email, phone or parent contacts.
3. **Performance budgets.** p95 latency targets per route class, and a maximum number of statements per request.
4. **Resource cleanup.** Rules for timers, listeners, subscriptions, media tracks and WebRTC connections in the web app.
5. **Concurrency.** When a write must take a lock, carry an Idempotency-Key, or rely on a unique constraint. How a lost race must be answered (never a 500).
6. **Baseline test process.** How to build a clean baseline, compare it with the branch, and classify failures, written as a repeatable procedure.
7. **Test side effects.** Playwright runs rewrite tracked screenshots under `docs/evidence/**` and `docs/frontend/screenshots/**`, so every full run dirties the working tree. The standard should say where test output goes.
8. **Migration release gate.** Rollback script required and tested, backup restore verified, staging run, then explicit production approval.

## Other documentation gaps found during this sprint

| Gap | Where |
|---|---|
| ADR 0002 has stayed **Proposed** while the code follows it | `docs/adr/0002-api-communication-standards.md` |
| The 0037 rollback does not restore the 0033 event-type constraint | `docs/evidence/EDU-TUTOR-E2E-002/` (see `03-MIGRATION-REVIEW.md`) |
| A student's academic ID is created on their first profile or dashboard visit, not at registration. Nothing documents this, and tutors see "Student" until then. | `students.repository.ts` `getOrCreateStudentProfile` |
| Learn Mode lets tutors and teachers use student routes. Older DB specs still assumed a 403, which is stale. No document records the rule. | Learn Mode commit `33242e3` |

## Owner actions

- Write and approve `EDU-ENGINEERING-STANDARD-001.md` and `EDU-ENGINEERING-QA-002.md`, or name the documents that replace them.
- Accept or reject ADR 0002.
- Until then, every sprint that names the missing documents needs its own waiver.
