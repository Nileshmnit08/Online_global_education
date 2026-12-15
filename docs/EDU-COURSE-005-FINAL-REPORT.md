# EDU-COURSE-005 – Final report

**Status: PASS, with file upload BLOCKED (no storage service) and live AI not applicable.**

1. **Entry gate:** EDU-COURSE-002 builder working; EDU-COURSE-003 lifecycle PASS; EDU-COURSE-004 PASS except live AI (BLOCKED, simulated only). AI stayed optional and is not part of the lesson editor.
2. **Status:** PASS / FAIL / BLOCKED as listed in each doc; the single failing probe row is the storage finding.
3. **Files changed (all uncommitted):**
   - API `learning-content`: `dto/learning-content.dto.ts`, `interfaces/learning-content.interfaces.ts`, `learning-content.repository.ts`, `learning-content.service.ts`, `tests/learning-content.service.spec.ts`, new `tests/course-content.db.spec.ts`.
   - API `tutor-workspace/tutor-workspace.service.ts` (dashboard fields).
   - Web: `components/tutor/lists.tsx`, `components/tutor/course/curriculum.tsx`, `components/tutor/course/materials.tsx`, `hooks/course-content.ts`, `hooks/tutor.ts`, `lib/course-content.ts`, `lib/tutor.ts`, `tests/lessonBlocks.test.ts` (new), `e2e/course-content-real.spec.ts` (new), `e2e/tutor-services.spec.ts` (text), `e2e/course-ai-states.spec.ts` (type fix).
   - Docs: nine `docs/EDU-COURSE-005-*.md`; evidence in `docs/evidence/EDU-COURSE-005/`.
4. **Models/APIs reused:** CourseVersion, CourseModule, CourseLesson, LessonContentBlock, LearningResource, LessonResourceLink, review/audit models, existing progress models; existing learning-content, tutor-workspace and learning-delivery routes. Nothing duplicated.
5. **DB changes:** none. No migration.
6. **Tutor functionality:** dashboard (subject, modules, lessons, content completion, working version, last updated); Manage Content, Preview, Submit for review; module and lesson CRUD with reorder; lesson text and link content; link materials attach/detach. Not available: Edit Course (admin-managed), module objectives column, draft preview.
7. **Upload status: BLOCKED.** Upload validation works, but `PRIVATE_STORAGE_BASE_URL` points at a placeholder host and no real storage service exists. The UI says so; no fake success or placeholder URLs. Needs an approved storage service (decision for you).
8. **Student experience:** published structure only, lessons with text/link/materials, previous/next, progress via existing system, access denial for non-enrolled students. Caveat: progress is per version.
9. **Security:** ownership, role, cross-course ID, sequence, delete and file-validation checks pass over real HTTP; see SECURITY-RESULTS. Recommended: server-side http(s) check for lesson block link URLs.
10. **E2E/regression:** API jest serial 101 suites/559 tests pass; Vitest 406 pass; web tsc and builds pass; real-API Playwright 6/6. Full mocked Playwright not re-run.
11. **Evidence/docs:** `docs/evidence/EDU-COURSE-005/` (12 screenshots, `http-results.json`, jest logs); docs listed above.
12. **Blockers / decisions needed:** storage service (upload); whether to add a module-objectives column and per-version progress carry-over (both need a migration and approval); behaviour changes introduced (409 on second open draft, publish archives the previous version, block types limited to DB list).
13. **Confirmation:** no commit, push, deploy or production migration; no production credentials; synthetic data on a throwaway local PostgreSQL only.
