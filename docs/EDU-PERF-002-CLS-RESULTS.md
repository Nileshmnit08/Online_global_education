# EDU-PERF-002 — Cumulative Layout Shift

**Result: PASS.** Both reported pages are below 0.1 — in fact below 0.02 — on desktop and mobile, over 10 fresh-browser runs each.

Method: real Microsoft Edge (Playwright, `channel: msedge`), production build (`next build` + `next start`), local API and database, a **fresh browser context per run**, login, a 6.5 s pause (login rate-limit window), then a hard load of the page and 1.5 s of observation after `networkidle`. CLS is the sum of `layout-shift` entries without recent input (`hadRecentInput = false`). Script: `cls2.js`; data: `cls-baseline.json` (5 runs), `cls-after1.json` (5 runs), `cls-final.json` (10 runs).

| Page | Viewport | Baseline median / max | Final median / max | Target |
|---|---|---:|---:|---|
| `/tutor/profile/edit` | desktop 1366×900 | **0.2152** / 0.2152 | **0** / 0 | < 0.1 |
| `/tutor/profile/edit` | mobile 390×844 | **0.2297** / 0.2297 | **0** / 0 | < 0.1 |
| `/student/dashboard` | desktop 1366×900 | 0.0583 / **0.1791** | **0.0037** / 0.0154 | < 0.1 |
| `/student/dashboard` | mobile 390×844 | 0.0421 / 0.0421 | **0.0001** / 0.0001 | < 0.1 |

Final desktop dashboard runs: 0.0037 ×7, 0.0154 ×3 (the ideal target 0.05 is also met). Baseline desktop dashboard runs: 0.0275 · 0.0576 · 0.0583 · 0.1628 · 0.1791 — the reported 0.149 corresponds to the runs where a late block arrives after first paint.

## Causes (from the shifting elements recorded per run) and fixes

**Tutor profile edit (0.22).** The page showed loading placeholders per section, and each section then swapped for its real content (or disappeared) at its own time. The recorded shifts are two events: 0.054 at ≈ 170 ms (a section shrinks 206 → 181 px while the content below it moves ≈ 170 px) and 0.161 at ≈ 216 ms (a section of 181 px collapses to nothing and everything beneath it jumps up).
*Fix* (`components/tutor/account/edit.tsx`): `EditProfile` now returns **one** `LoadingState` with `min-h-[70vh]` until both `account` and `profile` have data (or an error), then renders the whole form at once. The form renders once, in its final geometry; a failed load shows the error immediately instead of after the skeleton.

**Student dashboard (0.06–0.18, bimodal).** Three late arrivals each moved the content below them:
1. the "Level · Pathway" line under the greeting appeared after `/students/me/dashboard` answered (+16 px);
2. the stat cards' secondary note line ("n of m lessons", "next class …") appeared when their data arrived (+17 px each);
3. sections below grew by ≈ 33 px as those rows loaded.

*Fix*: `StudentWelcome` — the context `<p>` has `min-h-4`; `ui.tsx` `StatCard` — a `reserveNote` prop renders the note slot at `min-h-[17px]` even while empty, set on the "overall progress" and "upcoming classes" cards (`StudentOverviewCards.tsx`). The remaining 0.0154 (3 of 10 desktop runs) is a ≈ 16 px shrink of one block (215 → 199 px) that moves the quick-links row up once the last section settles; it is well under the target and left alone rather than reserving more fixed heights that could clip content in other languages.

## Caveats

* Local DB and local network: data arrives within a few hundred ms, so first paint and data are close together. On a slower link the same late arrivals would happen at different moments (not measured here); the size of each shift depends on which blocks land before first paint. The fixes remove the dependency (reserved space, single render), so they should hold on slower links; this was not re-measured under network throttling.
* 10 runs per page/viewport, one machine. Desktop and mobile only; no tablet.
* Lighthouse was not run.
