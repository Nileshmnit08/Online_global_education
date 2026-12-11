# ADR-0011: Application & Backend Stack Selection

- **Status:** Proposed (Pending Phase 1 Sign-Off)
- **Date:** 2026-12-09
- **Sprint:** EDU-006

## Context
The platform requires native-quality iOS/Android apps, SEO-capable public & portal web apps, a strongly typed modular backend, and a dedicated AI runtime.

## Decision
1. **Flutter** for mobile applications (`student-mobile`, `parent-mobile`, `tutor-mobile`) to deliver a single cross-platform iOS/Android codebase with high UI performance.
2. **Next.js / React** for web applications (`public-web`, `admin-web`, `academic-cms`, `institution-portal`) for SSR/SEO, shared React design system, and WCAG 2.2 AA accessibility.
3. **Node.js / NestJS** (TypeScript) for the core backend modular monolith (`services/api`), providing strong dependency injection, module boundaries, OpenAPI generation, and WebSocket support.
4. **Python / FastAPI** for AI services (`services/ai-engine`) to leverage native Python AI/ML, symbolic math (SymPy), and LLM orchestration libraries.

## Consequences
- **Positive:** Shared TypeScript contracts across NestJS and Next.js; unified Dart codebase for iOS/Android; best-in-class Python AI ecosystem.
- **Negative:** Teams must maintain TypeScript, Dart, and Python toolchains in the monorepo, mitigated by standardized Dockerfiles and CI workflows.
