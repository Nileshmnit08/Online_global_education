# EDU-WEB-033 — Phase 1 Audit: Virtual Classroom Video and Audio

Date: 2026-12-15. Audit only. No application code, migration, database, provider account or deployment was changed for this sprint.

## 1. Result

**BLOCKED for implementation.** The session lifecycle is incomplete (section 3), and no video provider is configured.

Join authorization is complete and tested locally, but it is not released.

## 2. Dependencies

| Dependency | State found | Effect |
|---|---|---|
| EDU-WEB-025 scheduling and history (`bd90b63`) | Pushed and deployed. History fixes are not pushed | Base to reuse |
| Migration `0033_class_sessions.sql` on live | **Not confirmed applied** | If missing, class screens return 503 |
| EDU-SEC-031 join authorization | Fixed locally; its access tests passed again in the full API run today. **Not committed to main, not live** | Must be released before any classroom |
| EDU-WEB-031 foundation | Audit only. No session, token or attendance code | Its remaining work is this sprint |
| EDU-WEB-030 Live Classes screens | Local, uncommitted | Classroom entry goes here |
| EDU-WEB-032 notifications | Local, uncommitted. API and unit tests passed; browser checks still outstanding | Not needed by the video work |
| Video provider | None: no package, setting or code for any provider | Needs your choice and account |
| Authentication | The app's own login and role checks | Reuse; no second system |

## 3. Blocker: session lifecycle

A class is only `SCHEDULED`, `COMPLETED` or `CANCELLED` (database check constraint in 0033). "In progress" is worked out from the clock.

| Needed by the brief | Today |
|---|---|
| Waiting for tutor / classroom live | No "started" state |
| Tutor ends the classroom | Only "mark as completed" |
| Classroom ended | Only after that manual step |
| Actual start and end, attendance | Not recorded. `live_class_attendance` exists, unused |
| Failed session | No state |

**Two ways forward**

| Option | What it gives | What it lacks | Migration |
|---|---|---|---|
| A. No schema change | "End class" uses the existing completion and closes the video room. "Waiting for tutor" comes from who is in the room | No record of actual start, end or attendance | None |
| **B. Recommended** | `STARTED` state, actual start and end times, events, attendance from signed provider messages | Needs a migration and more work | `0035_live_sessions.sql` (0034 is now the notification security proposal) |

In both, a class is completed only by the tutor's action, never because the time passed.

## 4. Join authorization

`classEligibility()` checks tutor approval, course assignment, active enrolment and both accounts, for booking, joining and reminders. Joining also requires a scheduled class between 15 minutes before start and its end. A token endpoint must call the same function, so no second rule set is created.

What it does not yet cover, and the video work must:

- **Someone already in the room.** Ending an enrolment does not disconnect them. The server must remove them.
- **A copied external link** keeps working. Recommendation: remove pasted links once video works.
- **Running over time.** New joins stop at the scheduled end; decide how long a running class may continue.

## 5. Scope gap: the mock-up shows a group class

The mock-up has one tutor and 11 students. The platform supports **one tutor and one student**: booking, eligibility, screens, notices and reminders all assume a single student. The participant table could hold more, but group classes need their own sprint (enrolment into a session, capacity, booking rules). A classroom built now would show two people.

The mock-up also shows **chat** and **screen sharing**, which the brief does not list. I recommend leaving both out. Chat in particular raises storage and moderation questions where students may be minors.

## 6. Security requirements for the build

- Token made on the server, after the checks above, for one person and one room, valid for at most 10 minutes.
- Room and identity names are internal IDs, never names or email addresses.
- Only the class's tutor may mute, remove or end. Remote **unmute** stays off.
- A signed provider webhook is the only accepted source for attendance.
- Provider secret on the API only.
- Row level security on the attendance table before it is written (no migration enables it today).
- Recording off.

No camera or microphone restriction header is set in the web app, so none needs changing. Browsers require HTTPS for both (localhost is exempt).

## 7. Before students use it

- The LiveKit privacy policy says it does not knowingly collect data from children under 18 and that its services are not directed to them; it also says that policy does not apply where LiveKit processes data for a customer. **A legal review is needed.** I have not assessed any provider's data processing terms.
- A real call between two devices on your users' networks cannot be tested without a provider account. Tests with a stand-in provider prove access rules, not audio or video.

## 8. Decisions needed

1. Release the class history and join fixes first? (Recommended.) The join fix is staged, not committed.
2. LiveKit free plan (recommended), and will you create the account?
3. Lifecycle option A or B?
4. One-to-one classroom now (recommended), or group classes first?
5. Has migration 0033 been applied to the live database?

See [EDU-WEB-033-VIDEO-PROVIDER-COMPARISON.md](EDU-WEB-033-VIDEO-PROVIDER-COMPARISON.md).
