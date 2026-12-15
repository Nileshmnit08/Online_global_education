# EDU-WEB-030 — Implementation Report

**Status: PASS.** Not committed, pushed or deployed. No API, database or data changes.

## Changes

- A shared "Live Classes Are Coming Soon" page for student, tutor, admin and parent, with an icon, status badge, short explanation and responsive layout. It makes no class requests and has no join, booking or creation actions.
- A "Live Classes" sidebar entry marked "Coming soon" in all four portals.
- Where the portal has scheduled classes, the page says they are separate and links to them.
- Learning-format preference now reads "Live classes (coming soon)". The notification category, which controls scheduled-class messages, is now "Classes".

## Files (under `apps/web`)

`src/components/live-classes.tsx` (new), `src/app/{student,tutor,admin}/live-classes/page.tsx`, `src/app/parent/[section]/page.tsx`, `src/lib/{nav,account,tutorAccount}.ts`, `src/components/portal-shell.tsx`, `e2e/live-classes.spec.ts` (new), `e2e/mocked.spec.ts`, `tests/account.test.ts`.

## Test results

| Check | Result |
|---|---|
| Type check and production build | Pass |
| Unit and component tests | 336 passed |
| Browser: `live-classes` (4 portals, desktop and mobile), `mocked`, `tutor-schedule` | 274 passed |
| Rerun of `live-classes` and `mocked` after a sidebar badge tweak | 235 passed |

The new tests check the wording, the badge, that no join, booking or external links exist, no class requests, no console errors and no horizontal overflow. `mocked` covers every sidebar entry and the student learning pages.

## Screenshots

`docs/frontend/screenshots/edu-web-030-{student,tutor,admin}-{desktop,mobile}.png`

## Limitations

- Browser tests used a mocked API; suites against a real database were not rerun, as no API code changed.
- The web app in the working tree also holds uncommitted EDU-WEB-028, 029 and class-history changes. `nav` and these pages do not depend on them, but a release of 030 alone should be built and tested on its own.
