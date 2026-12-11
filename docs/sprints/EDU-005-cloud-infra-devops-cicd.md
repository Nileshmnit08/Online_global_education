# MICRO-SPRINT EDU-005 — Cloud Infrastructure, DevOps & CI/CD Architecture

**Project:** International Online Education Platform  
**Sprint ID:** EDU-005  
**Phase:** Architecture & Foundation  
**Dependencies:** [EDU-001](./EDU-001-master-prd-architecture-baseline.md), [EDU-002](./EDU-002-system-architecture-blueprint.md), [EDU-003](./EDU-003-database-schema-design.md), [EDU-004](./EDU-004-security-auth-architecture.md)  
**Status:** IN REVIEW – Reproducible IaC, CI/CD & Docs Drafted

---

## 1. Sprint Objective

Design and codify a reproducible, secure, and scalable AWS cloud infrastructure supporting Flutter mobile apps, Next.js web apps, the NestJS modular monolith, Python/FastAPI AI services, PostgreSQL, Redis, S3/CloudFront, and background workers—with full administrative ownership retained by the business owner.

---

## 2. AWS Infrastructure Architecture

```mermaid
flowchart TB
    USR["Students, Parents, Tutors, Admins (Global)"] --> R53["Amazon Route 53 (DNS)"]
    R53 --> CF["Amazon CloudFront (CDN) + AWS WAF"]
    CF -->|"Static / SSR Assets"| S3_PUB["S3 (Web Assets / Signed Media)"]
    CF -->|"API & WebSockets"| ALB["Application Load Balancer (TLS 1.3)"]

    subgraph VPC["AWS VPC (Multi-AZ)"]
        subgraph PUB["Public Subnets"]
            ALB
            NAT["NAT Gateways"]
        end
        subgraph APP["Private App Subnets"]
            ECS_API["ECS Fargate: core-api (NestJS)"]
            ECS_AI["ECS Fargate: ai-engine (FastAPI)"]
            ECS_WRK["ECS Fargate: background-workers"]
            ECS_WEB["ECS Fargate: Next.js Web Apps"]
        end
        subgraph DATA["Isolated Data Subnets (No Public Access)"]
            RDS[("Amazon RDS PostgreSQL (Multi-AZ, KMS)")]
            REDIS[("Amazon ElastiCache Redis (Cluster, TLS)")]
        end
    end

    ALB --> ECS_API & ECS_WEB
    ECS_API --> ECS_AI & RDS & REDIS & SQS["Amazon SQS + DLQ"] & SES["Amazon SES"]
    ECS_WRK --> SQS & RDS & REDIS & S3_PRIV["Amazon S3 (Private Submissions/Recordings)"]
    ECS_API & ECS_AI & ECS_WRK --> SEC["AWS Secrets Manager & KMS"]
    ECS_API & ECS_AI & ECS_WRK --> CW["Amazon CloudWatch (Logs, Metrics, Alarms)"]
```

### AWS Service Mapping

| Requirement | AWS Service | Notes |
|---|---|---|
| Application Hosting | **ECS with Fargate** | Independent scaling policies for `api`, `ai-engine`, `background-workers`, and `web` |
| Primary Database | **Amazon RDS PostgreSQL** | Private subnet, KMS encryption, Multi-AZ (Prod), automated backups + PITR |
| Cache & Ephemeral State | **Amazon ElastiCache Redis** | TLS in transit, auth token, caching, rate limiting, session state |
| File Storage | **Amazon S3** | Private buckets by default, KMS encryption, lifecycle archival rules |
| CDN | **Amazon CloudFront** | Signed URLs/cookies for course videos, PDFs, and recordings |
| DNS | **Amazon Route 53** | Health-checked DNS routing |
| Container Registry | **Amazon ECR** | Immutable image tags + automated vulnerability scanning |
| Secrets | **AWS Secrets Manager** | Automatic rotation support; zero secrets in Git |
| Monitoring | **Amazon CloudWatch** | Centralised JSON logs, latency/error alarms, dashboards |
| Background Processing | **Amazon SQS** (+ DLQ) | Decoupled async jobs with dead-letter queues |
| Email | **Amazon SES** | DKIM/SPF/DMARC verified transactional email |
| Security | **AWS WAF & IAM** | Least-privilege IAM roles, MFA for privileged accounts, WAF OWASP rules |

---

## 3. Environment Architecture (4 Isolated Environments)

| Environment | Purpose | Data & Integration Policy | Scaling & Cost |
|---|---|---|---|
| **Development** | Feature branch testing & local/dev integration | Synthetic seed data only; mock external providers; **zero real student PII** | Minimal single-AZ; scheduled off-hours shutdown |
| **Testing** | Automated CI integration, regression, API & security tests | Ephemeral / resettable test DB; automated test suites | On-demand / CI-triggered |
| **Staging** | Production-like pre-release UAT & migration dry runs | Anonymized/synthetic dataset; sandbox payment/video keys; **zero real student PII** | Scaled-down Multi-AZ mirror |
| **Production** | Live users, real payments, live classes | Real encrypted data; Multi-AZ RDS; PITR backups; strict IAM/MFA | Auto-scaling Fargate + CloudFront |

---

## 4. Monorepo Structure

```text
global-education-platform/
├── apps/
│   ├── student-mobile/         # Flutter (iOS & Android)
│   ├── parent-mobile/          # Flutter (iOS & Android)
│   ├── tutor-mobile/           # Flutter (iOS & Android)
│   ├── public-web/             # Next.js
│   ├── admin-web/              # Next.js
│   └── academic-cms/           # Next.js
├── services/
│   ├── api/                    # NestJS Modular Monolith
│   ├── ai-engine/              # Python / FastAPI
│   └── background-workers/     # Queue Workers
├── packages/
│   ├── shared-types/
│   ├── api-client/
│   ├── design-system/
│   └── validation/
├── infrastructure/
│   ├── terraform/              # Reusable AWS IaC modules + root config
│   ├── docker/                 # Multi-stage Dockerfiles & local compose
│   └── environments/           # dev.tfvars, staging.tfvars, prod.tfvars
├── docs/
│   ├── architecture/
│   ├── database/
│   ├── security/
│   ├── devops/
│   └── sprints/
├── scripts/
└── tests/
```

---

## 5. CI/CD Pipeline Design

```mermaid
flowchart LR
    DEV["Developer Push / PR"] --> CI["GitHub Actions CI"]
    CI -->|"Backend"| BE["Format + Lint + Unit/Int Tests + Audit + Docker Build + Scan"]
    CI -->|"Frontend"| FE["Lint + Typecheck + Unit Tests + Next.js Build"]
    CI -->|"AI Engine"| AI["Ruff + Mypy + Pytest + Contract Tests + Pip-Audit + Docker Build"]
    BE & FE & AI --> ECR["Push Immutable Image to Amazon ECR"]
    ECR --> STG["Auto-Deploy to Staging + DB Migrations + Health Checks"]
    STG --> GATE{"Manual Production Approval Gate"}
    GATE -->|"Approved"| PROD["Deploy to Production + Health Checks (Auto-Rollback on Failure)"]
```

Workflow definitions are codified in `.github/workflows/`:
- [ci-backend.yml](../../.github/workflows/ci-backend.yml)
- [ci-frontend.yml](../../.github/workflows/ci-frontend.yml)
- [ci-ai.yml](../../.github/workflows/ci-ai.yml)
- [deploy.yml](../../.github/workflows/deploy.yml)

---

## 6. Reliability Targets & Cost Management

### Initial Design Objectives (To Be Validated via Load & DR Testing)
- **Monthly Availability Target:** `99.9%`
- **API P95 Latency Target:** `< 500 ms` (ordinary CRUD/read endpoints)
- **RPO (Recovery Point Objective):** `15 minutes` (via RDS automated backups + WAL archiving)
- **RTO (Recovery Time Objective):** `4 hours`

### Cost Management Controls
- AWS Budgets alerts at 50%, 80%, and 100% per environment (`dev`, `staging`, `prod`).
- Scheduled off-hours shutdown for `dev` and `testing` ECS/RDS instances.
- S3 Intelligent-Tiering & Glacier transition after 90 days for archived live-class recordings.
- Per-tier AI token metering and CloudFront cache-hit monitoring.

---

## 7. Deliverables Index

1. **AWS, Environment, Monorepo & CI/CD Blueprint:** Sections 2–6 above.
2. **Terraform IaC:** [infrastructure/terraform/](../../infrastructure/terraform/main.tf) & [infrastructure/environments/](../../infrastructure/environments/dev.tfvars)
3. **Docker & Local Stack:** [infrastructure/docker/docker-compose.yml](../../infrastructure/docker/docker-compose.yml) & Dockerfiles
4. **CI/CD Pipelines:** [.github/workflows/](../../.github/workflows/deploy.yml)
5. **Deployment, DR & Initial Cost Estimate Runbook:** [docs/devops/deployment-and-dr-runbook.md](../devops/deployment-and-dr-runbook.md)

---

## 8. Acceptance Criteria (EDU-005)

1. Cloud architecture is approved.
2. Environment strategy is approved.
3. Repository structure is approved.
4. CI/CD workflows are documented and tested.
5. Infrastructure as Code strategy is established.
6. Database backup strategy is approved.
7. Storage and CDN strategy is approved.
8. Security controls are documented.
9. Monitoring requirements are approved.
10. Disaster recovery strategy is documented.
11. Cost estimate is reviewed.
12. Development deployment is verified.

**Next Sprint:** EDU-006 — Foundation Integration, Architecture Validation & Technical Sign-off.
