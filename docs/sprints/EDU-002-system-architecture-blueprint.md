# MICRO-SPRINT EDU-002 — System Architecture & Technical Blueprint

**Project:** International Online Education Platform  
**Sprint ID:** EDU-002  
**Phase:** Architecture & Foundation  
**Sprint Status:** IN REVIEW – Deliverables Drafted  
**Dependency:** [EDU-001 — Master Product Requirements & Architecture Baseline](./EDU-001-master-prd-architecture-baseline.md)

---

## 1. Sprint Objective

Create an implementation-ready system architecture defining how all platform applications, backend modules, databases, AI services, and external providers communicate.

The architecture supports:
- Multiple education verticals (School Education Grades 1–12 & Professional Education).
- Multiple countries and curricula (India initially; USA, UK, Canada, Australia, and international markets).
- Multiple user roles (Student, Parent, Tutor, Institution Admin/Teacher, Academic Editor, Support, Platform Admin).
- Thousands of concurrent learners, with a clear horizontal scaling path.
- Live and recorded education.
- AI-powered learning.
- International payments.
- Future institutional and enterprise deployments.

---

## 2. High-Level Architecture (5 Layers)

```mermaid
flowchart TB
    subgraph L1["Layer 1 — Applications"]
        A1["Student Mobile App (Flutter)"]
        A2["Parent Mobile App (Flutter)"]
        A3["Tutor App (Flutter)"]
        A4["Public Website (Next.js)"]
        A5["Admin Dashboard (Next.js)"]
        A6["Academic CMS (Next.js)"]
        A7["Institution Portal (Next.js - R3)"]
    end

    subgraph L2["Layer 2 — API & Identity"]
        GW["API Gateway / WAF / CloudFront"]
        AUTH["Authentication & Session Mgmt"]
        RBAC["Role & Resource Access (RBAC/ABAC)"]
        VAL["Request Validation & Rate Limiting"]
    end

    subgraph L3["Layer 3 — Business Modules (NestJS Modular Monolith)"]
        M_CORE["Identity, Users, Students, Parents, Tutors"]
        M_ACAD["Academics, Curricula, Courses, Enrollments, Learning, Content"]
        M_LIVE["Live Classes, Assignments, Question Bank, Examinations, Assessments"]
        M_COMM["Payments, Subscriptions, Notifications, Analytics, Support, Administration"]
        AI_ORCH["AI Orchestration Gateway"]
    end

    subgraph L4["Layer 4 — Data & Infrastructure"]
        PG[("PostgreSQL Primary (12 Logical Domains)")]
        RED[("Redis (Cache, Sessions, Pub/Sub)")]
        S3[("AWS S3 + CloudFront CDN")]
        QUEUE["Background Job Queue (BullMQ / SQS)"]
        OBS["Centralised Logging & Monitoring"]
        AI_SVC["AI Service Layer (Python / FastAPI)"]
    end

    subgraph L5["Layer 5 — External Integrations"]
        EXT_VID["Video / WebRTC Provider"]
        EXT_AI["AI Model Providers (LLM / Embeddings)"]
        EXT_PAY["Payment Gateways (Razorpay / Stripe)"]
        EXT_MSG["Email / SMS / Push (FCM, APNs)"]
        EXT_STT["Speech-to-Text Services"]
    end

    L1 --> GW --> AUTH --> RBAC --> VAL --> L3
    L3 --> PG
    L3 --> RED
    L3 --> S3
    L3 --> QUEUE
    L3 --> OBS
    AI_ORCH --> AI_SVC
    M_LIVE --> EXT_VID
    AI_SVC --> EXT_AI
    AI_SVC --> EXT_STT
    M_COMM --> EXT_PAY
    M_COMM --> EXT_MSG
```

### Layer Breakdown

| Layer | Components |
|---|---|
| **Layer 1 — Applications** | Student Mobile App (Flutter), Parent Mobile App (Flutter), Tutor App (Flutter), Public Website (Next.js), Admin Dashboard (Next.js), Academic CMS (Next.js), Institution Portal (Next.js – R3) |
| **Layer 2 — API and Identity** | API Gateway / Backend API, Authentication, Session Management, Role & Permission Management, Request Validation, Rate Limiting |
| **Layer 3 — Business Modules** | User, Student, Parent, Tutor, Academic, Curriculum, Course, Enrollment, Learning, Live Class, Content, Assignment, Question Bank, Examination, Assessment, AI Learning Engine, Payment, Subscription, Notification, Analytics, Support, Administration |
| **Layer 4 — Data and Infrastructure** | PostgreSQL (primary relational DB), Redis (caching & temporary data), AWS S3 (documents, recordings, media), CloudFront (CDN), Background Job Queue, Search infrastructure (future), Centralised logging & monitoring |
| **Layer 5 — External Integrations** | Video conferencing provider, AI model providers, Payment gateway, Email provider, SMS provider, Push notification services, Speech-to-text services |

---

## 3. Application Architecture Diagram

```mermaid
flowchart LR
    subgraph Mobile["Mobile Apps (Flutter - iOS & Android)"]
        MS["Student App"]
        MP["Parent App"]
        MT["Tutor App"]
    end

    subgraph Web["Web Applications (Next.js / React)"]
        WP["Public Website"]
        WA["Admin Dashboard"]
        WC["Academic CMS"]
        WI["Institution Portal (R3)"]
    end

    subgraph Edge["Edge & API Layer"]
        CF["CloudFront CDN + AWS WAF"]
        REST["REST API (/api/v1)"]
        WS["WebSocket Gateway (/ws)"]
    end

    MS & MP & MT --> CF
    WP & WA & WC & WI --> CF
    CF --> REST
    CF --> WS
```

All 7 applications share a common identity system, unified REST/WebSocket contracts, and centralized S3/CloudFront media delivery.

---

## 4. Backend Module Architecture

The core backend is a **NestJS Modular Monolith** with strict module boundaries:
- Each module owns its business logic, service interfaces, data tables, DTOs/API contracts, unit/integration tests, and documented dependencies.
- **No module may directly query or mutate another module's tables.**
- Cross-module communication uses **public service interfaces** (synchronous) or **domain events** (asynchronous).

### Recommended Backend Structure (`services/core-api/`)

```text
src/
├── common/                 # Shared guards, decorators, filters, interceptors, base DTOs
├── config/                 # Typed environment & feature configuration
├── infrastructure/         # Logger, metrics, cache, queue, storage, health checks
├── modules/
│   ├── identity/           # Auth, OIDC/JWT, sessions, OAuth, parental consent
│   ├── users/              # Core user accounts, profiles, preferences
│   ├── students/           # Student profiles, guardian links, academic state
│   ├── parents/            # Parent/guardian profiles, linked students
│   ├── tutors/             # Tutor profiles, verification, availability, payouts
│   ├── academics/          # Verticals, countries, education systems, global concepts, versions
│   ├── curricula/          # Curricula, grades/levels, subjects, chapters, topics, subtopics, LOs
│   ├── courses/            # Courses, batches, syllabus mapping
│   ├── enrollments/        # Student enrollments, batch assignments, institutional seats
│   ├── learning/           # Learning paths, lesson progress, study sessions
│   ├── live-classes/       # Scheduling, room tokens, attendance, recordings
│   ├── content/            # Media assets, lessons, S3 upload/signing, transcoding state
│   ├── assignments/        # Assignments, submissions, rubrics, grading
│   ├── question-bank/      # Questions, options, tags, difficulty, concept mapping
│   ├── examinations/       # Exam definitions, attempts, proctoring events, schedules
│   ├── assessments/        # Scoring engine, evaluation, results, transcripts
│   ├── payments/           # Payment intents, transactions, refunds, invoices, webhooks
│   ├── subscriptions/      # Plans, subscriptions, entitlements, coupons
│   ├── notifications/      # Email, SMS, push, in-app templates & delivery logs
│   ├── analytics/          # Event aggregation, student/tutor/institution reports
│   ├── support/            # Support tickets, SLA tracking, messages
│   └── administration/     # Country/currency configs, feature flags, audit logs
├── events/                 # Domain event bus & event definitions
├── integrations/           # Provider adapters (AI, Video, Payment, Email, SMS, Push)
├── database/               # PostgreSQL connection, migrations, seeds
└── main.ts                 # Application bootstrap
```

### Module Communication Diagram

```mermaid
flowchart TB
    API["REST / WebSocket Controllers"] --> MOD["Module Service Interface"]
    MOD --> REPO["Module Repository (Owned Tables Only)"]
    MOD --> BUS["Internal Domain Event Bus"]
    BUS --> HANDLER["Subscribed Module Event Handlers"]
    MOD --> QUEUE["Background Job Queue (BullMQ / SQS)"]
    MOD --> ADAPTER["Integration Adapter Interface"]
```

---

## 5. Database Domain Architecture

PostgreSQL serves as the primary relational database, organized into **12 logical domains** with strict ownership boundaries:

```mermaid
erDiagram
    IDENTITY_DOMAIN ||--o{ STUDENT_DOMAIN : "user_id"
    IDENTITY_DOMAIN ||--o{ PARENT_DOMAIN : "user_id"
    IDENTITY_DOMAIN ||--o{ TUTOR_DOMAIN : "user_id"
    GEOGRAPHY_DOMAIN ||--o{ ACADEMIC_DOMAIN : "country_id"
    GEOGRAPHY_DOMAIN ||--o{ FINANCE_DOMAIN : "currency_code"
    ACADEMIC_DOMAIN ||--o{ LEARNING_DOMAIN : "curriculum_node_id"
    ACADEMIC_DOMAIN ||--o{ ASSESSMENT_DOMAIN : "learning_objective_id"
    STUDENT_DOMAIN ||--o{ LEARNING_DOMAIN : "student_id"
    STUDENT_DOMAIN ||--o{ LIVE_CLASS_DOMAIN : "student_id"
    STUDENT_DOMAIN ||--o{ ASSESSMENT_DOMAIN : "student_id"
    TUTOR_DOMAIN ||--o{ LIVE_CLASS_DOMAIN : "tutor_id"
    PARENT_DOMAIN ||--o{ STUDENT_DOMAIN : "guardian_link"
    STUDENT_DOMAIN ||--o{ FINANCE_DOMAIN : "payer_or_beneficiary"
    LEARNING_DOMAIN ||--o{ AI_DOMAIN : "context_id"
    ADMINISTRATION_DOMAIN ||--o{ IDENTITY_DOMAIN : "audit_and_config"
```

### Logical Domains & Ownership

| # | Database Domain | Owning Modules | Core Entities |
|---|---|---|---|
| 1 | **Identity Domain** | `identity`, `users` | `users`, `roles`, `permissions`, `user_roles`, `sessions`, `consents`, `oauth_accounts` |
| 2 | **Geography Domain** | `administration`, `academics` | `countries`, `regions`, `currencies`, `languages`, `timezones` |
| 3 | **Academic Domain** | `academics`, `curricula` | `verticals`, `education_systems`, `academic_versions`, `global_concepts`, `curricula`, `grades_levels`, `subjects`, `chapters`, `topics`, `subtopics`, `learning_objectives`, `topic_prerequisites` |
| 4 | **Student Domain** | `students` | `student_profiles`, `guardian_links`, `student_academic_mappings` |
| 5 | **Parent Domain** | `parents` | `parent_profiles`, `parent_preferences` |
| 6 | **Tutor Domain** | `tutors` | `tutor_profiles`, `tutor_verifications`, `tutor_subjects`, `tutor_availability`, `tutor_payout_accounts` |
| 7 | **Learning Domain** | `courses`, `enrollments`, `learning`, `content` | `courses`, `batches`, `enrollments`, `content_assets`, `lessons`, `learning_paths`, `lesson_progress` |
| 8 | **Live Class Domain** | `live-classes` | `live_sessions`, `session_participants`, `attendance_records`, `recordings` |
| 9 | **Assessment Domain** | `assignments`, `question-bank`, `examinations`, `assessments` | `assignments`, `submissions`, `questions`, `question_options`, `exams`, `exam_attempts`, `exam_responses`, `results` |
| 10 | **Finance Domain** | `payments`, `subscriptions` | `plans`, `subscriptions`, `entitlements`, `payment_intents`, `transactions`, `refunds`, `invoices`, `payouts` |
| 11 | **AI Domain** | `ai-engine` (FastAPI) | `ai_conversations`, `ai_messages`, `ai_usage_logs`, `adaptive_states`, `study_plans` |
| 12 | **Administration Domain** | `administration`, `notifications`, `support`, `analytics` | `country_configs`, `feature_flags`, `audit_logs`, `notifications`, `tickets`, `analytics_aggregates` |

### Database Standards
- Consistent UUIDv7 / BigInt primary keys and explicit foreign keys.
- `created_at` and `updated_at` UTC timestamps on all tables.
- Unique constraints for natural keys (e.g., `(country_code, education_system_code)`).
- Explicit transaction management (`UnitOfWork` / query runner) within single-module boundaries.
- Versioned, forward-only database migrations.
- Indexing strategy covering foreign keys, tenant/institution IDs, and query filters.
- Immutable audit history for sensitive operations (IAM, grades, payments, configs).
- Soft deletion (`deleted_at`) only where legally/business permitted; hard anonymization/purge for GDPR/COPPA compliance.
- `institution_id` tenancy column designed into relevant tables prior to institutional onboarding.

---

## 6. AI Integration Architecture

AI runs in a **separately deployable Python / FastAPI service** (`services/ai-engine`), decoupled from the NestJS core backend.

```mermaid
flowchart LR
    CORE["NestJS Core API (AI Gateway)"] -->|"Internal REST / gRPC + Service Auth"| ORCH["FastAPI AI Orchestration Layer"]
    ORCH --> GUARD["Safety, Age-Filter & PII Scrubbing"]
    GUARD --> ROUTER["Provider-Independent Model Router"]
    ROUTER --> LLM1["Primary LLM Provider"]
    ROUTER --> LLM2["Fallback / Specialized LLM"]
    ROUTER --> STT["Speech-to-Text Service"]
    ORCH --> MATH["Symbolic Math Verifier (SymPy / Tooling)"]
    ORCH --> METER["Usage, Token & Cost Tracker"]
    METER --> AIDB[("AI Domain Tables / Redis")]
```

### AI Services
1. **AI Teacher** — Socratic explanations grounded in curriculum learning objectives.
2. **Mathematics Solver** — Step-by-step solving with symbolic/programmatic mathematical verification.
3. **Science Assistant** — Concept explanations, lab/diagram reasoning.
4. **Question Generator** — Curriculum-aligned question drafting for tutors/CMS.
5. **Answer Evaluator** — Rubric-based automated grading assistance for subjective answers.
6. **Voice Assistant** — Speech-to-text + conversational tutoring.
7. **Learning Advisor** — Weak-area diagnostics and remediation recommendations.
8. **Study Planner** — Personalized schedules aligned with exam dates and mastery state.

### AI Governance Requirements
- **Replaceable model providers** via unified adapter interface.
- **Usage & cost tracking** per user, institution, and subscription tier.
- **Safety controls & age-appropriate responses** driven by student grade/age band.
- **Mathematical verification** before returning math solutions.
- **Privacy-preserving logging** (PII redaction prior to external model calls).

---

## 7. Live Learning Integration Architecture

The NestJS backend **never processes raw video/audio streams**. All real-time media flows through a managed WebRTC/video provider behind `IVideoProviderAdapter`.

```mermaid
sequenceDiagram
    participant T as Tutor App
    participant S as Student App
    participant API as NestJS Live-Class Module
    participant VID as Managed Video/WebRTC Provider
    participant S3 as AWS S3

    T->>API: Schedule Live Class
    API->>API: Create live_session & emit LiveClassScheduled
    T->>API: Request Join Token
    API->>VID: Create/Fetch Room + Issue Host Token
    VID-->>API: Room ID & Signed Token
    API-->>T: Session Link + Host Token
    S->>API: Request Join Token (Enrollment Verified)
    API->>VID: Issue Participant Token
    API-->>S: Session Link + Participant Token
    T->>VID: Stream Audio/Video/Whiteboard
    S->>VID: Subscribe Audio/Video/Whiteboard
    VID-->>API: Webhook (Participant Joined/Left, Recording Ready)
    API->>API: Record Attendance & Enqueue Recording Sync
    API->>S3: Store Recording Archive (Signed CloudFront Playback)
```

### Required Capabilities
- One-to-one and group classes.
- Tutor scheduling & calendar conflict checks.
- Time-bound session links and role-scoped access tokens.
- Participant & mute/kick management.
- Recording integration & S3 archival.
- Automated attendance tracking via webhooks + heartbeats.
- Graceful reconnection handling.

---

## 8. Payment Integration Architecture

All commerce flows pass through `IPaymentProviderAdapter` in the `payments` module.

```mermaid
flowchart LR
    APP["Client App (Web / Flutter)"] -->|"1. Initiate Checkout"| PAY["NestJS Payments Module"]
    PAY -->|"2. Select Regional Gateway"| ADAPTER["IPaymentProviderAdapter"]
    ADAPTER -->|"INR"| RZP["Razorpay / Cashfree"]
    ADAPTER -->|"USD/GBP/CAD/AUD"| STR["Stripe"]
    APP -->|"3. Hosted / Tokenised Payment"| RZP & STR
    RZP & STR -->|"4. Signed Webhook"| PAY
    PAY -->|"5. Verify & Record Ledger"| FINDB[("Finance Domain")]
    PAY -->|"6. Emit PaymentSucceeded"| SUB["Subscriptions / Enrollments"]
```

### Responsibilities & Guardrails
- Payment initiation, status verification, idempotent webhook processing, refunds, invoices, multi-currency handling, subscription billing, and reconciliation.
- **Zero raw card data** on platform servers (hosted/tokenized flows only, minimizing PCI DSS scope).
- International availability gated by business entity, country configuration, bank, and provider approval.

---

## 9. Security Architecture

- **Authentication & Authorisation Separation:** Short-lived JWT access tokens + rotating Redis-backed refresh tokens; RBAC + ABAC resource-level guards (`guardian_of`, `enrolled_in`, `institution_id`).
- **Encryption:** TLS 1.3 in transit; KMS-managed AES-256 encryption at rest (RDS, S3, ElastiCache, backups).
- **API Hardening:** Global rate limiting (Redis-backed), strict DTO input validation, CORS allowlists, AWS WAF.
- **Secure File Uploads:** Pre-signed S3 upload URLs with MIME/size constraints and async malware/content scanning.
- **Compliance Controls:**
  - **COPPA / GDPR / DPDP:** Age-gated registration, verifiable parental consent workflows, data export & erasure pipelines.
  - **FERPA:** Strict educational record access controls and institution data isolation.
  - **PCI DSS:** Tokenized payment provider flows only.
  - **OWASP & WCAG 2.2:** ASVS L2 security practices, automated SAST/DAST, accessible UI components.
- **Audit Logging:** Immutable append-only audit log for IAM, grade changes, financial events, and admin actions.

---

## 10. Deployment Architecture (AWS)

```mermaid
flowchart TB
    subgraph Environments["Isolated Environments: Dev | Test | Staging | Production"]
        DNS["Route 53 + CloudFront + AWS WAF"]
        ALB["Application Load Balancer"]
        subgraph VPC["Private VPC Subnets"]
            ECS_API["ECS Fargate: NestJS Core API"]
            ECS_AI["ECS Fargate: FastAPI AI Engine"]
            ECS_WRK["ECS Fargate: Queue Workers"]
            RDS[("Amazon RDS PostgreSQL (Multi-AZ)")]
            REDIS[("Amazon ElastiCache Redis")]
        end
        S3[("Amazon S3 (Media & Recordings)")]
        SEC["AWS Secrets Manager & KMS"]
        MON["CloudWatch / OpenTelemetry / Alerts"]
    end

    DNS --> ALB --> ECS_API
    ECS_API --> ECS_AI
    ECS_API --> RDS & REDIS & S3 & SEC
    ECS_WRK --> RDS & REDIS & S3
    ECS_API & ECS_AI & ECS_WRK --> MON
```

### Deployment Requirements
- **4 Isolated Environments:** Development, Testing, Staging, Production (separate AWS accounts/VPCs and configs).
- **CI/CD Pipeline:** Automated lint, unit/integration tests, security scans, container build, forward-only DB migrations, and blue/green or rolling deployments with automated rollback.
- **Observability:** Centralised structured JSON logs, distributed tracing, metrics dashboards, and PagerDuty/SNS alerts.
- **Backup & Recovery:** Automated RDS daily snapshots + point-in-time recovery (PITR), S3 versioning, tested restore runbooks.

---

## 11. Deliverables Index

All EDU-002 deliverables are maintained in this repository:
1. **High-Level, Application, Backend, Database, AI, Live Learning, Payment, and Deployment Diagrams:** Included in Sections 2–10 above.
2. **Module Dependency Matrix:** [docs/architecture/module-dependency-matrix.md](../architecture/module-dependency-matrix.md)
3. **Technical Standards Document:** [docs/architecture/technical-standards.md](../architecture/technical-standards.md)
4. **Architecture Decision Register & 10 ADRs:** [docs/adr/README.md](../adr/README.md)

---

## 12. Testing & Validation Checklist

- [ ] Application-to-backend REST & WebSocket contracts validated via OpenAPI/AsyncAPI.
- [ ] Module boundaries enforced via ESLint/dependency-cruiser rules (no cross-module DB access).
- [ ] Authentication, RBAC/ABAC, and parental consent flows verified with integration tests.
- [ ] Database domain ownership reviewed across all 12 domains.
- [ ] AI, Video, and Payment adapter boundaries verified with mock providers.
- [ ] Failure handling, idempotency, and queue retry/DLQ policies reviewed.
- [ ] Dev, Test, Staging, and Production environment isolation validated.
- [ ] Horizontal scaling path reviewed for high-load modules.

---

## 13. Acceptance Criteria (EDU-002)

EDU-002 can be marked complete only when:
1. All application components are mapped.
2. All backend modules are defined.
3. Module dependencies are documented.
4. Database domains are mapped.
5. AI architecture is defined.
6. Live learning architecture is defined.
7. Payment architecture is defined.
8. Security architecture is documented.
9. Deployment architecture is documented.
10. Architecture decisions are reviewed and approved.

**Next Sprint:** EDU-003 — Database Schema Design & Entity Relationship Diagram.
