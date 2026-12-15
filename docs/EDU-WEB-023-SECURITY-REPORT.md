# EDU-WEB-023 Notifications & Communication Center: Security Report

Private report: it describes a weakness that is live until this work is deployed. Keep it out of the public repository.

## Findings in existing code

| # | Severity | Finding | State |
|---|---|---|---|
| 1 | **High** | Any tutor could create and publish a platform-wide student announcement, edit or cancel anyone's announcement, and list all of them, through `/api/v1/admin/announcements` | Fixed in the working tree. **Still live in production** |
| 2 | Medium | The student announcement feed ignored the publishing time | Fixed |
| 3 | Low | The preference screen implied email delivery that does not exist | Fixed |

For finding 1, it is worth reviewing the live `announcements` table for entries created by tutor accounts. This was not checked, because the live database was not accessed.

## Rules now enforced on the server

- Platform administrators can address any audience.
- Only platform administrators can address all students, all tutors or all users.
- Tutors can announce only to a course they teach, and manage only their own announcements while they still teach it.
- Recipients are derived from the audience. The browser cannot name them.
- Conversations are listed and read only by their participants. Administrators have no access through these endpoints.
- A student is offered only published, verified tutors of courses they are enrolled in.
- Results produce a notice only after release, without marks.

## Required tests

"Browser suite" is `communications-seeded` (real API, throwaway database). "Database test" is `communications.db.spec.ts`. All pass.

| # | Requirement | Evidence |
|---|---|---|
| 1 | Student cannot read another's notifications | Browser suite: detail, read and archive return 403; a `userId` query returns 400 |
| 2 | Nor another's conversations | Browser suite: 403 on read and reply |
| 3 | Tutor cannot reach unrelated conversations | Browser suite: second tutor gets 403 on read and reply |
| 4 | Tutor cannot announce platform-wide | Browser suite: 403 for all three audiences; database test |
| 5 | Student cannot broadcast | Browser suite: 403 on list, audience and create |
| 6 | No unauthenticated access | Browser suite: 401 on every communication route tried |
| 7 | Admin actions checked on the server | Tests 4 and 5; role and ownership checks in the API |
| 8 | Recipient IDs cannot be manipulated | Browser suite: a `recipientUserId` field returns 400; an edit cannot change audience or course |
| 9 | Private messages are not public | Tests 2, 3 and 6; an administrator also gets 403 |
| 10 | Scheduled notices respect permissions and time | Browser suite and database test: hidden until due, never shown to a student outside the course |
| 11 | No duplicate notifications | Browser suite and database test: repeated loads keep the same count |
| 12 | No insecure attachment links | Browser suite: a message with an attachment link returns 400 |

## Remaining risks

- Institution administrators and academic managers can address any course, group or context by ID. They are not limited to their own institution. They cannot address everyone. A rule for their scope needs a decision before these roles are given out.
- No rate limit specific to announcements or messages was added or tested.
- Browser tests raise the sign-in rate limit in the compiled test server only, and restore it. The source and production setting are unchanged.
