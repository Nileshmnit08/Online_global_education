# EDU-SEC-031 — Audit: Live Class Join Authorization

Date: 2026-12-15.

## Join workflow as found

| Part | Finding |
|---|---|
| Join endpoint | None. The link is a field in the class responses |
| Meeting-token generation | None. No video provider is installed |
| Where the link is sent | `ClassesService.present()`, used by list, summary and detail for students and tutors |
| Where the link is changed | `PUT /api/v1/tutors/me/classes/:id/meeting-link`; also at tutor class creation |
| Session model | `live_classes` (`status`, `meeting_url`) and `live_class_participants` |
| Frontend | `JoinLink` opens `meetingUrl` when the server says `canJoin` |
| Sign-in and roles | Global JWT guard (session and account status checked per request) and role guard |
| Notifications | Do not carry the link |

## Root cause

Eligibility was checked when a class was **booked or moved** (`pair()`), but not when the link was **handed out or changed**. `present()` chose `meetingUrl` and `canJoin` from class status and time only, so a relationship that ended after booking had no effect.

## Gaps

| # | Gap | Severity |
|---|---|---|
| G1 | Student kept the link after the enrolment ended | High |
| G2 | Student and tutor kept the link after the tutor's approval was suspended | High |
| G3 | Link still given after the tutor was removed from the course | High |
| G4 | Student kept the link to a tutor whose account was suspended (found in this audit) | High |
| G5 | Tutor could change the link, redirecting the student, in cases G1 to G3 | High |
| G6 | Tutor still received the link for completed and ended classes | Low |

G1 to G3 were reproduced on a throwaway database during EDU-WEB-031 Phase 1. G4 and G5 are covered by the new tests, which fail on the old code.

Already correct: a suspended account is refused its own requests (401); a wrong role is refused (403); another person's class is not found (404).

## Exposure

The same code is in `origin/main`. It is reachable on the live site only if migration `0033_class_sessions.sql` has been applied there, which is not confirmed.
