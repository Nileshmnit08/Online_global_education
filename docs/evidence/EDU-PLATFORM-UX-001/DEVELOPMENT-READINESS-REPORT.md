# Development readiness – EDU-PLATFORM-UX-001 (2026-12-22)
**Status: IMPLEMENTATION BLOCKED at the engineering gate.**
Missing mandatory documents: `docs/engineering/EDU-ENGINEERING-STANDARD-001.md`, `docs/engineering/EDU-ENGINEERING-QA-002.md`. The read-only audit was completed as the brief allows; no source, test, database or configuration file was changed. Working tree and all uncommitted work preserved; nothing committed, pushed, deployed or migrated.
Reports 07-09 (performance/memory, test results, implementation) are not produced: there is nothing implemented or measured.
## Findings that shape the sprint
1. Logout waits for a three-statement server round trip before clearing any local state, with a 25 s worst case, no double-click guard, and a suspected refresh-after-logout race (report 01).
2. Settings already exist twice (student, tutor); parent has no settings route of its own; admin "settings" is system administration (report 03).
3. Preferences table exists; theme and font columns do not (migration proposal only, report 05).
4. Dark mode needs a colour-token conversion across the portals: no `dark:` classes and widespread fixed colours (report 04). This is the largest and riskiest item.
## Decisions needed
a) Sprint-specific waiver of the engineering gate (the owner has granted these per sprint before), with the fallback standards `docs/architecture/technical-standards.md` and ADR-0002.
b) Scope split: Part A (logout) is small and can ship alone; Part B should likely be phased: (1) shared settings page and provider, font size, reduced motion, density, (2) dark theme conversion portal by portal.
c) Theme/font persistence: approve the additive migration proposal, or browser-only storage for now.
d) Whether the server-side audit-event write may move off the logout critical path.