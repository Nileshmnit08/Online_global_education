# EDU-WEB-023 Notifications & Communication Center: Audit Report

Audited from the code before implementation. The live database was not accessed.

## What already exists

| Area | Found |
|---|---|
| Notifications | `notifications`, preferences, delivery attempts and device tokens (migration 0017); inbox, unread count, read/unread, read-all and archive APIs; idempotency key |
| Announcements | `announcements` table with draft, publish, cancel and expiry; student feed filtered by eligibility. **No web screen** |
| Messaging | Tutor enquiries (migration 0022): a student or parent starts a conversation with a published, verified tutor; participants reply; reports and moderation. **No web screen** |
| Email and push | Mock adapters only. Nothing is delivered |
| Background jobs | None |
| Web | Student and tutor notification pages and preference pages. No inbox, communications or admin communication screen |
| Events that notify today | Tutor enquiry and message, tutor verification decisions |

## Security findings in existing code

1. **High. Any tutor can broadcast to all students.** `/api/v1/admin/announcements` allows role `TUTOR` with no ownership or audience check: a tutor can create and publish an `ALL_STUDENTS` announcement, edit or cancel anyone's, and list all of them. It is deployed. In scope; fixed in this sprint.
2. **Medium. Scheduled or unfinished content.** The student feed ignores `publish_at`. Matters once scheduling exists; fixed here.
3. **Low. Preference screen promises email** that is never sent. Fixed here.

No unresolved earlier finding blocks this sprint. Migration 0031 was not confirmed applied to live when 020 to 022 were pushed; that affects certificates, so certificate notifications must fail safely.

## Design decisions

- **Reuse** the notification, announcement and enquiry tables. No second system.
- **Event notifications are derived from stored records when a user opens their inbox**, with one idempotency key per event and user. This covers deadline reminders and scheduled announcements without a job runner and leaves existing write paths untouched. A notification therefore appears at the next visit; there is no push.
- **Scheduling** is `publication_status = PUBLISHED` with a future `publish_at`.
- **Messaging** keeps the existing rule: only students and parents start conversations; tutors reply. The web offers students the tutors of their own courses. No attachments, no real-time.
- **Preferences** control the in-app inbox. Security and critical notices are always shown.

## Proposed database change

`0032_announcement_audiences.sql`: widen the check on `announcements.target_type` to allow `ALL_TUTORS` and `ALL_USERS`. No data change. To be applied by hand only after approval; until then those two audiences are refused with a clear message.

## Not supported by the current architecture

Admin-to-user direct messages, message templates, selected-recipient lists, delivery rate, file attachments, and "new lesson published" (no reliable publication time per lesson). None will be faked.
