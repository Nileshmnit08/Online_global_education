# Dashboard Readiness Audit (EDU-DASHBOARD-AUDIT-01)

**Date:** 2026-12-11
**Scope:** audit only. No code changed, no migrations applied, nothing deployed.

## Verdict

**There is no working web dashboard.** The repository holds 49 React components and 20 Flutter source files, but no application that renders them. No dashboard page can be opened, so none counts as implemented.

The API behind them is much further along. Its biggest blocker is that **registration fails with HTTP 500**, so no user can sign up.

## 1. Frontend architecture

| Item | Finding |
|---|---|
| Web applications (React or Next.js) | None. `apps/public-web`, `apps/admin-web` and `apps/academic-cms` contain only `src/components` |
| Runnable entry points | None: no `package.json`, `index.html`, framework config or router |
| Styling | Components use Tailwind-style class names; there is no Tailwind config or CSS file |
| Mobile | `student-mobile`, `parent-mobile`, `tutor-mobile`: no `pubspec.yaml`, no `main()`, no HTTP calls found |
| Shared package | `packages/api-client/src/identity-client.ts`; no component imports it |
| Other branches | Only `main` |
| CI ([ci-frontend.yml](../../.github/workflows/ci-frontend.yml)) | Passes without checking anything when there is no root `package.json` |
| [Dockerfile.web](../../infrastructure/docker/Dockerfile.web) | Expects Next.js apps and a pnpm workspace that do not exist |

## 2. Build result

- **Frontend build:** not run. There is nothing to build.
- **Component type-check:** all 49 `.tsx` files and the API client pass `tsc --strict` with 0 errors. This was run from a temporary folder. It shows the code is well typed, not that screens work.

## 3. Screenshots

No dashboard page exists, so there are no dashboard screenshots. The only web page the project serves is the API documentation:

![API documentation page](api-docs.png)

## 4. Navigation, login and role-based routing

- **Login and registration screens:** none, in web or mobile.
- **Routing:** none.
- **Navigation:** one menu component (`AcademicNavigation`, 9 links) pointing to pages that do not exist.
- **Role guards:** `PermissionNavigationGuard` has a route guard, menu filter and role switcher. Nothing uses the guard on a page.
- **API access control (checked):** a student receives 403 on the three admin endpoints tried.
- **Tokens:** components receive a token as a prop. Nothing obtains, stores or refreshes it.

## 5. API integration

| Check | Result |
|---|---|
| Components that call the API | 27 of 49 (80 calls) |
| Components that only display what a parent passes in | 22 of 49. No parent exists |
| Calls whose route exists | All 80, including dynamic `approve`/`reject` style actions (checked against 433 routes) |
| Response wrapper `{data, error}` | Components read `.data` |
| Mock or hard-coded business data | None found. Only static menu labels and onboarding step names |

**Integration traps for whoever builds the app**

- Two base URL conventions: 16 components expect the server origin and add `/api/v1`; 11 expect a base that already ends in `/api/v1`.
- Two prop names for the same token: `accessToken` and `authToken`.

## 6. Runtime check of the API

Run against a temporary in-memory copy of the schema (migrations `0001`–`0029`), not Supabase. The copy is not the same PostgreSQL build as Supabase.

**With the code as it is:** `POST /identity/register` returns 500. Assigning the new user's role fails with `type "public.RoleScopeType" does not exist`. The live database has the same type names.

**With the five enum `@@map` lines** (applied to a temporary Prisma client only):

- Register and login succeed for student, parent and tutor accounts.
- Every parameterless `GET` that the components use returned 200, for student (13), parent (2), tutor (4) and admin (8).
- The admin account needed its `SUPER_ADMIN` role inserted by hand. No bootstrap step was found.
- The databases were empty, so lists returned no items. Item field names were **not** verified.
- Forms and actions (`POST`, `PATCH`) were **not** tested here. Known failures are listed in the [0029 review](../database/0029-schema-reconciliation-review.md).

## 7. Missing

**Foundation:** web application, router, layouts, styling setup, login, registration, logout, session refresh, route protection, loading and error pages, frontend tests.

**Dashboards:** no home page or shell for any of admin, student, parent, tutor or institution. The academic CMS has components only. There is no institution portal.

**Features with no API routes either:** payments and billing, live classes and video, AI tutoring, certificates. Some have database tables only.

**Backend defects that will affect screens**

| Defect | Effect |
|---|---|
| Enum names | Registration fails |
| `CHECK` lists reject values the code sends | Resource upload and review submission fail |
| Foreign keys to legacy tables | Assignment submission, exam attempts and tutor qualifications fail |
| `education_systems.vertical_id` | Creating an education system fails |
| 17 separate Prisma clients | Needs the transaction pooler; wasteful |

## 8. Recommended roadmap

| Step | Work | Done when |
|---|---|---|
| 1. Unblock sign-up | Add the five enum `@@map` lines; add an end-to-end test against a real PostgreSQL | Register and login succeed on Supabase |
| 2. Fix write paths | Review and apply the proposed `0030`; decide `vertical_id`; add a first-admin bootstrap | Create and submit flows succeed |
| 3. App shell | One Next.js app in `apps/public-web` with pnpm workspace, Tailwind, login, registration, session refresh and route guards. Unify base URL and token props | A user signs in and lands on a role home page |
| 4. Student dashboard | Wire existing student components into pages | Screenshots with real data |
| 5. Tutor and parent | Same for tutor and parent components | Same |
| 6. Admin and academic CMS | Admin app; add data loading for the presentational components | Admin can run the approval queues |
| 7. Release readiness | Frontend CI that fails when there is no app, browser tests, deployment | CI builds and tests the apps |

The existing tests did not catch the registration failure because they pass without a database.

## Appendix: component inventory

None of these is reachable as a page. "Calls API" means the component loads its own data; "Props only" means something else must supply it.

### Academic CMS (5)

| Component | Data |
|---|---|
| [AcademicDashboard](../../apps/academic-cms/src/components/academic/AcademicDashboard.tsx) | Props only |
| [AcademicEditors](../../apps/academic-cms/src/components/academic/AcademicEditors.tsx) | Props only |
| [AcademicCalendarDashboard](../../apps/academic-cms/src/components/calendar/AcademicCalendarDashboard.tsx) | Props only |
| [CourseStructureBuilder](../../apps/academic-cms/src/components/courses/CourseStructureBuilder.tsx) | Props only |
| [AcademicNavigation](../../apps/academic-cms/src/components/navigation/AcademicNavigation.tsx) | Props only |

### Account (all roles) (5)

| Component | Data |
|---|---|
| [ProfileAndSettingsPage](../../apps/public-web/src/components/profile/ProfileAndSettingsPage.tsx) | Props only |
| [PasswordRecoveryFlow](../../apps/public-web/src/components/recovery/PasswordRecoveryFlow.tsx) | Props only |
| [EmailVerificationScreen](../../apps/public-web/src/components/verification/EmailVerificationScreen.tsx) | Props only |
| [MobileVerificationScreen](../../apps/public-web/src/components/verification/MobileVerificationScreen.tsx) | Props only |
| [VerificationStatusBadge](../../apps/public-web/src/components/verification/VerificationStatusBadge.tsx) | Props only |

### Admin (15)

| Component | Data |
|---|---|
| [AdminAnalyticsDashboard](../../apps/admin-web/src/components/analytics/AdminAnalyticsDashboard.tsx) | Calls API (2) |
| [PermissionMatrix](../../apps/admin-web/src/components/authorization/PermissionMatrix.tsx) | Props only |
| [PermissionNavigationGuard](../../apps/admin-web/src/components/authorization/PermissionNavigationGuard.tsx) | Props only |
| [RoleManagementPage](../../apps/admin-web/src/components/authorization/RoleManagementPage.tsx) | Props only |
| [UserRoleAssignment](../../apps/admin-web/src/components/authorization/UserRoleAssignment.tsx) | Props only |
| [InstitutionEnrolmentDashboard](../../apps/admin-web/src/components/enrolments/InstitutionEnrolmentDashboard.tsx) | Props only |
| [GroupManagementDashboard](../../apps/admin-web/src/components/groups/GroupManagementDashboard.tsx) | Props only |
| [AdminLearningContentConsole](../../apps/admin-web/src/components/learning/AdminLearningContentConsole.tsx) | Calls API (3) |
| [AdminLeaveManagement](../../apps/admin-web/src/components/tutors/AdminLeaveManagement.tsx) | Calls API (2) |
| [AdminModerationQueue](../../apps/admin-web/src/components/tutors/AdminModerationQueue.tsx) | Calls API (3) |
| [AdminReviewModerationQueue](../../apps/admin-web/src/components/tutors/AdminReviewModerationQueue.tsx) | Calls API (2) |
| [AdminTutorPublicationQueue](../../apps/admin-web/src/components/tutors/AdminTutorPublicationQueue.tsx) | Calls API (2) |
| [AdminTutorServicesQueue](../../apps/admin-web/src/components/tutors/AdminTutorServicesQueue.tsx) | Calls API (2) |
| [AdminTutorVerificationConsole](../../apps/admin-web/src/components/tutors/AdminTutorVerificationConsole.tsx) | Calls API (2) |
| [AdminUserManagementPage](../../apps/admin-web/src/components/users/AdminUserManagementPage.tsx) | Props only |

### Parent (2)

| Component | Data |
|---|---|
| [ParentFamilyDashboard](../../apps/public-web/src/components/parents/ParentFamilyDashboard.tsx) | Calls API (5) |
| [ParentMonitoringDashboard](../../apps/public-web/src/components/parents/ParentMonitoringDashboard.tsx) | Calls API (3) |

### Student / public (15)

| Component | Data |
|---|---|
| [StudentAcademicDashboard](../../apps/public-web/src/components/academic/StudentAcademicDashboard.tsx) | Props only |
| [StudentAnalyticsDashboard](../../apps/public-web/src/components/analytics/StudentAnalyticsDashboard.tsx) | Calls API (3) |
| [StudentExaminationPlayer](../../apps/public-web/src/components/assessments/StudentExaminationPlayer.tsx) | Calls API (3) |
| [StudentAssignmentsWorkspace](../../apps/public-web/src/components/assignments/StudentAssignmentsWorkspace.tsx) | Calls API (3) |
| [TutorDiscoveryPortal](../../apps/public-web/src/components/discovery/TutorDiscoveryPortal.tsx) | Calls API (2) |
| [StudentEnrolmentWizard](../../apps/public-web/src/components/enrolments/StudentEnrolmentWizard.tsx) | Props only |
| [MyAcademicGroupsView](../../apps/public-web/src/components/groups/MyAcademicGroupsView.tsx) | Props only |
| [CourseCataloguePage](../../apps/public-web/src/components/learning/CourseCataloguePage.tsx) | Calls API (2) |
| [CourseLearningPlayerPage](../../apps/public-web/src/components/learning/CourseLearningPlayerPage.tsx) | Calls API (5) |
| [StudentLearningDashboard](../../apps/public-web/src/components/learning/StudentLearningDashboard.tsx) | Calls API (1) |
| [TutorReputationAndReviews](../../apps/public-web/src/components/reviews/TutorReputationAndReviews.tsx) | Calls API (2) |
| [StudentLearningDashboard](../../apps/public-web/src/components/student/StudentLearningDashboard.tsx) | Props only |
| [StudentNotificationCentre](../../apps/public-web/src/components/student/StudentNotificationCentre.tsx) | Calls API (4) |
| [StudentOnboardingWizard](../../apps/public-web/src/components/student/StudentOnboardingWizard.tsx) | Props only |
| [StudentStudyPlanner](../../apps/public-web/src/components/student/StudentStudyPlanner.tsx) | Calls API (8) |

### Tutor (7)

| Component | Data |
|---|---|
| [TutorQuestionBankEditor](../../apps/public-web/src/components/assessments/TutorQuestionBankEditor.tsx) | Calls API (1) |
| [TutorAssignmentsConsole](../../apps/public-web/src/components/assignments/TutorAssignmentsConsole.tsx) | Calls API (5) |
| [TutorEnquiryInbox](../../apps/public-web/src/components/communication/TutorEnquiryInbox.tsx) | Calls API (3) |
| [TutorAvailabilityCalendar](../../apps/public-web/src/components/tutors/TutorAvailabilityCalendar.tsx) | Calls API (2) |
| [TutorCourseContentManager](../../apps/public-web/src/components/tutors/TutorCourseContentManager.tsx) | Calls API (4) |
| [TutorOnboardingPortal](../../apps/public-web/src/components/tutors/TutorOnboardingPortal.tsx) | Calls API (3) |
| [TutorServicesDashboard](../../apps/public-web/src/components/tutors/TutorServicesDashboard.tsx) | Calls API (3) |
