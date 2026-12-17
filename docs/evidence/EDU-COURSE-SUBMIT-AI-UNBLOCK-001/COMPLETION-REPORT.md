# EDU-COURSE-SUBMIT-AI-UNBLOCK-001 — Completion Report

**Module:** Tutor – Course Creation (`/tutor/courses/new`)  
**Branch:** `main` (`835c6e7`, all pre-existing uncommitted work preserved; no commit/push/deploy performed)

---

## 1. Preflight & Standards
- **Standards Gap:** `docs/engineering/EDU-ENGINEERING-STANDARD-001.md` and `docs/engineering/EDU-ENGINEERING-QA-002.md` are missing (**BLOCKED**); followed [technical-standards.md](file:///d:/Online_Global_Tution/docs/architecture/technical-standards.md) and [0002-api-communication-standards.md](file:///d:/Online_Global_Tution/docs/adr/0002-api-communication-standards.md).

---

## 2. Issue A — Submit for Admin Approval Root Cause & Fix
1. **Root Cause ([builder.tsx](file:///d:/Online_Global_Tution/apps/web/src/components/tutor/course/builder.tsx) vs [course-readiness.ts](file:///d:/Online_Global_Tution/services/api/src/modules/course-admin/course-readiness.ts)):**
   - Step 7 displayed `"Untitled Course"` when `title` was empty (`""`) and disabled both **Save Draft** and **Submit for Admin Approval** via `disabled={!title.trim()}` without showing why submission was blocked.
   - Conversely, entering only a title enabled **Submit for Admin Approval** even when backend readiness rules (`readinessIssues`) required `subjectId`, `educationLevelId`, `description.length >= 20`, ≥1 module, ≥1 lesson per module, and lesson content (`summaryText` → `TEXT` contentBlock).
2. **Fix Implemented:**
   - Created [readiness.ts](file:///d:/Online_Global_Tution/apps/web/src/components/tutor/course/readiness.ts) (`evaluateCourseReadiness`) mirroring [course-readiness.ts](file:///d:/Online_Global_Tution/services/api/src/modules/course-admin/course-readiness.ts) (`MIN_DESCRIPTION_LENGTH = 20`).
   - Separated **Save Draft** (`canSaveDraft`: `subjectId` + `title`) from **Submit for Admin Approval** (`canSubmit`: all required readiness checks).
   - Added the `"Your course is not ready for admin approval yet."` actionable checklist on Step 7 with `"Fix in Step X"` links jumping directly to the relevant wizard step.
   - Added double-click / concurrent-mutation guards (`saveDraft.isPending || submitForApproval.isPending`) and removed `refetchOnMount: 'always'` on `/tutors/me/courses/options`.

---

## 3. Issue B — AI Course Assistant Root Cause & Status
- **Root Cause:** `COURSE_AI_PROVIDER` defaults to `'none'` (`NoProvider`) when unset in the backend environment, and `services/api/.env` has no `COURSE_AI_*` configuration.
- **Provider Support (implemented in `EDU-COURSE-AI-CONFIG-FIX-001` / `835c6e7`):** Backend [course-ai.module.ts](file:///d:/Online_Global_Tution/services/api/src/modules/course-ai/course-ai.module.ts) now supports `gemini`, `openai`, `anthropic`, `simulated` (non-prod only), and `none`, with [assistant.tsx](file:///d:/Online_Global_Tution/apps/web/src/components/tutor/course/ai/assistant.tsx) isolating AI failures from manual course creation.
- **Live AI Status:** **BLOCKED** pending server-side `COURSE_AI_PROVIDER` + `COURSE_AI_API_KEY` environment configuration in the deployed backend.

---

## 4. Verification Results

| Check | Status | Details |
|---|---|---|
| API Type-Check (`services/api`: `npx.cmd tsc --noEmit`) | **PASS** | Verified on completion |
| API Course Admin & AI Tests (`npx.cmd jest src/modules/course-admin src/modules/course-ai`) | **PASS** | Verified on completion |
| Web Type-Check (`apps/web`: `npm.cmd run typecheck`) | **PASS** | Verified on completion |
| Web Unit Tests (`apps/web`: `npm.cmd test`) | **PASS** | Verified on completion (includes `courseReadiness.test.ts`) |
| Web Production Build (`apps/web`: `npm.cmd run build`) | **PASS** | Verified on completion |
| Live AI Provider Generation in Production | **BLOCKED** | No live AI API key configured in `services/api/.env` or deployed backend |
| Live Authenticated Browser E2E (`/tutor/courses/new`) | **NOT TESTED** | Not deployed and no authenticated live browser session |
