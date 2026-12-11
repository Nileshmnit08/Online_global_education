# Role & Permission Matrix (RBAC + ABAC)

**Sprint:** EDU-004 — Security, Authentication & Authorisation Architecture  
**Enforcement:** Backend NestJS Guards (`@Roles` + `@RequirePolicy`) & PostgreSQL RLS (never UI-only).

---

## 1. Multi-Role Identity Design

A single `users` record can hold **multiple entries in `user_roles`** (e.g., an individual who is both a `TUTOR` and a `PARENT`, or an `INSTITUTION_ADMIN` who is also a `TEACHER`).
- Access tokens carry the user's active role set and `institution_id` context (if operating inside an institutional workspace).
- A user's effective permissions are the union of their active `roles` scoped by ABAC resource attributes.

---

## 2. Role & Permission Matrix (9 Core Roles)

| Resource / Capability | Student | Parent | Tutor | Teacher | Academic Manager | Institution Admin | Finance Admin | Support Agent | Super Admin |
|---|---|---|---|---|---|---|---|---|---|
| **Own Profile** | Read/Edit | Read/Edit | Read/Edit | Read/Edit | Read/Edit | Read/Edit | Read/Edit | Read/Edit | Manage |
| **Student Records** | Own only | Linked children | Assigned students | Assigned students | Read (Academic) | Own institution | — | Read (Ticket scope) | Manage |
| **Academic Taxonomy & Curricula** | Read published | Read published | Read published | Read published | **Manage** | Read / Configure local | — | Read | Manage |
| **Courses & Content** | Enrolled access | View child's | **Manage assigned** | **Manage assigned** | Approve/Publish | Manage institution | — | Read | Manage |
| **Live Classes** | Join enrolled | View schedule | **Host assigned** | **Host assigned** | Audit | Manage institution | — | View logs | Manage |
| **Assignments** | Submit own | View child's | **Create & Grade** | **Create & Grade** | Audit | View institution | — | — | Manage |
| **Question Bank & Exams** | Attempt enrolled | View child results | Author / Procter | Author / Procter | **Approve & Publish** | Manage institution | — | — | Manage |
| **Results & Analytics** | View own | View linked child | Assigned cohorts | Assigned cohorts | Academic reports | Institution reports | Revenue reports | — | Manage |
| **Payments & Invoices** | Own records | Authorised child | Own payouts | — | — | Institution billing | **Manage & Refund** | View status | Manage |
| **Subscriptions** | Own plan | Child plans | — | — | — | Institution seats | **Manage** | View/Assist | Manage |
| **Users & Roles** | — | — | — | — | — | Manage institution | — | Password reset assist | **Manage** |
| **System Config & Audit Logs** | — | — | — | — | — | Institution settings | Audit financial | — | **Manage** |

---

## 3. ABAC Policy Rules (Resource-Level Checks)

Even when a user's RBAC role permits an action, the ABAC Policy Engine verifies contextual attributes:

1. **`isSelf(user, resource)`:** Student/User can only read/write their own profile, notifications, and AI sessions.
2. **`isVerifiedGuardian(parentUser, studentId)`:**
   - Must have an `ACTIVE` row in `parent_student_relationships`.
   - Viewing/paying requires `status = 'ACTIVE'`; approving minor consent requires `can_approve_consent = true`.
   - Revoking a relationship immediately invalidates guardian access on the next API call.
3. **`isAssignedTutor(tutorUser, courseOrStudentId)`:**
   - Tutor can only access submissions, live class attendance, and progress for courses/batches where they are the assigned `tutor_id`.
4. **`isEnrolledStudent(studentUser, courseId)`:**
   - Student can only access lessons, live class join tokens, assignments, and exams for `ACTIVE` `course_enrollments`.
5. **`isSameInstitution(user, resource.institution_id)`:**
   - Institutional users (`INSTITUTION_ADMIN`, `TEACHER`, institutional `STUDENT`) are strictly scoped to `user.institution_id = resource.institution_id`.
   - Enforced at both the NestJS ABAC Guard and PostgreSQL Row-Level Security (`app.current_institution_id`).

---

## 4. Parent & Guardian Access Policy

- **Multiple Guardians:** A student may have multiple authorized guardians (e.g., mother and father) via `parent_student_relationships`.
- **Verification:** Linking requires explicit verification (invite token + OTP/email verification or institution verification).
- **Consent Control:** Minor accounts (`age < country.digital_consent_age`) remain restricted until a guardian with `can_approve_consent = true` records a `parent_consents` entry.
- **Revocation:** Primary guardians or platform/institution admins (with audit trail) can revoke a guardian link, immediately terminating access to the child's records and payment history.

---

## 5. Institution Isolation Policy

- **Non-Mandatory Tenancy:** B2C students and independent marketplace tutors have `institution_id = NULL` and are unaffected by institutional scoping.
- **Strict Tenant Boundary:** Institution-owned courses, enrollments, live classes, assignments, exams, and reports carry `institution_id`.
- **Branch Scoping:** `institution_members.branch_id` supports branch-level scoping for multi-campus schools when configured in `institution_settings`.
- **Zero Cross-Tenant Leakage:** Platform-wide `SUPER_ADMIN` / `SUPPORT_AGENT` access to institutional data requires explicit `audit_logs` recording with justification.
