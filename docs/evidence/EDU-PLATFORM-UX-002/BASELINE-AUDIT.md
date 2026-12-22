# EDU-PLATFORM-UX-002 — Baseline Audit

Start: branch `main`, HEAD `547b9f6`. 91 pre-existing dirty entries (list kept outside the repo); all preserved.

| ID | Finding | Reconfirmed on current tree |
|---|---|---|
| L1 | Logout awaited the server before clearing local auth | CONFIRMED (`session.tsx` logout awaited the request, then `applyAuth(null)`) |
| L2 | 25 s request timeout applied to logout | CONFIRMED (`REQUEST_TIMEOUT_MS`) |
| L3 | No repeated-click guard | CONFIRMED |
| L4 | One shared handler (`portal-shell.tsx`) for all four portals; other callers: settings pages, `admin-login.tsx`, `no-portal` page | CONFIRMED |
| L5 | Serial DB work | CONFIRMED by measurement: guard read, BEGIN, UPDATE, COMMIT, INSERT = 5 statements (see PERFORMANCE-REPORT) |
| L6 | API/DB geographic separation, connection limit 1 | NOT RE-MEASURED (infrastructure fact from EDU-PAR-PERF-001; cannot be measured locally) |
| L7 | A 401-triggered refresh could race with logout and restore the session | CONFIRMED by code reading (refresh applied its result unconditionally); now covered by tests |

Baseline measurement: pre-change API build, throwaway PostgreSQL, 8 logouts, 5 statements each, local API time median 24.4 ms.
