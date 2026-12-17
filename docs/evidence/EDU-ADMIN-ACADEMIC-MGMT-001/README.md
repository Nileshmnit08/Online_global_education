# EDU-ADMIN-ACADEMIC-MGMT-001 — Audit, API Inventory & Evidence

## 1. Existing Architecture Audit

- **Database (`services/api/prisma/schema.prisma`)**: Existing models reused with zero schema changes: `AcademicCalendar`, `AcademicYear`, `AcademicTerm`, `AcademicCalendarEvent`, `Curriculum`, `EducationSystem`, `EducationPathway`, `EducationLevel`, `Grade`, `Subject`, `AcademicSubjectMapping`, `Course`.
- **Backend Endpoints Reused**:
  - Public Read (`AcademicController` & `CalendarController`, `@Controller('api/v1/academic')`): `GET /calendars`, `GET /calendars/:id`, `GET /years/:id/terms`, `GET /events`, `GET /curricula`, `GET /subjects`, `GET /courses`.
  - Admin Write (`AdminAcademicController` & `AdminCalendarController`, `@Controller('api/v1/admin/academic')`, `@RequirePermissions('academic.manage' | 'academic.publish')`): `POST /calendars/:id/years`, `PUT /years/:id`, `POST /years/:id/terms`, `POST /curricula`, `PATCH /curricula/:id/publish`.
- **Documented Gaps (Not Fabricated)**:
  - `Institution` model does not exist in `schema.prisma` (shared dependency with `EDU-ADMIN-REPORTS-INSTITUTION-001`).
  - No separate `AcademicProgramme` table exists (`EducationSystem` / `EducationPathway` / `Curriculum` represent academic structure).

## 2. Test & Build Evidence

- Web type-check (`npm.cmd run typecheck`): **PASS**
- Web full unit suite (`npm.cmd test`): **PASS**
- Web build (`npm.cmd run build`): **PASS** (verified on completion)
- 40-cycle live browser memory profiling & production screenshots: **NOT TESTED** (not deployed; no authenticated browser session).
