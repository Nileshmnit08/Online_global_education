# Phase 2 Implementation Plan (Release 1–3 Roadmap)

**Sprint:** EDU-006 Exit Deliverable  
**Phase 2 Kickoff:** **EDU-007 — Central Identity & Authentication Module: Backend Foundation**

> **Core Rule:** Authentication and access control must be built once as a reusable central service (`services/api/src/modules/identity`) consumed by all 7 applications—never as independent login implementations per app.

---

## Phase 2 — Release 1: Core Education Platform (Foundation & Core Workflows)

| Micro-Sprint | Scope & Primary Deliverables | Dependencies |
|---|---|---|
| **EDU-007** *(Next)* | **Central Identity & Authentication Module:** Monorepo scaffold (`services/api`, `packages/shared-types`, `packages/api-client`), `identity` & `users` modules, Argon2id, JWT + Redis rotating refresh tokens, OTP/email verification, `security_events` & `audit_logs`, OpenAPI spec | EDU-001 – EDU-006 |
| **EDU-008** | **RBAC/ABAC & Profile Modules:** `roles`, `permissions`, `user_roles`, `students`, `parents`, `tutors`, `parent_student_relationships`, `parent_consents` (COPPA/GDPR minor gate) | EDU-007 |
| **EDU-009** | **Geography, Administration & Academic Engine:** `countries`, `currencies`, `languages`, `education_verticals`, `education_systems`, `curricula`, `curriculum_versions`, `education_levels`, `subjects`, `chapters`, `topics`, `subtopics`, `learning_objectives`, `academic_prerequisites` | EDU-007 |
| **EDU-010** | **Content, Course & Learning Modules:** S3 pre-signed upload/CloudFront signed download (`content`), `courses`, `course_modules`, `lessons`, `course_enrollments`, `lesson_progress`, `notifications` | EDU-008, EDU-009 |
| **EDU-011** | **Web Portals & Mobile Foundations (R1 UI):** Shared `design-system` (WCAG 2.2 AA) & `api-client`, `admin-web`, `academic-cms`, `public-web`, and Flutter auth/learning shells (`student-mobile`, `parent-mobile`, `tutor-mobile`) | EDU-007 – EDU-010 |

---

## Phase 3 — Release 2: Intelligent Learning Platform

- **Live Classes & Whiteboard:** `live-classes` module + `IVideoProviderAdapter` + WebSocket gateway + S3 recording archival.
- **Assignments, Question Bank & Examinations:** `assignments`, `question-bank`, `examinations`, `assessments`, timed exam engine, and grading workflows.
- **AI Learning Engine:** `services/ai-engine` (Python/FastAPI) with PII scrubbing, symbolic math verifier, AI Teacher, Math Solver, Question Generator, and Adaptive Learning Advisor.

---

## Phase 4 — Release 3: Commercial & Global Platform

- **Payments & Subscriptions:** `payments`, `subscriptions`, `IPaymentProviderAdapter` (Razorpay + Stripe), immutable `financial_ledger_entries`, invoices, and tutor payouts.
- **Institutional Portal & Tenancy:** `institution-portal` (`web`), bulk onboarding, branch management, and end-to-end PostgreSQL RLS verification.
- **Globalisation & Production Launch:** Multi-country/currency rollout, i18n/l10n, k6 load testing, penetration testing, DR drill, and production go-live.
