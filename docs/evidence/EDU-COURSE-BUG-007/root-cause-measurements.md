# EDU-COURSE-BUG-007 – root-cause measurements

Environment: local throwaway PostgreSQL (embedded), real API, seed tutor with 8 courses (3 modules, 3 lessons each). SQL statements counted from the PostgreSQL statement log (`log_statement=all`, test database only). "Remote DB" rows go through a test-only TCP proxy adding ~60 ms each way per packet, API pool `connection_limit=2`, to imitate a database that is a network hop away (as on a serverless deployment). Numbers are measurements from this machine, not from production.

## Request chain
`/tutor/courses` → `TutorCourseList` / `useTutorCourses` (`hooks/tutor.ts`):
1. `GET /tutors/me/courses` (tutor workspace list)
2. for **each** course: `GET /courses/:id` (catalogue detail) and `GET /analytics/tutors/me/courses/:id`
Create New Course → `/tutor/courses/new` → `GET /tutors/me/courses/options` (one request).
Web client timeout: 15 s per request (`REQUEST_TIMEOUT_MS`), shown as "The server took too long to respond." A timeout is not retried.

## SQL statements per endpoint (8 courses)
| Endpoint | Before | After |
|---|---|---|
| `GET /tutors/me/courses` | **44** (grows ~5 per course) | **16** (constant) |
| `GET /courses/:id` (×8 per page) | 15 | no longer requested by tutor pages |
| `GET /analytics/tutors/me/courses/:id` (×8 per page) | 9–12 | unchanged |
| `GET /tutors/me/courses/options` | 9 | 9 |
| **My Courses page total** | ≈ 236–260 | ≈ 88 |

## Latency, simulated remote database (8 courses)
| Endpoint | Before | After |
|---|---|---|
| `GET /tutors/me/courses` | 3.8 s – 5.4 s | 2.35 s – 3.3 s |
| `GET /courses/:id` | 3.1 s each, ×8 | not requested |
| `GET /tutors/me/courses/options` | 2.4 s | 2.4 s |

## Second defect found on the same path
`GET /tutors/me/courses/options` returned one expertise row per **course the tutor had created** (creating a course stores a linked copy of the expertise row). With 8 courses the builder showed the same subject 8 times, and the payload grew with every course.

## Not reproduced
The tutor's own production failure (authenticated) could not be reproduced: there are no production credentials, and no accounts may be created on the live service. Unauthenticated probes of the deployed API were fast (`/health` ≈ 1.1–2.0 s, `/tutors/me/courses/options` without a token → 401 in ≈ 0.4 s), so the API is reachable; the slow part is authenticated work.
