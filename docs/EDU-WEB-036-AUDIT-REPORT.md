# EDU-WEB-036 — Parent Live Classes: dependency audit

Date: 2026-12-15. Base commit: `62e5446`. Phase 1 was read-only.

## Why the page says "Coming soon"

`/parent/live-classes` renders `LiveClassesSoon`, a static card about the future virtual classroom
(EDU-WEB-030). It calls no API. Behind it:

| Possible cause | Finding |
| --- | --- |
| Missing parent API | **Yes.** No parent class route. `CLASS_SCHEDULE_PROVIDER` is bound to a stub that always answers `NOT_INTEGRATED`. |
| Missing frontend integration | **Yes.** No parent component or data call. |
| Missing parent-child-session relationship | No. It exists (mapping below). |
| Incomplete class scheduling | No for schedule and history (EDU-WEB-025). |
| Missing session records | No. `live_classes`, `live_class_participants`, `live_class_events`. |
| Intentional restriction | **Partly.** The virtual classroom (031/033) is not built, and there is no policy for guardians joining. That restricts joining, not viewing a schedule. |

## Dependencies, as found in the code

| Dependency | State | Note |
| --- | --- | --- |
| EDU-WEB-025 scheduling and history | Implemented, committed (`bd90b63`) | Student, tutor and admin APIs only. |
| Migration `0033_class_sessions.sql` | **Not confirmed on any hosted database** | Its header says "NOT APPLIED". I have no live access to check. |
| EDU-WEB-031/033 virtual classroom | **Not built** | Provider choice is still open. |
| EDU-SEC-031 join authorisation | In the working tree, **uncommitted**, not on `main` | Affects student and tutor join links only. The parent API returns no link. |
| Parent-child authorisation | Implemented | `student_guardian_relationships` with `ACTIVE` status, plus per-permission grants. |
| Class permission | Exists | The parent calendar route already gates a child's classes on `VIEW_ENROLMENT`, granted by default. No new grant or data change is needed. |
| Student enrolments, courses | Implemented | A class carries `courseId`. |
| Tutor scheduling and availability | Implemented (EDU-WEB-026) | Used when classes are created. Not needed for reading. |
| Attendance for classes | **Does not exist** | No record is kept. `participant.status` stays `INVITED` and is not attendance. |
| Parent dashboard | Implemented | No class information on it. |

## Parent → child → session mapping

```
JWT user (PARENT)
  → student_guardian_relationships   guardian_user_id = user, access_status = ACTIVE
      → guardian permissions         VIEW_ENROLMENT = GRANTED
  → student_id
      → live_class_participants      user_id = student_id, participant_role = STUDENT
          → live_classes             status, scheduled start/end, timezone
              → courses              course_id
              → live_class_participants (TUTOR) → user_profiles   tutor name
              → live_class_events    history
```

Every step is a stored key. The student ID is resolved on the server from the signed-in parent.

## Verdict

Records and relationships are reliable. **No blocker for local implementation.**
One release dependency: where `0033` has not been applied, the API must answer 503 and the page must
say "unavailable", never "no classes".

## Smallest safe implementation

1. **API (read only, in the parents module).** Implement the existing `ClassScheduleProvider`, and add:
   - `GET /api/v1/parents/me/children/classes` (filters: child, tab, status, course)
   - `GET /api/v1/parents/me/children/classes/summary`
   - `GET /api/v1/parents/me/children/:studentId/classes/:classId`

   The brief suggests `/parent/children/classes`; the platform convention is `/parents/me/...`.
2. **One definition of the tabs.** Move the Today/Upcoming/Completed/Cancelled rule and the `0033`
   check out of `ClassesService` so both readers share it.
3. **Curated response.** No meeting URL, link flag, join flag or provider. No actor names and no
   free-text reasons, which were written between tutor and student.
4. **Web.** Parent page and dashboard panel; remove the "Coming soon" badge for parents only.
5. **No** migration, new table, new permission, join button or attendance figure.

## Not included, and why

- **Join button:** no approved guardian-access policy.
- **Attendance:** nothing records it. The page will say it is not recorded.
- **Module name, child grade, thumbnails from the mockup:** a class has no module or image.
