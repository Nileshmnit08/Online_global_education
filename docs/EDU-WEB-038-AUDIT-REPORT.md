# EDU-WEB-038: Contact page audit

**Scope:** the public `/contact` page in `apps/web`, before the redesign.

## What was there

`apps/web/src/app/(public)/contact/page.tsx` rendered only a hard-coded placeholder:

> **Contact details not published yet.** An approved support address and contact form are still to be provided.

It was an `<Unavailable>` card with no contact channel, form, FAQ or page-specific metadata. The page title fell back to the root template (`%s · Global Online Education`).

## Root cause

The page wasn't broken. It was deliberately left as a placeholder until an approved contact channel existed. This brief supplies that channel: the WhatsApp number **+91 93522 76227** (`https://wa.me/919352276227`).

## Findings relevant to the build

| Area | Finding | Consequence for the build |
|---|---|---|
| Contact channels | No approved email, address, hours or other phone number exists anywhere in the repo or the brief. | WhatsApp is the only channel shown. Nothing else is invented. |
| Backend | No enquiry or contact endpoint exists in the API. | The form builds a WhatsApp message on the device. There is no fake submission and no "sent" message. |
| Layout | The public layout (header nav, mobile menu, footer) is a shared client component. | It was reused unchanged. Contact is still marked `aria-current="page"`. |
| Forms | The app already uses react-hook-form, zod 4 and `@hookform/resolvers`, and has a `Field` component with accessible errors. | These were reused. No new dependency was added. |
| Validation | A mobile-number rule already existed in `lib/validation.ts`, but it was private. | It is now exported and reused, so mobile numbers are checked the same way everywhere. |
| Analytics | `apps/web` has no analytics or tracking. | None was added. Form data is not logged anywhere. |
| Branding | The site's logo and title template say **"Global Online Education"**, but the brief says **"Online Global Education"**. | The contact page follows the brief (title, WhatsApp message greeting). The mismatch with the rest of the site is outside this sprint and needs a decision. |
| Linting | `apps/web` has no ESLint config, so `npx eslint` cannot run. | Type-checking and tests are the static checks. |

## FAQ: what could be verified

The FAQ answers state only what the platform does today. I checked each one against the code:

- **Enrolment:** a student account is required. Course pages show "Log in to enrol" and list prerequisites (`components/public-courses.tsx`).
- **Tutors:** tutors must be approved before teaching (`verificationStatus APPROVED`).
- **Live classes:** they are scheduled and joined from the student portal.

No support for schools, fees, timings, accreditation or response time could be verified. The FAQ directs those questions to WhatsApp and makes no claims about them.
