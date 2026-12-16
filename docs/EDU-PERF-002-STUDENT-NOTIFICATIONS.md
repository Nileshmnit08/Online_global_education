# EDU-PERF-002 — Student notifications (`GET /students/me/notifications`)

## Result (simulated remote DB, ≈ 80 ms RTT, `connection_limit=1`)

| | Cold | Warm p50 | Warm p95 | Queries | Payload | Target |
|---|---:|---:|---:|---:|---:|---|
| Baseline, typical student | 5 242 | 2 934 | 3 053 | 28 | 18 KB | < 800 ms |
| Baseline, heavy user (3 000 notices) | 3 195 | 2 968 | 3 073 | 29 | 60 KB | |
| **After, spaced 3 s, N=20** — typical | 609 | **321** | **439** | 3–7 | 18 KB | |
| After, spaced 3 s, N=20 — heavy | 326 | **319** | **408** | 3 | 20 KB | |
| After, back-to-back N=10 — typical | 734 | 298 | **2 436** (one sample) | 3–17 | 18 KB | |
| After, back-to-back N=10 — heavy | 330 | 310 | 1 302 (one sample) | 3–15 | 20 KB | |
| Unread badge `/unread-count`, before → after | 222 → 300 | 206 → 217 | 302 → 221 | 2 | 105 B | unchanged |

**Warm p50: PASS (≈ 0.3 s vs 2.9 s, ≈ 9×). Warm p95 with realistic spacing: PASS (0.41–0.44 s).**

Honest caveats:

1. **Tail when a background refresh collides.** With `connection_limit=1` a request that arrives while the *background* refresh of that person's records (≈ 14 statements) is running queues behind it. In the back-to-back run one sample out of ten landed in that window (2.4 s). The spaced run (requests 3 s apart, several 15 s windows crossed) shows 0.41–0.44 s p95. With a real pool (`connection_limit` > 1) the collision does not queue. This head-of-line effect is inherent to doing background work on a single serialised connection; it is bounded (once per 15 s per person while they keep opening the inbox) and is not hidden here.
2. **First open after an API restart** still waits for the first records look: ≈ 4.5 s in the simulation (the look needs ~14 round trips). Only the first look per person per API instance waits; later looks never block the response. Removing this would need the look itself to shrink (a candidate for PERF-003) or moving it to a scheduled job.

Evidence: `endpoints-baseline-sim.json`, `endpoints-after3-sim.json`, `endpoints-final-sim.json`, `endpoints-final-sim-spaced.json`, `sql-*.json`, `query-plans-new-queries.json`.

## Root causes

1. **28 queries per inbox open.** Every `GET` first ran the full "records → notices" look (reads of announcements, enrolments, assignments, exams, results, certificates, class reminders …) **synchronously**, then 3 queries for the page (list, total, unread). On a 80 ms round trip that is ≈ 2.4 s before the inbox itself is read.
2. **Over-fetching.** The page default was 100 notices (60 KB for a heavy user) and `total` + `unreadCount` were two separate counts.
3. **Web: the badge fetched the whole inbox.** `StudentWelcome` and the tutor dashboard fetched `/students/me/notifications` (all of the above) only to read `unreadCount`; the lightweight `/unread-count` endpoint existed but was not used there.

## Fix

* **One scan for total + unread** — `NotificationsRepository.inboxSummary(userId, filter)`: a single `count(*) filter (...)` over the person's live notices (`recipient_user_id = $1 and archived_at is null and (expires_at is null or expires_at > now())`). Page + summary = **2 queries**, run together.
* **Smaller page** — default `limit` 30 (maximum still 100; the web "load older" already uses `?page=`). Payload 60 KB → 20 KB for the heaviest user.
* **Look at records only when needed** (`notification-sync.service.ts`):
  * the **first** look per person per API instance is awaited, so a student never opens an inbox missing something due;
  * a later look that has gone stale (inbox 15 s, badge 60 s) runs **behind the response** (`void sync`) and shows up on the next request;
  * overlapping looks for the same person share one in-flight look (request de-duplication);
  * before writing, it reads the idempotency keys already filed and returns early if nothing is new, skipping the preference read and the insert.
* **Web** — `StudentWelcome.tsx` and `tutor/dashboard.tsx` read the badge from `/students/me/notifications/unread-count` (2 queries) instead of the full inbox.

## Indexes

None needed. The inbox page query uses `idx_notif_recipient_created`: 30 rows, 16 buffers, 0.12 ms on the 3 000-row heavy user (`query-plans-new-queries.json`). The unread/total summary is a 1.3 ms scan of the user's own 3 000 rows (it is O(user's notices), not O(table)); with several thousand notices per person a partial index `(recipient_user_id) WHERE archived_at IS NULL AND read_at IS NULL` would be worth testing, but no evidence here justified it. The legacy `notifications.user_id` column is not used by the inbox.

## Privacy and correctness

* Every query is scoped by the authenticated `recipient_user_id`; `userId` comes only from the verified JWT, never from the request. No shared cache is introduced: the freshness map is keyed per user in the API process and holds only timestamps, never notification content, and no response caching was added anywhere.
* A behaviour change to note: because a stale refresh runs behind the response, a notice that became due *seconds ago* may appear on the **next** inbox open rather than the current one (at most one 15 s window). The test that previously asserted "a due reminder appears on the very open" was reworded to the first-look case, and a new test covers the stale-then-refresh case.

## Tests

* `notifications.service.spec.ts` — 45 notices: default page 30, total 45, unread 45, second page 15, no duplicates across pages, category filter total, unread count independent of filter, another student sees only their own 3.
* `notification-sync.freshness.spec.ts` — first look awaited; no repeat while fresh; stale look does not block; badge less eager than inbox; overlapping requests share one look.
* `class-notifications.db.spec.ts` — reminder on first look; reminder on the next open after a stale refresh.
* Existing authorisation/privacy specs (`keeps each person's notifications private`, unauthenticated 401, admin-only monitoring) unchanged and passing.
