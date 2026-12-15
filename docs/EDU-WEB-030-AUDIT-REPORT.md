# EDU-WEB-030 — Audit Report

Audit before changes, 2026-12-14.

## Where Live Classes appeared

| Portal | Before |
|---|---|
| Student | No sidebar entry; `/student/live-classes` redirected to `/student/classes` |
| Tutor | No entry and no page |
| Admin | No entry; `/admin/live-classes` redirected to `/admin/classes` |
| Parent | Sidebar entry and a short "not available" placeholder |
| Settings | "Live classes" as a learning-format preference and as a notification category |
| Dashboards | No card labelled live classes; class cards show scheduled classes |

## Does live-session functionality exist?

| Capability | State |
|---|---|
| Built-in virtual classroom, video, recording, attendance | **None** |
| Scheduling, booking, rescheduling, cancelling, history | Exists and is deployed (EDU-WEB-025); needs migration `0033` |
| Meeting link from the tutor's own tool, with a Join button shortly before the start | Exists and is deployed (EDU-WEB-025) |

No feature-availability configuration exists. The sidebar has a `soon` flag that disables an entry.

## Scope decision

"Live Classes" is treated as the built-in virtual classroom. Scheduled classes are a complete, working workflow, so they are **not** removed or disabled, including their Join button when a tutor has added a meeting link. If Live Classes should also cover scheduled classes, that is a further change.
