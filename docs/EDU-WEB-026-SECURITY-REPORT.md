# EDU-WEB-026 Tutor Courses, Teaching Services: Security Report

Checked on this machine only. This report describes security behaviour; keep it out of the public repository.

## The brief's seven tests

"DB" is `tutor-services.db.spec.ts`; "HTTP" is `tutor-services-seeded.spec.ts` against a running API.

| # | Requirement | How it is enforced | Checked by |
|---|---|---|---|
| 1 | A tutor sees only their own services | Profile found from the session; list filtered by it | DB, HTTP |
| 2 | A tutor sees only their own courses | `tutorCourseIds` for the signed-in user; no course ID is accepted | DB, existing seeded suites |
| 3 | No access to another tutor's services | Every read and write checks ownership | DB (seven operations), HTTP (five) |
| 4 | Changing IDs cannot bypass | No route takes a tutor ID; a foreign course link is refused | DB, HTTP |
| 5 | Unauthenticated blocked | Global JWT guard | API integration (nine routes), HTTP |
| 6 | Students cannot use tutor routes | New role restriction | API integration (nine routes), HTTP |
| 7 | Administrator functions unaffected | Admin service routes unchanged; approval exercised | HTTP, existing admin suites |

## Tightened

- Service routes require a tutor role.
- A service can be linked only to a course the tutor teaches.
- Reactivation cannot approve anything: it needs an approved service.

## Open: needs a decision

**An approved service can be rewritten without review.** `PUT /tutors/me/services/:id` accepts a new title, description and delivery mode for an approved service, which stays approved and public. This predates this sprint and was not changed. The new screen does not offer editing for approved services, but a direct API call still works. The usual fix is to send an edited approved service back to "waiting for approval", which hides it until reviewed.

## Also noted

- A tutor can declare any subject as expertise without proof. Services still need administrator approval, and expertise cannot grant a course.
- Service title and description are free text shown publicly after approval.
