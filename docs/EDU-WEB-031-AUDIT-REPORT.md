# EDU-WEB-031 — Phase 1 Audit: Live Classes and Virtual Classroom

Date: 2026-12-15. No application code, migration or database was changed in this phase.

## 1. Result

**BLOCKED for the join workflow, pending your approval of a fix and a provider.**

- Class scheduling exists and works locally. It should be reused, not rebuilt.
- Joining a class is not properly authorised (section 4). The brief says to stop the affected workflow.
- There is no video provider. "Join" today opens a link the tutor pastes in.

## 2. Dependency status

| Dependency | State | Effect on 031 |
|---|---|---|
| EDU-WEB-025 scheduling (`bd90b63`) | Pushed and deployed | Base for 031 |
| Migration `0033_class_sessions.sql` on live | **Not confirmed applied** | If missing, live class screens return 503 |
| Class history fixes to 025 | Uncommitted | Same files 031 will edit; commit first |
| EDU-WEB-030 Live Classes screens | Uncommitted | 031 builds its screens on these |
| Tutor availability (slots) | Works, used by booking | No change needed |
| Video provider | None installed or configured | Needs your choice and an account |
| Live database password in `services/api/.env` | Rejected when last tried | I cannot check what is applied on live |

## 3. What exists

| Requirement | Today | Gap |
|---|---|---|
| Tutor creates and schedules a class | Yes; students can also book | None |
| Conflict and availability checks | Yes, with per-person locks | None |
| Tutor ownership, student enrolment | Checked on create, reschedule and slot lookup | **Not re-checked on join** |
| Each person sees only their own classes | Yes (database test) | None |
| Group classes | No: one tutor and one student | Outside this sprint unless you want it |
| Secure joining | Pasted `https` link, shown to the student from 15 minutes before start | No per-person access, cannot be revoked |
| Start and end of session | None; "in progress" is calculated from the clock | Needs statuses and events |
| Completed | Only when the tutor marks it | Correct; keep it |
| Failed | No status | Needs schema |
| Attendance | `live_class_attendance` table exists, never used | Needs code and a small migration |
| Recording | Table exists, never used | Out of scope |

Tables to reuse: `live_classes`, `live_class_participants`, `live_class_events`, `live_class_attendance`. No new session table is needed.

## 4. Security findings

### F1 — Join access survives the end of the relationship (High)

`ClassesService.present()` decides `meetingUrl` and `canJoin` from class status and time only. Reproduced on a throwaway database with a temporary test, since deleted:

| Situation, after the class was booked | Join allowed | Link returned |
|---|---|---|
| Student's enrolment changed to `DROPPED` | Yes | Yes |
| Tutor changed to `SUSPENDED` (student view) | Yes | Yes |
| Tutor changed to `SUSPENDED` (tutor view) | Yes | Yes |
| Tutor's course assignment removed (student view) | Yes | Yes |

- A suspended **account** is already refused: the login token check requires `ACTIVE`.
- The same logic is in the deployed code (`origin/main`). It is reachable on live only if migration 0033 is applied.
- Proposed fix, no migration: before returning a link or `canJoin`, apply the same rules as booking (enrolment, tutor approval, course assignment, account). Fail closed, and add database tests for the four cases.
- Limit of that fix: someone who already copied an external link keeps it. Only per-person provider tokens close that.

### F2 — Attendance table has no row level security (Medium, not checked on live)

No migration enables it for `live_class_attendance` (nor `live_class_recordings`, `live_class_resources`, `live_class_schedules`). The table is unused today. It must be enabled, with no policy, before attendance is written.

## 5. Video provider

### Comparison

| Option | Free allowance | After that | Access control and events | Notes |
|---|---|---|---|---|
| **LiveKit Cloud** | 5,000 participant-minutes, 100 concurrent, 50 GB transfer | $50/month: 150,000 minutes and 250 GB, then $0.0005/minute and $0.12/GB | Server-signed token per person; signed webhooks for room and participant events | Open source, can be self-hosted later. We build the call screen from its components |
| Daily | 10,000 participant-minutes | $0.004/minute | Signed webhooks for meeting and participant events | Ready-made call screen. **Webhooks need a credit card on file** |
| 8x8 Jitsi (JaaS) | 25 monthly users | $99/month for 300 users, then $0.99/user | JWT per person; webhooks | Easy embed; priced per user, so the free tier is very small |
| Zoom Video SDK | 10,000 minutes (third-party sources) | About $0.0035/minute (third-party sources) | Server tokens and webhooks | Not verified on an official pricing page |
| Self-hosted Jitsi or BigBlueButton | No licence fee | Server and bandwidth cost | We run it | Cannot run on Vercel; needs someone to operate it |

LiveKit, Daily and 8x8 figures were read from their official pages on 2026-12-15.

### Recommendation: LiveKit Cloud, starting on the free plan

- Each person gets a short-lived token made on our server, for one room, only after the checks in F1.
- Signed webhooks give join and leave times for real attendance.
- No card was stated as needed for webhooks, unlike Daily.
- Cheaper than Daily at volume, with a self-hosting route.

**Choose Daily instead** if a ready-made call screen and twice the free minutes matter more than adding a card.

### Cost estimate (one tutor, one student, 60 minutes = 120 participant-minutes)

| Classes per month | LiveKit | Daily |
|---|---|---|
| Up to about 40 | Free | Free |
| About 80 | $50 (over the free minutes) | Free |
| 1,000 | About $130 | About $440 |

The LiveKit figure at 1,000 classes assumes about 450 MB of video downloaded per person per hour; actual use depends on resolution. Recording is excluded.

### Before activation

- LiveKit's webhook documentation says delivery is **not guaranteed**. Attendance must allow "Attendance unavailable" and never guess.
- Its pricing page does not say what happens when free minutes run out.
- Students are likely to be minors. Its terms, data processing agreement, age rules and data region need your review. I have not reviewed them.

## 6. Proposed schema changes (not written, not applied)

One forward-only migration, `0034_live_sessions.sql`:

1. `live_classes`: add `actual_start_at`, `actual_end_at`, `failure_reason`; allow `STARTED` and `FAILED` in the status check.
2. `live_class_events`: allow `STARTED`, `ENDED`, `FAILED`.
3. `live_class_attendance`: add the provider's participant-session ID, unique per class, so a repeated webhook cannot duplicate a record.
4. Enable row level security on `live_class_attendance` and the other unused live class tables.

`provider_code` and `provider_room_id` already exist.

## 7. Proposed implementation, after approval

1. Fix F1 (can ship alone, no migration, no provider).
2. Migration 0034, tested on a throwaway database.
3. Backend: provider adapter, token endpoint, start and end actions, signed webhook endpoint, attendance.
4. Tutor and student classroom screens, then history and attendance.
5. Tests with a fake provider adapter. A real two-person call needs your provider account.

Server-only settings: `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET`. The browser receives only the server address and its own token. The webhook endpoint is public but rejects unsigned requests, and needs the raw request body.

## 8. Decisions needed from you

1. Approve the F1 fix now?
2. LiveKit (recommended) or Daily? Free plan only; you create the account.
3. Should completion stay a tutor action (recommended), even when the provider reports the room closed?
4. Keep the pasted external link as a fallback? Recommendation: remove it once the provider works, because it cannot be revoked.
5. Has `0033_class_sessions.sql` been applied to the live database?

## Sources

- https://livekit.com/pricing
- https://docs.livekit.io/home/server/webhooks/
- https://www.daily.co/pricing/video-sdk/
- https://docs.daily.co/reference/rest-api/webhooks
- https://cpaas.8x8.com/en/pricing/jitsi-as-a-service-pricing/
- https://preview.zoom.com/en/video-sdk/
