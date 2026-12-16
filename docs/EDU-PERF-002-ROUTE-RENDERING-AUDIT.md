# EDU-PERF-002 — Route rendering audit (static vs dynamic)

**Finding: every one of the 126 routes is rendered on demand (`ƒ Dynamic`); 0 are static or revalidated. The cause is a single call in the root layout. No route was converted this sprint, deliberately — see the decision.**

Evidence: `next-build-after.txt` (build route table), `route-ttfb.json` (20 samples per route).

## Root cause

`apps/web/src/app/layout.tsx` calls `getLocale()` (`src/i18n/server.ts`), which reads `cookies()` and `headers()` (`Accept-Language`) to pick the interface language and set `<html lang>`. Reading request-scoped data in the root layout opts the **entire tree** into dynamic rendering. Nothing else in the app uses `cookies()`, `headers()`, `searchParams` or a middleware/proxy file, so removing that one dependency would be the only thing standing between public pages and static output.

Response headers confirm it: `Cache-Control: private, no-cache, no-store, max-age=0, must-revalidate`, `Vary: rsc, next-router-state-tree, next-router-prefetch, …`.

## What dynamic rendering costs here

Measured on a local `next start` production build (so: server cost only, no network, no CDN):

| Route (class) | TTFB p50 | TTFB p95 | HTML |
|---|---:|---:|---:|
| `/` (public) | 27 ms | 33 ms | 117 KB |
| `/about` | 27 | 44 | 155 KB |
| `/contact` | 28 | 43 | 86 KB |
| `/courses`, `/tutors` | 16, 19 | 32, 30 | 58, 52 KB |
| `/privacy`, `/terms` | 16, 13 | 23, 25 | 53 KB |
| `/login`, `/register` | 15, 15 | 31, 28 | 56, 59 KB |
| `/student/dashboard` | 14 | 23 | 44 KB |
| `/tutor/dashboard` | 15 | 25 | 40 KB |
| `/admin/dashboard`, `/parent/dashboard` | 12, 13 | 20, 24 | 40 KB |

Dynamic server rendering of these pages costs 12–28 ms median on this machine. It is **not** where the reported slowness lives (that was API/database round trips); the authenticated portals render a shell and fetch their data from the browser, so converting them would change nothing the user can see.

## Classification

| Class | Routes | Why dynamic today | Could caching be safe? | Private-data risk if cached wrongly |
|---|---|---|---|---|
| **Public, mostly static** | `/`, `/about`, `/contact`, `/privacy`, `/terms`, `/courses`, `/tutors`, `/login`, `/register` and other marketing/auth-form pages | Only the root layout's locale lookup | **Yes, after a design change** (locale in the URL or a locale-neutral shell), then `generateStaticParams` + ISR with defined revalidation (`/courses`, `/tutors` list public catalogue data that changes on publish) | None for the page shell today: pages are the same for everyone except language |
| **Authenticated, user-private** | `/student/*`, `/tutor/*`, `/parent/*` (90 routes: 41 student, 47 tutor, 2 parent — the tutor count includes the public `/tutors` directory) | Locale + client-side data fetch with the user's cookie/JWT | **No shared caching.** The shell is identical per role, but any server-side or CDN caching keyed incorrectly could serve one user's HTML to another; the data comes from the API, never in the HTML | High — personal data, progress, notifications |
| **Admin-private** | `/admin/*` (18 routes) | Same | **No** | High — account and academic oversight data |
| **Frequently changing** | inbox, dashboards, live classes, notifications | Client-side fetched data | No (data is fetched client-side with `no-store`-style behaviour; HTML is just a shell) | High |

## Decision

**No route was made static or ISR in this sprint.**

1. The server cost of dynamic rendering is ≈ 15–30 ms; there is nothing measurable to win on the portals.
2. For the public pages the win (CDN-served HTML) is real but depends on changing how language is chosen. Simply removing `cookies()`/`headers()` from the root layout would serve **one language to everyone** and silently break the language switch (`<html lang>` would be wrong for users who picked another language, with an accessibility and SEO cost). That is a product/i18n decision, not a performance tweak.
3. Wrongly caching an authenticated route could leak one user's page shell to another. Nothing here is cached in a shared cache.

## Recommended follow-up (PERF-003, needs a decision)

* Move the language into the URL (`/en/...`, `/hi/...`) for public pages, keep a cookie only for the authenticated portals, give each public route `generateStaticParams` and a `revalidate`, and invalidate on catalogue publish.
* Keep `/student|tutor|parent|admin` dynamic, `private, no-store`, and never behind a shared cache.
* Re-measure with a CDN in front; the benefit is on cold-start/TTFB for first-time visitors and is not visible in a local build.

## Limits

TTFB figures are local-server only (no network, no CDN, no cold start of a serverless function). Vercel's behaviour for dynamic routes (function cold starts) was not measured and could make the public-page conversion more valuable than the local numbers suggest.
