# EDU-TUTOR-E2E-004 — Standards review (approved waiver, this sprint only)

Management approved a waiver for EDU-TUTOR-E2E-004 only: in place of the missing `EDU-ENGINEERING-STANDARD-001.md` and `EDU-ENGINEERING-QA-002.md`, the sprint follows the two documents below. The waiver is **not permanent**. The two missing documents remain documentation debt (see `06-DOCUMENTATION-DEBT.md`).

## Documents read in full

| Document | Path | Version (last commit) | Size | SHA-256 (prefix) | Status |
|---|---|---|---|---|---|
| Technical standards | `docs/architecture/technical-standards.md` | `a994324` | 89 lines | `3FB574C0C9B29096` | In force |
| ADR 0002 — API communication standards | `docs/adr/0002-api-communication-standards.md` | `a994324` | 18 lines | `9FFB72E1B823B5FF` | **Proposed** (not accepted) |

### What they require (summary)

- **Technical standards:** API versioning (`/api/v1`) with OpenAPI; the `{data, meta, error}` envelope; RFC 7807 errors; an Idempotency-Key for payment, enrolment and webhooks; WebSocket authentication; strict TypeScript; module isolation; no hard-coded configuration; forward-only migrations; UUIDv7 keys with `created_at`/`updated_at`; `institution_id` multi-tenancy; `audit_logs` for grade and IAM changes; OWASP ASVS L2; Redis rate limiting; WCAG 2.2 AA; COPPA/FERPA/GDPR PII tagging; 80% unit coverage; Testcontainers integration tests; contract tests; CI gates; a typed API client; zod validation; conventional commits; observability.
- **ADR 0002:** REST `/api/v1` with OpenAPI 3.1; WebSockets with Redis fan-out; the response envelope; DTO validation; Idempotency-Key on commerce and enrolment; internal REST or gRPC.

## Gaps: what neither document covers

The sprint brief requires these checks, but neither document defines a rule for them. They were applied from the project's existing acceptance practice:

| Area | Gap in the documents | What this sprint did |
|---|---|---|
| Security / ABAC / IDOR | No object-level authorisation rule, no rule against id-in-path access | Every new read takes no foreign id (`/students/me/attendance`); tutor reads are checked against the tutor's own students and courses before any data is read; the API lifecycle includes cross-tutor and cross-student 403/404 checks |
| Data isolation | Multi-tenancy is named (`institution_id`); there is no rule on PII given to other roles | Management decision applied: tutors get a name and an academic id only; email, phone and guardian data are never read for a tutor response (see the privacy fix in `04-IMPLEMENTATION-REPORT.md`) |
| Performance | No latency budget, no query-count rule | Subject lookups are a fixed number of statements whatever the number of students (array binds, no per-student queries); timings are recorded in the lifecycle evidence |
| Reliability / error handling | RFC 7807 named; no rule on concurrent writes | The race behind a 500 on a student's first profile page was fixed and given a regression test; group-seat clash checks run under the advisory lock |
| Scalability | Nothing on bounded reads | New lists are paged and capped (attendance: at most 50 a page) |
| Memory leaks / resource cleanup | Nothing | New React code holds no timers, listeners or subscriptions; React Query owns the requests and cancels them on unmount; see `memory-resource-audit` in the implementation report |
| Event listeners, video/audio cleanup | Nothing | Not touched by this sprint (no player or media code changed) |
| Concurrency / idempotency | Idempotency-Key named for enrolment; nothing on seat or booking races | Group join: seats and timetable are both checked under one advisory lock; the profile-creation race is fixed |

## Known non-compliance carried over (not introduced by this sprint)

- Keys are `gen_random_uuid()` (v4), not UUIDv7.
- Attendance corrections write their own audit table, not `audit_logs`.
- There is no Idempotency-Key on enrolment, group join or booking (the routes are guarded by locks and unique constraints instead).
- There is no RLS policy on `attendance_records` (0038); `live_classes` has one (0033).
- The ADR is still **Proposed**.
