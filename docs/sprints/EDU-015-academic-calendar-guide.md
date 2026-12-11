# EDU-015 — Academic Calendar, Academic Year, Terms & Scheduling Guide

**Sprint:** EDU-015  
**Module:** `services/api/src/modules/academic/calendar/`  
**Migration:** [0010_edu015_academic_calendars.sql](../../infra/database/migrations/0010_edu015_academic_calendars.sql)

---

## 1. Key Capabilities

- **Configurable Calendars:** Supports School (April–March, Sept–Aug), Professional Cohorts, and Institution-specific calendars with validated IANA timezones.
- **Terms & Overlap Prevention:** Supports `SEMESTER`, `TRIMESTER`, `QUARTER`, and `TERM` with automatic boundary & overlap checks.
- **Timezone & All-Day Events:** Stores `TIMESTAMPTZ` in UTC and renders in user timezone while distinguishing `isAllDay` dates.
- **Visibility & Versioning:** `PRIVATE` and `INSTITUTION` events are excluded from public calendar APIs; publishing creates immutable `academic_calendar_versions`.

---

## 2. REST Endpoints (14 APIs)

| Method | Endpoint | Auth / Permission | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/academic/calendars` | Public | List calendars |
| `POST` | `/api/v1/admin/academic/calendars` | `academic.manage` | Create calendar |
| `GET` | `/api/v1/academic/calendars/:id` | Public | Calendar details, years & versions |
| `POST` | `/api/v1/admin/academic/calendars/:id/years` | `academic.manage` | Create academic year |
| `PUT` | `/api/v1/admin/academic/years/:id` | `academic.manage` | Update academic year |
| `POST` | `/api/v1/admin/academic/years/:id/terms` | `academic.manage` | Create non-overlapping term |
| `GET` | `/api/v1/academic/years/:id/terms` | Public | List terms for academic year |
| `POST` | `/api/v1/admin/academic/events` | `academic.manage` | Create calendar event |
| `PUT` | `/api/v1/admin/academic/events/:id` | `academic.manage` | Update/cancel event |
| `GET` | `/api/v1/academic/events` | Public | List public published events |
| `GET` | `/api/v1/academic/holidays` | Public | List country/regional holidays |
| `POST` | `/api/v1/admin/academic/holidays` | `academic.manage` | Create holiday |
| `POST` | `/api/v1/admin/academic/calendars/:id/publish` | `academic.publish` | Publish calendar version |
| `GET` | `/api/v1/academic/calendar/overview` | Public | Calendar overview |
