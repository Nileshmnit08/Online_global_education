# EDU-COURSE-005 – Tutor UI results

Files: `components/tutor/lists.tsx`, `components/tutor/course/{curriculum,materials}.tsx`, `hooks/course-content.ts`, `hooks/tutor.ts`, `lib/course-content.ts`, `lib/tutor.ts`.

| Requirement | Status |
|---|---|
| Dashboard: title, subject, status, modules, lessons, content completion, working-version status, last updated | PASS (browser) |
| Actions: Manage Content, Preview Course | PASS |
| Submit Changes for Review | PASS (curriculum page; disabled until a module exists) |
| Reorder modules / lessons (up/down) | PASS (lesson reorder was previously disabled by a stale note) |
| Module create/edit/delete with confirmation | PASS |
| Lesson create/edit/delete: title, description, type, objectives, duration, preview, mandatory | PASS |
| Lesson content editor (text + optional web link; other blocks preserved; only http/https accepted) | PASS |
| Materials: add web link, attach/detach to a lesson | PASS |
| Materials: file upload | **BLOCKED** – UI states it is unavailable; no fake success |
| Edit Course (metadata) | Not offered; admin-managed |
| AI assistance inside the lesson editor | Not added; EDU-COURSE-004 AI is simulated-only (live AI BLOCKED), so it was left out of this editor |
| Responsive | PASS at 390 px (no horizontal overflow) |

Layout: the existing tab layout (Overview / Curriculum / Materials / Students / Preview) with an expandable module tree and inline editors was extended. A separate three-panel editor was not built, to avoid duplicating the existing curriculum infrastructure; this is a deliberate deviation.

Preview shows the published version only.

Tests: Vitest `tests/lessonBlocks.test.ts` (6) plus existing suites: 406 pass, 2 skipped. `tsc --noEmit` clean. Playwright real-API: `e2e/course-content-real.spec.ts` 6/6. Existing `tutor-services.spec.ts` text assertion updated from "Manage course" to "Manage Content".
