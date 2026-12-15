# EDU-WEB-041 — Route-by-Route Localization Coverage

**Sprint:** EDU-WEB-041  
**Total App Routes (`apps/web/src/app/**/page.tsx`):** 122

## Coverage Summary by Portal / Area

| Area | Route Count | Shell / Chrome Localized | Page Content Localized | Notes |
|---|---:|---|---|---|
| **Public Website & Auth (`(public)/*`)** | 16 | Yes (100%) | Yes (100% for `en`, `hi`, `es`, `fr`, `de`; partial `ar`, `zh`, `ja`, `pt`, `bn`, `ta`, `ur`) | `/terms` and `/privacy` retain explicit `language.englishOnly` notice |
| **Student Portal (`student/*`)** | 45 | Yes (100% via `PortalShell`, `NAV`, `LanguageSelect`) | Core Dashboard (`StudentWelcome`, `StudentOverviewCards`) + Account Settings (`settings.tsx`); remaining inner views use English fallback / pending page-level extraction | `PortalGuard`, sidebar, header, account menu, notifications badge, and language switcher localized across all 45 routes |
| **Tutor Portal (`tutor/*`)** | 40 | Yes (100% via `PortalShell`, `NAV`, `LanguageSelect`) | Account Settings (`settings.tsx`); tutor inner views pending page-level key extraction | All 40 routes inherit localized shell, navigation, and RTL layout |
| **Admin Portal (`admin/*`)** | 15 | Yes (100% via `PortalShell`, `NAV`, `LanguageSelect`) | Inner admin management tables pending page-level key extraction | All 15 routes inherit localized shell, navigation, and RTL layout |
| **Parent Portal (`parent/*`)** | 2 | Yes (100% via `PortalShell`, `NAV`, `LanguageSelect`) | Inner parent monitoring widgets pending page-level key extraction | Both routes inherit localized shell, navigation, and RTL layout |
| **Shared / Redirects (`dashboard/*`, `no-portal`)** | 4 | Redirects / access guard | Pending | Redirects to role-specific localized portal |

## Honest Coverage Statement

- **Public website, auth, recovery, and portal shell (sidebar, header, navigation, account menu, language selector, settings preferences, student dashboard welcome & overview cards)** are localized through `src/i18n/`.
- **Deep inner portal sub-views** (assignment submission forms, exam attempt runner, tutor evaluation forms, admin course wizard, parent monitoring tables) inherit the localized `PortalShell`, `LanguageSelect`, and `<html dir>` RTL/LTR layout, while their domain-specific body copy remains in English until subsequent per-module key extraction sprints.
