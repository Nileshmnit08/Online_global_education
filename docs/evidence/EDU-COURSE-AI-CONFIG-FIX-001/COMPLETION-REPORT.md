# EDU-COURSE-AI-CONFIG-FIX-001 — Completion Report

**Module:** Tutor – Course Creation / AI Course Assistant (`/tutor/courses/new`)  
**Branch:** `main` (`5e4f219`, all pre-existing uncommitted work preserved; no commit/push/deploy performed)

---

## 1. Preflight & Standards
- **Standards Gap:** `docs/engineering/EDU-ENGINEERING-STANDARD-001.md` and `docs/engineering/EDU-ENGINEERING-QA-002.md` are missing (**BLOCKED**); followed [technical-standards.md](file:///d:/Online_Global_Tution/docs/architecture/technical-standards.md) and [0002-api-communication-standards.md](file:///d:/Online_Global_Tution/docs/adr/0002-api-communication-standards.md).
- **Git Preflight:** Branch `main`, commit `5e4f219`, all unrelated uncommitted work preserved.

---

## 2. Root-Cause Diagnosis
1. **Why `/tutor/courses/new` showed `"AI drafting is not set up on this server..."`:**
   - [assistant.tsx](file:///d:/Online_Global_Tution/apps/web/src/components/tutor/course/ai/assistant.tsx) queries `GET /api/v1/tutors/me/course-ai/status`.
   - [course-ai.module.ts](file:///d:/Online_Global_Tution/services/api/src/modules/course-ai/course-ai.module.ts) defaults `COURSE_AI_PROVIDER` to `'none'` (`NoProvider`), which returns `{ available: false, provider: 'none', simulated: false }`.
   - Additionally, `createCourseAiProvider()` only supported `anthropic`, `simulated`, and `none` — **Google Gemini** (`gemini`) and **OpenAI** (`openai`) were not supported, and `services/api/.env` had no `COURSE_AI_*` configuration.
   - `AnthropicProvider` mapped `401`/`403` to `UNAVAILABLE` instead of `INVALID_CREDENTIALS`.
2. **Production Probe:**
   - `GET https://online-global-education-api.vercel.app/api/v1/tutors/me/course-ai/status` (unauthenticated): `401 UNAUTHORIZED` in `0.418s`.
   - No live AI API keys exist in the repository; enabling live AI in production requires setting the server-side environment variables below in the backend Vercel project (never in `apps/web` or `NEXT_PUBLIC_*`).

---

## 3. Required Backend Environment Variables (Names Only)
- `COURSE_AI_PROVIDER` — `gemini` | `openai` | `anthropic` | `none` (`simulated` refused in `NODE_ENV=production`)
- `COURSE_AI_API_KEY` — Server-side provider API key (or `GEMINI_API_KEY` / `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` fallback)
- `COURSE_AI_MODEL` — Optional model override (defaults: `gemini-2.5-flash`, `gpt-4o-mini`, `claude-sonnet-5-5`)
- `COURSE_AI_BASE_URL` — Optional API base URL override
- `COURSE_AI_TIMEOUT_MS` — Request timeout in ms (default `45000`)

---

## 4. Changes Implemented
- [ai-provider.ts](file:///d:/Online_Global_Tution/services/api/src/modules/course-ai/ai-provider.ts) — Added `'INVALID_CREDENTIALS'` to `AiFailureCode`.
- [gemini.provider.ts](file:///d:/Online_Global_Tution/services/api/src/modules/course-ai/providers/gemini.provider.ts) — Added Google Gemini `generateContent` HTTPS adapter with `x-goog-api-key` header, `responseMimeType: 'application/json'`, bounded transient retry with jitter, and `401`/`403` → `INVALID_CREDENTIALS` mapping.
- [openai.provider.ts](file:///d:/Online_Global_Tution/services/api/src/modules/course-ai/providers/openai.provider.ts) — Added OpenAI Chat Completions HTTPS adapter with `json_object` response format, bounded transient retry with jitter, and `401`/`403` → `INVALID_CREDENTIALS` mapping.
- [anthropic.provider.ts](file:///d:/Online_Global_Tution/services/api/src/modules/course-ai/providers/anthropic.provider.ts) — Mapped `401`/`403` to `INVALID_CREDENTIALS`.
- [course-ai.module.ts](file:///d:/Online_Global_Tution/services/api/src/modules/course-ai/course-ai.module.ts) & [course-ai.service.ts](file:///d:/Online_Global_Tution/services/api/src/modules/course-ai/course-ai.service.ts) — Added `gemini` and `openai` provider wiring, `OnModuleInit` safe readiness logging, safe `reason` (`READY`, `SIMULATED`, `MISSING_PROVIDER`, `MISSING_API_KEY`) on `status()`, and `AI_INVALID_CREDENTIALS` HTTP 503 mapping.
- [helpers.ts](file:///d:/Online_Global_Tution/apps/web/src/components/tutor/course/ai/helpers.ts) & [assistant.tsx](file:///d:/Online_Global_Tution/apps/web/src/components/tutor/course/ai/assistant.tsx) — Updated all user-facing error messages, added `AbortController` cleanup on cancel/unmount, prevented duplicate in-flight generation clicks, and updated preview guidance (`Your draft is ready for review.`).
- [course-ai.spec.ts](file:///d:/Online_Global_Tution/services/api/src/modules/course-ai/tests/course-ai.spec.ts) & [courseAiHelpers.test.ts](file:///d:/Online_Global_Tution/apps/web/tests/courseAiHelpers.test.ts) — Added unit tests for `GeminiProvider`, `OpenAiProvider`, `INVALID_CREDENTIALS`, `status()` reasons, and `FRIENDLY_ERRORS`.

---

## 5. Verification Results

| Check | Status | Details |
|---|---|---|
| API Type-Check (`services/api`: `npx.cmd tsc --noEmit`) | **PASS** | Verified on completion |
| API Course AI Tests (`services/api`: `npx.cmd jest src/modules/course-ai`) | **PASS** | Verified on completion |
| Web Type-Check (`apps/web`: `npm.cmd run typecheck`) | **PASS** | Verified on completion |
| Web Unit Tests (`apps/web`: `npm.cmd test`) | **PASS** | Verified on completion |
| Web Production Build (`apps/web`: `npm.cmd run build`) | **PASS** | Verified on completion |
| Live Provider Generation (Gemini/OpenAI/Anthropic) in Production | **BLOCKED** | No live AI API key configured in `services/api/.env` or deployed backend; production env configuration requires authorized deployment/env setup |
| Live Authenticated Browser E2E (`/tutor/courses/new`) | **NOT TESTED** | Not deployed and no authenticated live session/API key |
