# EDU-WEB-037 — Root causes

How these were established is in the audit report. "Reproduced" means observed on a throwaway local stack; nothing here was observed by signing in to production.

## Reported symptom → cause

| Reported | Root causes |
|---|---|
| Services too slow | RC1, RC2, RC3 |
| "Service unavailable" | RC2 (pool time-out returned as 500) |
| Profile information not loading reliably | RC1, RC2 |
| Forms failing to submit | RC4 (qualifications, experience), RC2, RC1 |
| Settings not saving or persisting | RC1/RC2 only. Saved values did persist; no persistence defect was found |
| Notification preferences not synchronising | No synchronisation defect found: switches are enforced. The wording claimed e-mail control that does not exist (RC6) |

## RC1 — the API is far from its database (configuration, not fixed)

- API functions answer from `iad1` (US East); the database host in the local `.env` is in `ap-northeast-1` (Tokyo).
- Prisma in pooler mode sends `BEGIN`, `DEALLOCATE ALL`, the statements, then `COMMIT` for each operation. A plain `SELECT` is four or more round trips.
- Signing in the request alone (session, user, roles) costs 8–10 messages before the route does anything.
- Production evidence: the health check (one query) takes about 1.2 s against 0.43 s for a request that never reaches the database.

## RC2 — one connection per instance (configuration, not fixed)

`connection_limit=1`. Concurrent requests queue for the connection and fail after 10 s with `P2024`. Reproduced: two of seven requests of one profile page returned 500; 16 of 21 with three tabs. The browser gave up at 15 s and retried once, adding load.

## RC3 — more work than needed (code, fixed)

- The header badge read the whole inbox, running the notification sync, on every page.
- The profile bundle ran six separate reads; saving the profile ran them again.
- Languages, categories and notification switches were written one row at a time.
- The profile page asked for `/users/me/profile` twice and for learner analytics it did not show.
- A timed-out request was retried; abandoned requests were not cancelled.

## RC4 — foreign keys point at the wrong table (schema, fix written, **not applied to production**)

`0001` created `tutor_qualifications` and `tutor_experience` referencing `tutors(id)`. `0018` re-declared them referencing `tutor_profiles(id)` with `CREATE TABLE IF NOT EXISTS`, which did nothing to the existing tables. Reproduced: `Foreign key constraint violated: tutor_qualifications_tutor_id_fkey`. Fix: migration `0035`.

Whether production has the same keys could not be checked. It will if it was built from these migrations.

## RC5 — other defects (fixed)

| Cause | Effect |
|---|---|
| Countries asked for 300, API allows 100 | 400 on every load of the edit page |
| Delete-then-insert without a transaction (languages, categories) | A failed save could erase the old list |
| No change-password route; reset e-mail goes to a mock sender | Password could not be changed |
| No role restriction on `/tutors/me/*` profile routes | Students and parents could create tutor records for themselves |
| Pool and connection errors mapped to 500 | "An unexpected error occurred" with no diagnostic code |
| Time zones not validated; cleared fields stored as `""` | Bad values accepted |

## RC6 — wording

Account settings said you could choose which messages e-mail you. There is no e-mail channel.

## Not fixed (outside this sprint or needs a decision)

- Rate limits are keyed on the proxy's address, so users can share a bucket (`trust proxy` is not set). Platform-wide.
- Other tables still reference the legacy `tutors` table, including `tutor_reviews`, `tutor_availability`, `courses.tutor_id` and `assignments.tutor_id`. Each needs its own check of which id the code writes. `tutor_reviews` looks like the same defect as RC4 and should be checked next.
- Authentication costs several round trips on every request; it could be folded into one query.
