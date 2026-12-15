# EDU-WEB-023 Notifications & Communication Center: Implementation Report

**Status: PASS WITH LIMITATIONS.** Nothing has been committed, pushed or deployed. No live database was accessed or changed.

## What was built

| Who | Screen | What it does |
|---|---|---|
| Student | Notifications | Tabs All, Messages, Announcements, Course Updates, System Alerts; category and status filters; mark one or all read; load older; "Go to page" link to the course, assignment, examination, result, certificate or conversation |
| Student | Messages (new) | Conversation list with search and unread counts, thread, reply, start a conversation with a tutor of an enrolled course |
| Tutor | Messages (new) | Inbox, Announcements, Course Messages, Student Queries; reply; open the course |
| Admin | Communication (new) | Figures (active, scheduled, drafts, inbox deliveries), create announcement, history with delivered and read counts, cancel |
| Student, Tutor | Notification settings | Choose which categories appear in the app |

Announcements go through a preview and a confirmation. They can be published now, scheduled, saved as a draft, or given an expiry date. Messages refresh every 20 seconds; this is polling, not real-time.

## Architecture

The existing notification, announcement and tutor enquiry tables are reused. There is no second system.

- **Event notifications** are built from stored records when a user loads their inbox or unread count. One key per event and user prevents duplicates. Events: enrolment, new assignment, assignment due within 48 hours, examination scheduled, released examination or assignment result, certificate issued, announcement. Result notices carry no marks.
- **Scheduling** is a published announcement with a future publishing time.
- **Messaging** keeps the existing rule: students and parents start conversations; tutors reply.
- **Preferences** switch off the in-app category. Security and critical notices are always shown.

## APIs

| | Endpoints |
|---|---|
| New | `GET /api/v1/communications/conversations`, `GET .../conversations/:enquiryId/messages`, `GET /api/v1/communications/contacts`, `GET /api/v1/admin/announcements/audience` |
| Changed | Announcement create, update, publish, cancel and list (authorization, scheduling, delivered and read counts); notification list (pagination, `unreadOnly=false` fixed) and unread count (builds new notices first); tutor enquiry messages (blank text refused, notices link to the conversation) |
| Reused | Read, unread, read-all, archive, preferences, enquiry create and reply |

## Files

- **API, new:** `modules/notifications/announcement-access.service.ts`, `notification-sync.service.ts`, `modules/communications/` (service, module, database tests).
- **API, changed:** `app.module.ts`; notifications controller, service, repository, DTO, interfaces, module; tutor communication DTO and service.
- **Web, new:** `lib/communications.ts`; `components/communications/` (inbox, announcements, tutor, admin); pages `student/messages`, `tutor/messages`, `admin/communication`.
- **Web, changed:** notification and settings components, query hook, account hook, navigation, student notifications page.
- **Tests:** see the test report.

## Database change (proposed, not applied)

`infra/database/migrations/0032_announcement_audiences.sql` widens the check on `announcements.target_type` to allow `ALL_TUTORS` and `ALL_USERS`. It changes no data. Until it is applied, those two audiences are refused with a message explaining why; everything else works without it.

## Limitations

**Not built, because the platform has no support for it**
- Administrator direct messages, message templates, selected-recipient lists.
- Email and push delivery (mock adapters only) and file attachments.
- "New lesson published" notices (lessons have no reliable publication time).
- Delivery rate, Messages Sent and Total Recipients figures. The admin page shows Inbox Deliveries instead.

**Behaviour to know about**
- A notice appears at the person's next visit or bell refresh. There is no job runner.
- After deployment, existing users will see unread notices for events of the last 30 days, and for announcements published since they joined.
- An edited assignment or examination does not update a notice already delivered.
- "New assignment" is dated from when the assignment was created, not when it was published.
- Course Messages are conversations linked to a course; Student Queries are those without one. The split is applied to each page of results, so a page can show fewer entries than the total suggests.
- A tutor can open the course from a conversation, but there is no student profile link.
- The web inbox has no button to report a message, although the API supports reports.
- The unread count and inbox requests now also write new notices, which adds database work to each bell refresh. This should be watched as data grows.
