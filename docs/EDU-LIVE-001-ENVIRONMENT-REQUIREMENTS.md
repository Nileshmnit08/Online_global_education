# EDU-LIVE-001 — Environment & Video Provider Requirements

## Current Classroom Mode

- Uses authorized external `meetingUrl` on `ClassSession` (`canJoin`, `joinOpensAt`, `inProgress`, `canComplete`).
- Works immediately without external paid video SDKs.

## Required Configuration for Native In-Platform WebRTC Video/Audio (Future Sprint)

Per `docs/EDU-WEB-033-VIDEO-PROVIDER-COMPARISON.md`, native in-browser video/audio requires:
1. **LiveKit Cloud (or self-hosted LiveKit):** `LIVEKIT_URL`, `LIVEKIT_API_KEY`, `LIVEKIT_API_SECRET` in `services/api/.env` (and Vercel Production env).
2. **Packages:** `livekit-server-sdk` (`services/api`) and `@livekit/components-react` + `livekit-client` (`apps/web`).
3. **Database Migration (requires approval):** `live_sessions` table (`0035_live_sessions.sql` / next migration index) for room SIDs, participant tokens, and attendance timestamps.
