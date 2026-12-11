# Deployment, Disaster Recovery & Cost Estimate Runbook

**Sprint:** EDU-005 — Cloud Infrastructure, DevOps & CI/CD Architecture  
**Cloud Provider:** AWS (`ap-south-1` primary for India launch)

---

## 1. Deployment & Rollback Procedures

### Standard Deployment Flow
1. Pull request passes `ci-backend.yml`, `ci-frontend.yml`, and `ci-ai.yml`.
2. Merge to `main` builds immutable container images tagged with Git SHA and pushes to Amazon ECR (scanned on push).
3. `deploy.yml` runs forward-only database migrations in `staging`, updates ECS Fargate task definitions, and verifies `/health/ready`.
4. Production deployment pauses at the **GitHub Environment `production` manual approval gate**.
5. Upon approval, a pre-migration RDS snapshot is taken, migrations run, and ECS performs a rolling deployment with circuit-breaker enabled.

### Rollback Procedure
- **Application Rollback:** ECS Deployment Circuit Breaker automatically rolls back to the previous healthy task definition if `/health/ready` fails. Manual rollback: redeploy previous immutable ECR image tag.
- **Database Rollback:** Because migrations are forward-only (expand-and-contract), code rollbacks remain backward-compatible with the schema. For catastrophic data corruption, restore via RDS Point-in-Time Recovery (PITR).

---

## 2. Disaster Recovery (DR) Plan

| Metric | Target Objective | Mechanism |
|---|---|---|
| **RPO** | **15 minutes** | Amazon RDS automated continuous WAL archiving (PITR) + S3 cross-region replication (for critical compliance/recordings) |
| **RTO** | **4 hours** | Terraform IaC (`infrastructure/terraform/`) to recreate compute/networking + RDS snapshot restore + Route 53 DNS failover |

### Quarterly DR Drill Checklist
1. Restore latest production RDS snapshot into an isolated `dr-test` VPC.
2. Run `0001_schema_validation.sql` integrity checks.
3. Verify ECS containers boot against restored DB using Secrets Manager.
4. Measure and record actual RPO/RTO against the 15m / 4h targets.

---

## 3. Monitoring & Alerting Plan

| Signal | Threshold / Alert Trigger | Destination |
|---|---|---|
| **API Availability (`/health/ready`)** | 2 consecutive failed checks | CloudWatch Alarm → SNS / PagerDuty |
| **API P95 Latency** | > 500 ms for 5 minutes | CloudWatch Alarm → Ops Slack |
| **5xx Error Rate** | > 1% of requests over 5 minutes | CloudWatch Alarm → PagerDuty |
| **RDS CPU / Freeable Memory / Storage** | CPU > 80% or Free Storage < 20% | CloudWatch Alarm → Ops Slack |
| **SQS Dead-Letter Queue (DLQ)** | Messages visible > 0 | CloudWatch Alarm → Ops Slack |
| **Security Events (`HIGH`/`CRITICAL`)** | Any `CRITICAL` security event | CloudWatch Logs Metric Filter → Security Alert |
| **AWS Budgets** | 50%, 80%, 100% of environment budget | Billing Email + Slack |

---

## 4. Initial Monthly Cloud Cost Estimate (USD — Subject to Pre-Production Validation)

| AWS Service | Dev / Test (Monthly) | Staging (Monthly) | Production Launch (Monthly) |
|---|---|---|---|
| **ECS Fargate** (`api`, `ai`, `workers`, `web`) | \$35 (scheduled off-hours) | \$110 | \$380 |
| **Amazon RDS PostgreSQL** | \$18 (`t4g.micro`, Single-AZ) | \$55 (`t4g.small`, Multi-AZ) | \$320 (`r6g.large`, Multi-AZ) |
| **Amazon ElastiCache Redis** | \$15 (`t4g.micro`) | \$30 (`t4g.small`) | \$160 (`r6g.large`, 2-node) |
| **Amazon S3 + CloudFront** | \$5 | \$15 | \$120 (varies by video egress) |
| **ALB, NAT, Route 53, WAF, SQS, SES, Logs** | \$25 | \$70 | \$220 |
| **Estimated Total** | **~\$98 / mo** | **~\$280 / mo** | **~\$1,200 / mo** |

> **Note:** Production video streaming bandwidth (CloudFront) and external AI/WebRTC provider usage scale with active learner hours and must be reviewed alongside unit economics before launch.
