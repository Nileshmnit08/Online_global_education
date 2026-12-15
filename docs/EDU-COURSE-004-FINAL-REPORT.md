# EDU-COURSE-004 — Final Report: AI-Assisted Course Content Generation

**Date:** 2026-12-15

## 1. EDU-COURSE-003 entry gate
**PASS.** See `EDU-COURSE-004-ROOT-CAUSE.md` §1. Results come from the previous sprint's report; this sprint re-confirmed only that a tutor cannot approve their own course and that AI leaves a course `DRAFT`.

## 2. Sprint status
**PASS for everything that can be verified without a live AI provider. Live AI generation: BLOCKED** (no credentials, no approval for paid calls). Nothing here shows that any real model produces good output.

## 3. Files

**Created**
- `services/api/src/modules/course-ai/`: `ai-provider.ts`, `course-ai.{module,controller,service,prompts,schemas}.ts`, `dto/course-ai.dto.ts`, `providers/{anthropic,simulated,no}.provider.ts`, `tests/course-ai.spec.ts`, `tests/course-ai.db.spec.ts`
- `apps/web/src/components/tutor/course/ai/{assistant.tsx,helpers.ts}`
- `apps/web/tests/courseAiHelpers.test.ts`, `apps/web/e2e/course-ai-states.spec.ts`, `apps/web/e2e/course-ai-real.spec.ts`
- `docs/EDU-COURSE-004-*.md` (8) and `docs/evidence/EDU-COURSE-004/` (14 screenshots, HTTP results, logs)

**Modified**
- `services/api/src/app.module.ts` (registers `CourseAiModule`)
- `services/api/.env.example` (documents `COURSE_AI_*`, default `none`)
- `apps/web/src/components/tutor/course/builder.tsx` (static stub replaced by `AiAssistant`; Step 6 shows accepted questions; local types moved to the helpers)

No schema or migration changes. No other existing file was touched by this sprint.

## 4. AI provider and configuration status
- Abstraction: `CourseAiProvider`, one adapter per vendor, chosen by `COURSE_AI_PROVIDER` (`none` default, `anthropic`, `simulated`).
- **No provider is configured.** No key exists in the repo or `.env.example`. Default behaviour is "not configured" (HTTP 503, UI notice, manual building unaffected).
- Anthropic adapter is written and unit-tested against a stub only. It has never contacted the real service.
- Simulated provider: canned JSON for tests/demos, labelled in API, UI and audit, refuses `NODE_ENV=production`.

## 5. Features implemented
- A. Course description (overview, objectives, audience, prerequisites, outcomes, suggested duration)
- B. Curriculum (modules, descriptions, lessons with objective and duration, outcomes); also per-module lesson generation
- C. Lesson content (introduction, explanation, examples, key concepts, summary, practice activities, revision points)
- D. Assessment suggestions (MCQ with answer and explanation, short answer, descriptive, exercises)
- Builder UI per action: loading, error with retry, editable preview, **Accept / Regenerate / Edit / Cancel**, unavailable state
- Data safety: accept only adds (outcomes, modules and lessons are appended; untouched starter module is the only thing replaced; text is appended unless the tutor explicitly picks Replace); failure changes nothing; AI has no save, submit, approve or publish route; audit row per generation

## 6. API test results
Unit 36/36; real-DB HTTP 25/25 (42 requests, 0 FAIL); full API suite serial 100 suites / 530 tests PASS. See `EDU-COURSE-004-API-VERIFICATION.md` and `-REGRESSION-RESULTS.md`.

## 7. Frontend test results
Type-check PASS; Vitest 400 PASS (9 new); production build PASS; Playwright mocked 14/14 (10 new AI-state tests + 4 existing builder tests); real API + simulated provider 2/2. Full mocked Playwright suite NOT RUN.

## 8. Security test results
All required checks PASS (anonymous, student, non-tutor, cross-tutor course, unauthorised subject, modified course id, key never returned, no status change, invalid provider output harmless). See `EDU-COURSE-004-SECURITY-RESULTS.md`.

## 9. Live AI test results
**BLOCKED. Not run.** No credentials; no approval. All "AI" content in tests and screenshots is simulated and labelled so.

## 10. Screenshots and documentation
`docs/evidence/EDU-COURSE-004/` (01–14; 08–13 are mocked API, the rest real API with simulated provider) and `docs/EDU-COURSE-004-{ROOT-CAUSE,AI-ARCHITECTURE,PROMPT-DESIGN,API-VERIFICATION,SECURITY-RESULTS,E2E-RESULTS,REGRESSION-RESULTS,FINAL-REPORT}.md`.

## 11. Remaining blockers and limits
1. **Live AI** needs an approved provider, a key in the server environment (`COURSE_AI_PROVIDER=anthropic`, `COURSE_AI_API_KEY`), and an approved first live test. Prompts will need tuning against real output.
2. **Builder is create-only.** Accepting AI content fills the form; the existing Save Draft creates a new course. AI cannot edit a saved course, and pressing Save Draft twice makes two courses (existing behaviour, unchanged). Editing a saved course's content with AI would need an edit screen.
3. **Practice questions are not saved.** They are kept in Step 6 for review only. Saving them needs the Assessment module's question model, which this sprint did not touch.
4. **No syllabus box in the builder.** The API accepts a syllabus; the UI does not send one yet.
5. **Acceptance is not audited** (generation is). That needs a small endpoint.
6. **Regenerate discards the tutor's preview edits** without asking.
7. **Rate limit not exercised** (test harness replaces the throttler store).
8. **Parallel full-suite DB runs fail on one shared database**; serial passes (see regression doc).
9. Full mocked Playwright suite, tablet widths, keyboard and screen-reader checks: not run.

## 12. Confirmation
No commit, push, deployment or production migration occurred. No production database or credential was used; all database work was on a throwaway local PostgreSQL, since stopped. No paid or live AI call was made. Existing uncommitted work was preserved; nothing was reset, cleaned or stashed, and `git add .` was not used.
