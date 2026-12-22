# 11 — Responsiveness & Accessibility Review (Student Dashboard)

**Sprint:** `EDU-STUDENT-DASHBOARD-001`  
**Audit Date:** 2026-12-22  

*(Code-level audit + `e2e/dashboard.spec.ts` assertions; live Chrome visual inspection at 360px/768px/1440px was blocked by missing `DevToolsActivePort`.)*

---

## 1. Responsive Breakpoints (`student-dashboard.module.css` & `portal-shell.tsx`)

- **CSS Container Queries (`.stage { container-type: inline-size; }`):**
  - **Mobile (`< 640px`, e.g. `360px` / `390px`):** Single-column grid (`minmax(0, 1fr)`), order: `header` → `illustration` → 6 stacked cards. Sidebar hidden behind mobile drawer (`role="dialog" aria-modal="true"`). Header quick-nav uses `grid-cols-2`.
  - **Tablet (`640px–1079px`, e.g. `768px`):** 2-column grid with `illustration` spanning full width between row 1 (`AcademicProgressCard`, `EnrolledCoursesCard`) and rows 3–4 (`UpcomingClassesCard`, `AssignmentsExamsCard`, `RecentActivityCard`, `AttendanceSummaryCard`). Sidebar collapses to `w-20` icon rail on `md..lg`.
  - **Desktop (`>= 1080px`, e.g. `1280px` / `1440px`):** 3-column radial layout (`1fr 1.15fr 1fr`) with `StudentDashboardHeader` + `StudentIllustration` centered, 3 cards left, 3 cards right, and decorative `.disc` + `.connectors` SVG lines.

## 2. Accessibility Controls Verified in Source

- **Semantic HTML & Landmarks:** `<section aria-label="Welcome">`, `<nav aria-label="Quick navigation">`, `<dl>/<dt>/<dd>` in `AttendanceSummaryCard`, `role="progressbar"` with `aria-valuenow`/`valuemin`/`valuemax` in `Progress`, `role="img"` with full text `aria-label` on `AttendanceSummaryCard` ring.
- **Non-Color Status Indicators:** `AssignmentsExamsCard` urgency badges always include text (`Overdue`, `Due today`, `Due in N days`) and `AlertCircle` icon.
- **Keyboard & Focus:** `focus-visible:outline-2 focus-visible:outline-blue-600`, `min-h-11` / `size-11` (44px) touch targets, `aria-current="page"` on active nav items, `motion-reduce` support, and `aria-hidden focusable="false"` on decorative SVGs.
- **Card Click Pattern (`DashCard`):** Full-card `<Link>` overlay via `::after` with `aria-describedby` hint and `z-10` for inner links—avoids invalid nested `<a>` tags.
