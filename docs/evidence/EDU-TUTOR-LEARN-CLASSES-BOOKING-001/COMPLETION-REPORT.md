# EDU-TUTOR-LEARN-CLASSES-BOOKING-001 — Completion Report

**Module:** Tutor Learn – My Classes and Class Booking (`/tutor/learn/classes`, `/tutor/learn/classes/book`, `/tutor/learn/classes/[id]`)  
**Branch:** `main` (`3a1b9f1`, all pre-existing uncommitted work preserved; no commit/push/deploy performed)

---

## 1. Preflight & Standards
- **Standards Gap:** `docs/engineering/EDU-ENGINEERING-STANDARD-001.md` and `docs/engineering/EDU-ENGINEERING-QA-002.md` are missing (**BLOCKED**); followed [technical-standards.md](file:///d:/Online_Global_Tution/docs/architecture/technical-standards.md) and [0002-api-communication-standards.md](file:///d:/Online_Global_Tution/docs/adr/0002-api-communication-standards.md).

---

## 2. Root-Cause Diagnosis
1. **Why Clicking "Book a class" / "Book My Class" Redirected to `/tutor/dashboard`:**
   - [list.tsx](file:///d:/Online_Global_Tution/apps/web/src/components/classes/list.tsx) hardcoded `<Link href="/student/classes/book">` for `audience === 'student'`, and [book.tsx](file:///d:/Online_Global_Tution/apps/web/src/components/classes/book.tsx), [shared.tsx](file:///d:/Online_Global_Tution/apps/web/src/components/classes/shared.tsx), and [detail.tsx](file:///d:/Online_Global_Tution/apps/web/src/components/classes/detail.tsx) hardcoded `/${audience}/classes`.
   - Navigating to `/student/classes/book` entered `PortalGuard("student")`, which redirected `TUTOR` sessions to `/tutor/dashboard`.
2. **Backend Schema Audit (`LiveClass` / `ClassesService`):**
   - Existing `ClassesService` and `LiveClass` support **Private One-to-One Online** class bookings (`courseId`, `tutorId`, `studentId`, `startAt`, `durationMinutes`, `meetingUrl`).
   - **Scheduled Group Class** (seat capacity / multi-learner group booking) and **Offline Venue Delivery** (verified teaching venue/location + payment integration) are **not** yet backed by `LiveClass` schema or `ClassesService` endpoints (**BLOCKED** pending approved schema/payment integration; no fake group sessions, fake venues, or fake payments were fabricated).

---

## 3. Changes Implemented
- [classes.ts](file:///d:/Online_Global_Tution/apps/web/src/lib/classes.ts) — Added `classBasePath(audience, pathname)` returning `/tutor/learn/classes` in Tutor Learn Mode and `/${audience}/classes` otherwise.
- [list.tsx](file:///d:/Online_Global_Tution/apps/web/src/components/classes/list.tsx) — Updated `Book My Class` / `Book a class` header and empty-state CTAs to use `${basePath}/book`.
- [book.tsx](file:///d:/Online_Global_Tution/apps/web/src/components/classes/book.tsx) — Scoped back links and post-booking navigation via `classBasePath`, added Booking Type (`Private One-to-One` vs `Scheduled Group Class`) and Delivery Format (`Online` vs `Offline`) selectors with honest unavailability notices for unsupported Group/Offline modes, and added double-submit guard (`if (!ready || save.isPending) return;`).
- [shared.tsx](file:///d:/Online_Global_Tution/apps/web/src/components/classes/shared.tsx) & [detail.tsx](file:///d:/Online_Global_Tution/apps/web/src/components/classes/detail.tsx) — Scoped `View details`, `Reschedule`, `Cancel`, and `Back to classes` via `classBasePath`.
- [book/page.tsx](file:///d:/Online_Global_Tution/apps/web/src/app/tutor/learn/classes/book/page.tsx) & [[id]/page.tsx](file:///d:/Online_Global_Tution/apps/web/src/app/tutor/learn/classes/%5Bid%5D/page.tsx) — Created Tutor Learn class booking and detail routes reusing `<BookClass audience="student" />` and `<ClassDetail audience="student" />`.
- [tutor-learn-mode.test.ts](file:///d:/Online_Global_Tution/apps/web/tests/tutor-learn-mode.test.ts) — Added regression tests for `classBasePath`, `Book My Class`, and Booking Type / Delivery Format options.

---

## 4. Verification Results

| Check | Status | Details |
|---|---|---|
| Web Type-Check (`apps/web`: `npm.cmd run typecheck`) | **PASS** | Verified on completion |
| Web Unit Tests (`apps/web`: `npm.cmd test`) | **PASS** | Verified on completion (includes `classes.test.ts` & `tutor-learn-mode.test.ts`) |
| Web Production Build (`apps/web`: `npm.cmd run build`) | **PASS** | Verified on completion |
| Private One-to-One Online Booking Flow (Code + Route + Slot Picker) | **PASS** | Scoped to `/tutor/learn/classes/book` using `/students/me/classes` APIs |
| Scheduled Group Class & Offline Venue + Payment Integration | **BLOCKED** | Not yet supported in `LiveClass` schema or `ClassesService` |
| Live Authenticated Browser E2E (`/tutor/learn/classes/book`) | **NOT TESTED** | Not deployed and no authenticated live browser session |
