# ADR-0007: Video Provider Abstraction

- **Status:** Proposed
- **Date:** 2026-12-09
- **Sprint:** EDU-002

## Context
Live 1-to-1 and group classes require low-latency audio/video, whiteboarding, attendance tracking, and recording without burdening the core NestJS backend with media processing.

## Decision
1. Offload all real-time WebRTC/media transport to a managed video provider behind `IVideoProviderAdapter` in the `live-classes` module.
2. Keep scheduling, access control, enrollment checks, attendance records, and S3 recording archival owned by the platform.
3. Defer specific vendor selection (e.g., LiveKit, Agora, Zoom SDK, AWS Chime) to a dedicated procurement/benchmark decision without impacting core domain logic.

## Consequences
- **Positive:** Protects core backend scalability and allows switching or multi-region routing of video providers later.
- **Negative:** Advanced provider-specific features (e.g., custom breakout room behaviors) must be mapped cleanly through adapter capabilities.
