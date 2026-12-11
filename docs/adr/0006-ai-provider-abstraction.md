# ADR-0006: AI Provider Abstraction

- **Status:** Proposed
- **Date:** 2026-12-09
- **Sprint:** EDU-002

## Context
The platform requires 8 AI services (AI Teacher, Math Solver, Science Assistant, Question Generator, Answer Evaluator, Voice Assistant, Learning Advisor, Study Planner) while remaining independent of any single AI vendor.

## Decision
1. Isolate all AI orchestration in `services/ai-engine` (Python / FastAPI), accessed from NestJS exclusively through an internal `ai-gateway` adapter.
2. Implement a **provider-independent Model Router** supporting swappable LLM, embedding, and speech-to-text providers.
3. Enforce **PII scrubbing**, **age-appropriate safety guardrails**, **symbolic math verification** (e.g., SymPy) for the Math Solver, and **per-user/tier token & cost metering** before dispatching external model calls.

## Consequences
- **Positive:** Prevents vendor lock-in, protects student privacy, improves math accuracy, and centralizes AI cost control.
- **Negative:** Adds an internal network hop between NestJS and FastAPI, mitigated by private VPC networking and streaming responses.
