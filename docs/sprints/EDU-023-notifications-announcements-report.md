# EDU-023 — Student Notifications, Announcements & Communication Centre Report

**Sprint:** EDU-023  
**Module:** `services/api/src/modules/notifications/`  
**Migration:** [0017_edu023_notifications_announcements.sql](../../infra/database/migrations/0017_edu023_notifications_announcements.sql)

---

## 1. REST Endpoints

### Student Notification Centre (`/api/v1/students/me/*`)

| Method | Endpoint | Purpose |
|---|---|---|
| `GET` | `/api/v1/students/me/notifications` | List notifications with category/unread filters |
| `GET` | `/api/v1/students/me/notifications/unread-count` | Unread notification count |
| `GET` | `/api/v1/students/me/notifications/:id` | Notification detail & delivery attempts |
| `POST` | `/api/v1/students/me/notifications/:id/read` | Mark notification read |
| `POST` | `/api/v1/students/me/notifications/:id/unread` | Mark notification unread |
| `POST` | `/api/v1/students/me/notifications/read-all` | Mark all notifications read |
| `POST` | `/api/v1/students/me/notifications/:id/archive` | Archive notification |
| `GET` | `/api/v1/students/me/notification-preferences` | Get notification preferences |
| `PUT` | `/api/v1/students/me/notification-preferences` | Update notification preferences |
| `POST` | `/api/v1/students/me/devices` | Register/update device token |
| `DELETE` | `/api/v1/students/me/devices/:id` | Remove device token |
| `GET` | `/api/v1/students/me/announcements` | List eligible published announcements |
| `GET` | `/api/v1/students/me/announcements/:id` | Get announcement details |

### Administrative Announcements (`/api/v1/admin/announcements/*`)

| Method | Endpoint | Purpose |
|---|---|---|
| `POST` | `/api/v1/admin/announcements` | Create draft announcement |
| `PUT` | `/api/v1/admin/announcements/:id` | Update announcement |
| `POST` | `/api/v1/admin/announcements/:id/publish` | Publish announcement |
| `POST` | `/api/v1/admin/announcements/:id/cancel` | Cancel announcement |
| `GET` | `/api/v1/admin/announcements` | List all announcements |

---

## 2. Delivery, Security & Privacy Controls

- **Idempotency:** `idempotencyKey` prevents duplicate in-app/push/email dispatches.
- **Retry & Dead-Lettering:** Failed push deliveries retry up to 3 times (`DEAD_LETTER` on exhaustion); rejected tokens are marked `INVALID` without deleting the in-app notification.
- **Token & Preview Privacy:** Raw `deviceToken` is never returned in API responses; lock-screen `SECURITY` push previews use generic text.
- **Pending Live Verification:** Applying `0017_edu023_notifications_announcements.sql` against live Supabase/PostgreSQL and configuring production FCM/APNs/SES providers remain pending.
