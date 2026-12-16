# EDU-TUTOR-PROFILE-007 — Final report

1. **Root cause:** the profile "Subjects and specialisations" card was static and read-only; the existing expertise endpoints were never wired to it. See ROOT-CAUSE.
2. **Models/APIs reused:** `TutorSubjectExpertise`, `Subject`, `EducationPathway`, `EducationLevel`, `AcademicSubjectMapping`; `GET/POST/DELETE /tutors/me/expertise`; public `/academic/*`; admin `/admin/tutors/:id/review|approve`.
3. **Files:**
   - API: `tutors.controller.ts`, `tutors.service.ts`, `tutors.repository.ts`, `dto/tutors.dto.ts`, `interfaces/tutors.interfaces.ts`, `tests/in-memory-tutors.repository.ts`, new `tests/tutor-expertise.db.spec.ts`.
   - Web: `components/tutor/account/edit.tsx`, new `components/tutor/account/expertise.tsx`, new `lib/tutorExpertise.ts`, new `tests/tutorExpertise.test.ts`, new `e2e/tutor-expertise-real.spec.ts`.
   - Docs and evidence under `docs/`.
4. **DB changes:** none. No migration.
5. **UI results:** empty state, searchable multi-select dialog, specialisation per level, cards with status/date/edit/remove, mobile OK. See UI-RESULTS.
6. **API results:** new `expertise/options` and `PATCH expertise/:id`; stricter add validation; 409 on removing course-linked entries; 500-char note limit. 18/18 DB tests.
7. **Approval workflow:** **no per-subject approval exists.** Only profile-level verification. Not invented; the UI shows the profile status and says so. Smallest safe proposal in DATA-MODEL-AUDIT (status/reviewer/reason columns + admin approve/reject routes + Course Builder gate) — **needs your approval before any migration.**
8. **Course Builder:** reflects expertise (subjects offered, deduped); a tutor with none gets an explanation and a link to the profile. It still does not gate on approval (unchanged behaviour).
9. **Security and E2E:** all security checks PASS; real-browser E2E 5/5. Full API jest 102 suites / 578 tests; web Vitest 414.
10. **Blockers/limitations:** no per-subject approval or admin per-subject review UI (admin sees expertise in the existing tutor review payload); "specialisation" is level + free-text focus because no specialisation model exists; full mocked Playwright suite not run.
11. **Confirmation:** nothing committed, pushed or deployed; no production migration; no production database or credentials used; only synthetic data on a throwaway local PostgreSQL.
