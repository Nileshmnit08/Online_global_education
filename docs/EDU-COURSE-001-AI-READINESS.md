# EDU-COURSE-001 — AI Course Builder Readiness Audit

**Date:** 2026-12-15

## Current State

- **Backend & Frontend AI Modules:** None present (`0` LLM SDKs in `package.json`, no AI service or prompt endpoints).
- **Deterministic Readiness Foundation Already Built:** `course-readiness.ts` (`readinessIssues()`) already validates title, description length (`>= 20`), subject, education level, modules, lessons, content presence, and `scanStatus === 'CLEAN'`.

## Proposed AI Assistant Architecture (Advisory Only)

1. **Capabilities:** Description drafting, learning outcome suggestions, curriculum/module structure, lesson outlines, practice quiz generation, and pre-submission quality review.
2. **Strict Guardrails:**
   - AI outputs are **editable suggestions only**; tutors must explicitly click "Apply to Draft".
   - AI **cannot** submit, approve, or publish courses.
   - Zero student PII or exam answer keys are sent to external AI providers.
   - Provider API keys remain strictly server-side (`services/api` behind a `COURSE_AI_PROVIDER` adapter).
