# EDU-LIVE-001 — Root Cause Report

**Date:** 2026-12-15  
**Target Route:** `/tutor/live-classes` (and `/student/live-classes`)

## Confirmed Root Cause

1. **Static Placeholder Component:** Both `apps/web/src/app/tutor/live-classes/page.tsx` and `apps/web/src/app/student/live-classes/page.tsx` rendered `<LiveClassesSoon />` (`apps/web/src/components/live-classes.tsx`), displaying `"Live Classes Are Coming Soon"` with zero API calls.
2. **Navigation Preview Flag:** `apps/web/src/lib/nav.ts` marked the `live-classes` sidebar item with `preview: true` (`"Coming soon"`).
3. **Existing Backend Unused on `/live-classes`:** `TutorClassesController` (`/api/v1/tutors/me/classes`) and `StudentClassesController` (`/api/v1/students/me/classes`) already provide class summaries, listings, details, join eligibility (`canJoin`, `joinOpensAt`, `meetingUrl`), completion (`POST /:id/complete`), cancellation, and rescheduling, but were only wired to `/tutor/classes` and `/student/classes`.
4. **In-Platform WebRTC Video/Audio:** No WebRTC SDK (`livekit`, `daily`, `agora`, `twilio`) or `live_sessions` migration exists yet; classrooms launch via the authorized `meetingUrl`.
