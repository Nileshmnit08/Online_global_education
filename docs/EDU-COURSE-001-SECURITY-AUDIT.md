# EDU-COURSE-001 — Security & Authorization Audit

**Date:** 2026-12-15

## Authorization Matrix

| Requirement | Current Implementation | Status | Finding / Gap |
|---|---|---|---|
| **Tutor ownership** | `tutorCourseIds()` (`tutor-course-access.ts`) | **PASS** | Enforces expertise / group assignment on modules, lessons, resources |
| **Tutor cannot approve own course** | `approveContent()` only calls `this.assertAdmin(actor)` | **GAP (Medium)** | Dual-role user (`TUTOR` + `CONTENT_MANAGER`) is not blocked from approving `latest.submittedBy === actor.userId` |
| **Admin review restriction** | `@Roles('ACADEMIC_MANAGER', 'CONTENT_MANAGER', 'PLATFORM_ADMIN', 'SUPER_ADMIN', 'INSTITUTION_ADMIN')` | **PASS** | Students, Tutors, Parents receive `403 Forbidden` |
| **Publish requires prior approval** | `publishCourseVersion()` checks modules/lessons/`CLEAN` scan | **GAP (Medium)** | Does not enforce `version.status === 'APPROVED'` before `PUBLISHED` |
| **Student discovery** | `listCatalogue()` sets `includeUnpublished: isAdmin` | **PASS** | Draft, rejected, and archived courses are hidden from public & students |
| **Student enrolment** | `EnrolmentValidationService.validateCourseRegistration()` | **PASS** | Rejects `course.status !== 'PUBLISHED'` and courses without a published version |
| **Draft access** | `assertCanViewCourseMetadata()` | **PASS** | Restricted to assigned tutor and admins |
| **Audit history** | `ContentAuditLog` + `ContentPublicationReview` | **PASS** | Records `actorUserId`, `actionType`, `entityType`, `entityId`, `details` |

## Required Security Fixes in EDU-COURSE-002

1. Add `if (latest.submittedBy === actor.userId) throw new ForbiddenException('Submitter cannot approve their own submission')` in `approveContent` and `rejectContent`.
2. Enforce `if (version.status !== 'APPROVED') throw new BadRequestException('Course version must be APPROVED before publishing')` in `publishCourseVersion`.
3. When adding tutor course creation (`POST /api/v1/tutor/courses`), force `status: 'DRAFT'` server-side and auto-link `TutorSubjectExpertise` inside the same transaction so the tutor owns only their created draft.
