# EDU-PERF-004 — Vercel / Database Region Audit (Phase 1)

No environment-variable **values** are reproduced here. Only the non-secret region token of the pooler host was read from the local `services/api/.env`.

## 1. Topology (verified from response headers and repository files)

```
Browser (India) → Vercel edge bom1 (Mumbai)
   → web project rewrite  /api/v1/:path*  (apps/web/next.config.ts)
   → API project  https://online-global-education-api.vercel.app
   → API serverless function in iad1 (Washington DC)   [x-vercel-id: bom1::iad1::…]
   → Supabase pooler (ap-northeast-1, Tokyo, port 6543, pgbouncer=true, connection_limit set)
```

| Component | Region | Source | Confidence |
|---|---|---|---|
| Web edge | `bom1` Mumbai | `x-vercel-id` on production responses | measured |
| API function | `iad1` Washington DC | `x-vercel-id` on production responses; there is **no `vercel.json`** in the repo, so the default region applies unless set in the dashboard | measured / inferred |
| Database pooler | Tokyo (`ap-northeast-1`) | host token in local `services/api/.env`; **assumes local env = production** | **UNVERIFIED** (no Supabase/Vercel dashboard access) |

The function-to-database hop is therefore **US East ↔ Tokyo** (≈ 150–200 ms RTT physically), plus an extra hop edge Mumbai → iad1 for every request.

## 2. Measured production behaviour (public, unauthenticated, read-only; no accounts created)

| Request | Statements | Observed TTFB |
|---|---:|---:|
| Web `/login` (SSR, no DB) | 0 | 0.5–0.8 s |
| API 404 (Nest, no DB) | 0 | 0.39–0.41 s |
| `/api/v1/health` | 1 (`SELECT 1`) | 1.15–1.5 s |
| `/academic/pathways`, `/subjects`, `/levels` | 2 | ≈ 1.95 s |
| `/courses/catalogue` | 9 (some parallel) | ≈ 2.8 s |
| `/discovery/tutors/filters` | 0 | ≈ 0.5 s |

Fit: **≈ 0.40 s fixed + ≈ 0.75 s per sequential DB statement.** One statement should cost ≈ 0.2–0.4 s if the round trip were 150–200 ms, so 0.75 s suggests more than one network round trip per statement (pgbouncer transaction mode + a new TLS/SCRAM connection per invocation, or `connection_limit=1` serialisation). **This breakdown is a hypothesis**; confirming it needs Vercel function logs and Supabase pooler metrics (BLOCKED).

Consequences of the model (upper bound, sequential): a request with ≥ 19 statements exceeds the 15 s client timeout; see ROUTE-AUDIT.

## 3. Cold start, build, logs

| Item | Status |
|---|---|
| Cold start of the Nest function | NOT MEASURED in production (no authenticated production runs; first call to a public endpoint after idle was not isolated from the TLS handshake) |
| Build time | NOT REVIEWED (no Vercel dashboard access; local `next build` ≈ completes, see OPTIMIZATION-RESULTS) |
| Pooling | `pgbouncer=true` + `connection_limit` present in the API's DB URL (token only). Prisma with a pooled URL is the correct pattern for serverless; the limit's exact value is not printed here. |
| Logs | BLOCKED |

## 4. Recommendation (not applied — config change, needs approval)

1. Set the **API project's function region to Tokyo (`hnd1`)**, next to the database: statement round trips become intra-region (≈ ms). Edge Mumbai → `hnd1` is a single ≈ 100–130 ms hop per request, versus the current Mumbai → Washington hop plus 0.75 s per statement. Expected effect is dominant for every statement-heavy endpoint, but **I cannot prove it without trying it**; it must be measured after the change with the same public endpoints (`/health`, `/academic/pathways`, `/courses/catalogue`) and a rollback plan (revert the region).
2. Alternative if the Supabase project can be moved or if a Mumbai (`ap-south-1`) Supabase region exists for the project: put DB and function in `bom1`. Data migration is a much larger decision and is **not recommended inside this sprint**.
3. Keep the web project in `bom1`; do not move it.
4. Independent of region: cut statements (Phase 2), because even at intra-region latency 300–380 statements per page is wasteful.

Required user action: confirm the real Supabase region and the API project's current function region in the dashboards, and approve (or decline) the `hnd1` change. I will provide the exact `vercel.json`/dashboard setting but will not deploy it.
