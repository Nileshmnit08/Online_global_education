# EDU-COURSE-004 — API Verification

> **No live AI was used.** Every generated draft below came from the deterministic simulated provider, or from the real Anthropic adapter pointed at a stub `fetch`. This verifies authorisation, validation, persistence and failure handling around a provider, not the output of any real model.

## Environment

- Throwaway PostgreSQL 17 (`embedded-postgres`) on `127.0.0.1:54329`, database `course004`; all 35 migrations applied (261 tables). Not production. `TEST_DATABASE_URL` must be localhost or the spec throws.
- Real Nest app (`AppModule`), real HTTP via supertest, real Prisma. Only `COURSE_AI_PROVIDER` is replaced (a switchable test provider) plus the throttler store.
- Specs: `services/api/src/modules/course-ai/tests/course-ai.spec.ts` (unit, 36 tests) and `course-ai.db.spec.ts` (HTTP + DB, 25 tests; 42 requests logged to `docs/evidence/EDU-COURSE-004/http-results.json`, 0 FAIL).

## Endpoints

| Method | Path | Roles | Notes |
|---|---|---|---|
| GET | `/api/v1/tutors/me/course-ai/status` | TUTOR, TEACHER | `{available, provider, simulated}` only |
| POST | `/api/v1/tutors/me/course-ai/generate/:kind` | TUTOR, TEACHER | `kind` ∈ description, outcomes, curriculum, module, lesson, assessment; returns a draft; writes only an audit row; 12/min |

## Results

| # | Check | Result |
|---|---|---|
| 1 | Tutor status → 200 with exactly 3 keys; anonymous 401; student 403; unconfigured → `available:false` | PASS |
| 2 | Each of the 6 kinds returns 200 with a validated draft labelled `simulated:true` for a tutor's own course | PASS |
| 3 | Generating leaves the course unchanged (description, course/version status, module/lesson/block/review counts, `updatedAt`) | PASS |
| 4 | Works before any course exists (subject check only) | PASS |
| 5 | Outgoing prompt contains the course details and none of: tutor id, tutor email, tutor token, a student's email | PASS |
| 6 | HTML/script in provider output is removed from the response | PASS |
| 7 | Provider failures: unconfigured 503 `AI_NOT_CONFIGURED`, timeout 504, rate limit 429, down 503, garbage 502 — each leaves the course identical | PASS |
| 8 | Real Anthropic adapter with a failing stub: 503 and the key is absent from the response body | PASS |
| 9 | After a failure the next request succeeds | PASS |
| 10 | Persistence: a generated curriculum, edited, saved through `POST /tutors/me/courses` → modules, lessons, one content block per lesson; course and version `DRAFT`; no review row | PASS |
| 11 | The saved course is then submitted by the tutor through the existing endpoint → `IN_REVIEW` (only a human admin can decide) | PASS |
| 12 | Audit: `AI_CONTENT_GENERATED` rows with `entity_type=COURSE` (course given) or `TUTOR` (not); `AI_CONTENT_FAILED` on failure; details hold no prompt/content text | PASS |

### Unit tests (no network, no DB)

- Provider selection: default `none`; `anthropic`/`simulated` by name; `simulated` refused in production.
- Anthropic adapter (stub fetch): key sent as header only, never in body; 429/500/401 mapped; hung request → `TIMEOUT` (abort); network error → `UNAVAILABLE`; empty or non-JSON body → `BAD_RESPONSE`; no call is made without a key.
- Prompt construction: all inputs present, task marker, JSON shape, data-not-instructions rule; markup stripped; `</tutor_input>` injection neutralised; every kind builds.
- Response validation: every fixture accepted (also inside a code fence or prose); rejects non-JSON, truncated JSON, wrong shape, too few items, array root, out-of-range duration, bad answer index, empty assessment, over-long lesson; markup stripped.
- Service: each provider failure maps to the right HTTP status and writes an `AI_CONTENT_FAILED` audit row; malformed output → 502; success is labelled; audit contains no content.

## Not covered by these tests

Live model behaviour (BLOCKED), real provider latency and rate-limit headers, output quality, non-English output.
