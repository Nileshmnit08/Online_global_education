# EDU-TUTOR-PROFILE-007 — API verification

All routes under `api/v1/tutors/me`, roles TUTOR/TEACHER; the tutor is always derived from the session.

| Route | Status | Behaviour |
|---|---|---|
| `GET expertise` | existing | Lists own entries. |
| `GET expertise/options?subjectId=` | **new** | `{subject, pathways:[{id,name,levels:[{id,name}]}]}`. If the subject has ACTIVE mappings only those levels/pathways are offered; otherwise all PUBLISHED levels of active pathways. |
| `POST expertise` | extended | Now also rejects: inactive subject (400), pathway where the subject is not offered (400), level not allowed for that subject/pathway (400). Kept: unknown subject/pathway, duplicate (409), `courseId` (403), suspended profile. Focus note limited to 500 characters. |
| `PATCH expertise/:id` | **new** | Updates only `expertiseDescription` (≤500) and `experienceYears` (0–80). Ownership check (403), suspended check. Cannot change subject/level or any status. |
| `DELETE expertise/:id` | extended | Now 409 if the entry is linked to a course ("Ask an administrator to change it"). |

No status field is accepted by any tutor route.

**Verification:** `services/api/src/modules/tutors/tests/tutor-expertise.db.spec.ts` (real HTTP + real PostgreSQL via `AppModule`) — 18/18 tests, 64/64 logged checks PASS. Evidence: `docs/evidence/EDU-TUTOR-PROFILE-007/http-results.json`. `tsc --noEmit` clean; `nest build` OK.
