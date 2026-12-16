# EDU-TUTOR-PROFILE-007 — Security results

Verified by `tutor-expertise.db.spec.ts` against a throwaway PostgreSQL with real JWTs. All PASS.

| Requirement | Result |
|---|---|
| Unauthenticated cannot list/add/patch/delete expertise | PASS (401) |
| Tutor A cannot update or delete Tutor B's entry | PASS (403); B's data unchanged |
| Student refused on all tutor expertise routes | PASS (403) |
| Invalid / unknown subject ID, malformed UUID | PASS (400/404) |
| Inactive subject | PASS (400) |
| Subject not offered in the chosen pathway / level not allowed | PASS (400) |
| Duplicate subject+pathway+level | PASS (409) |
| Tutor cannot send `courseId` | PASS (403) |
| Tutor cannot set or send status / approve | PASS (extra fields rejected; no status column exists) |
| Tutor cannot call admin approve / review routes | PASS (403) |
| Admin roles enforced; admin review shows the tutor's expertise | PASS |
| Per-subject approval route | does not exist (404) — documented gap |
| Course-linked entry cannot be removed by the tutor | PASS (409) |

**Not covered:** per-subject approval security, because that workflow does not exist.
