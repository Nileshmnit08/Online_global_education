# EDU-TUTOR-PROFILE-007 — E2E results

Spec: `apps/web/e2e/tutor-expertise-real.spec.ts` (gated by `E2E_REAL_API=1` + `E2E_COURSE_SEED`). Real browser (Chromium) → `next start` → real NestJS API → throwaway local PostgreSQL (`course007`, 35 migrations). Synthetic accounts and catalogue only. No mocks.

**Result: 5 / 5 PASS (34.6 s).**

1. Empty state → dialog → search (match, non-match) → two subjects, Mathematics with two specialisations, Physics restricted to its one mapped level → Add selected (3 entries). PASS
2. Refresh persists the 3 entries; "Awaiting profile approval"; admin review API shows the focus note; admin approves the profile (API); page shows "Profile approved". PASS
3. `/tutor/courses/new` offers Mathematics and Physics; a tutor with no expertise sees "Add your teaching expertise first" and the "Update Teaching Expertise" link that lands on the profile page. PASS
4. Edit details saves; already-added combination is flagged; Remove via confirm dialog. PASS
5. 390 px layout: no horizontal overflow; dialog opens. PASS

Screenshots in `docs/evidence/EDU-TUTOR-PROFILE-007/` (01–09).

**Limitation:** the "approved" state is the profile-level approval; there is no per-subject approval to test.
