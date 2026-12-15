# EDU-AUTH-003 — Database Connectivity Recovery Report

**Sprint:** EDU-AUTH-003  
**Date:** 2026-12-15

## 1. Database Configuration Audit (`services/api/.env` & `prisma/schema.prisma`)

- **Prisma Datasource (`services/api/prisma/schema.prisma`):**
  - `provider = "postgresql"`
  - `url = env("DATABASE_URL")`
- **`DIRECT_URL`:** Not set (`false`)
- **Pooler Hostname:** `aws-0-ap-northeast-1.pooler.supabase.com`
- **Port:** `6543`
- **Database Username / Supabase Project Reference:** `postgres.jrbuinhzbfobmxaeahlm` (project ref: `jrbuinhzbfobmxaeahlm`)
- **Database Name:** `/postgres`
- **Connection Mode / Query Parameters:** `?pgbouncer=true&connection_limit=1`

## 2. Connectivity Test Results

| Endpoint | Result | Exact Error |
|---|---|---|
| `aws-0-ap-northeast-1.pooler.supabase.com:6543` (PgBouncer) | **FAILED (Auth)** | `Authentication failed against database server at aws-0-ap-northeast-1.pooler.supabase.com, the provided database credentials for postgres are not valid.` |
| `aws-0-ap-northeast-1.pooler.supabase.com:5432` (Session) | **FAILED (Network/Refused)** | `Can't reach database server at aws-0-ap-northeast-1.pooler.supabase.com:5432` |
| Local PostgreSQL `127.0.0.1:5432` | **FAILED (Not running)** | `ECONNREFUSED` |

## 3. Diagnosis & Required Action

- The Supabase transaction pooler (`aws-0-ap-northeast-1.pooler.supabase.com:6543`) is reachable, but the database password in `services/api/.env` is invalid or rotated for project `jrbuinhzbfobmxaeahlm`.
- **Action Required from Project Owner:** Reset or retrieve the current database password in the Supabase Dashboard for project `jrbuinhzbfobmxaeahlm` (**Project Settings → Database → Connection string → Transaction pooler (port 6543)**) and update `DATABASE_URL` in `services/api/.env` (URL-encoding special characters such as `@` as `%40`).
