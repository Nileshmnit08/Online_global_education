# EDU-TUTOR-PROFILE-007 — Root cause

**Symptom:** `/tutor/profile/edit`, section "Subjects and specialisations", showed "No subjects are on your profile yet… Adding or removing them is not offered on this page yet."

**Root cause:** the section in `apps/web/src/components/tutor/account/edit.tsx` was a static read-only card. It had no data loading and no actions. The backend already offered `GET/POST /tutors/me/expertise` and `DELETE /tutors/me/expertise/:id`, and an older "Manage subjects" panel existed on `/tutor/courses`. The profile page simply never used them.

**Secondary gaps found while auditing**
- `POST expertise` accepted any existing pathway and level combination. It did not check that the subject is offered in that pathway/level, and it accepted inactive subjects.
- `DELETE expertise/:id` allowed removing a row linked to a course.
- There was no way to edit the focus note or years of an existing entry.
- The focus note had no length limit.

**Fix:** a real `ExpertiseManager` component on the profile page that uses the existing endpoints, plus the backend hardening and two small additions (`GET expertise/options`, `PATCH expertise/:id`). No tables or migrations were added.
