# EDU-TUTOR-PROFILE-007 — UI results

Component: `apps/web/src/components/tutor/account/expertise.tsx` (`ExpertiseManager`), mounted in `edit.tsx`. Pure logic in `src/lib/tutorExpertise.ts`.

- **Empty state:** "You haven't added your teaching subjects yet." / "Add your subjects and specialisations to help students and the platform understand what you teach." / button **Add My Subjects**. (Screenshot 01.)
- **"+ Add Subject / Specialisation"** button when entries exist.
- **Dialog:** searchable subject list from the real catalogue, name + category, a checkbox per subject, Add selected / Cancel. (02, 03)
- **Multi-select:** each chosen subject shows a pathway select (from `expertise/options`), one checkbox per specialisation (level), focus note and years. Physics offers only the level it is mapped to. Combinations already on the profile are shown "(already added)" and skipped. No free-text subjects. (04)
- **Cards:** subject, category, pathway, specialisation, focus, years, added date, status badge, **Edit details** (PATCH) and **Remove** (confirm dialog; hidden for course-linked entries). (05, 06)
- **Status badge:** shows the **profile** verification status ("Awaiting profile approval" / "Profile approved" / …) with an in-page note that subjects are reviewed with the tutor profile, because no per-subject status exists.
- **Responsive:** 390 px width has no horizontal overflow; dialog usable. (09)
- **Tests:** 8 new Vitest tests for the helpers; whole web suite 414 passed / 2 skipped; `tsc` clean; `npm run build` OK.
