# EDU-WEB-039: About page audit

**Scope:** the public `/about` route in `apps/web`, read before any change.

## The existing page

`apps/web/src/app/(public)/about/page.tsx` had 13 lines: an H1 "About", one sentence, and a visible note: "Placeholder: the organisation’s story, team and registration details have not been supplied yet."

| Problem | Detail |
|---|---|
| No story | There was no purpose, philosophy, vision or mission, and nothing addressed to students, tutors, parents or institutions. |
| Visible placeholder | The visitor was told that content was missing. |
| No calls to action | The page linked nowhere. |
| Weak SEO | The title came from the template ("About · Global Online Education"); the description was the site-wide default; there was no Open Graph data. |
| No visual design | Plain text only. |

## Architecture found

| Area | Finding | Used how |
|---|---|---|
| Layout | `(public)/layout.tsx` provides the header, mobile menu and footer, with `aria-current` on the active link. | Reused unchanged. No new layout. |
| Design system | Tailwind 4 with the `navy-900/800/700` theme colours; `buttonClass`, `cx` and `Card` in `components/ui.tsx`; lucide icons. Portal accents: student blue, tutor violet, parent green, admin amber. | Reused. The audience cards use the matching portal accents. |
| Animation | There is no animation library, and none is needed. | IntersectionObserver plus CSS, used only when `prefers-reduced-motion` allows it. |
| Images | `apps/web/public` has no image assets, and no photography was supplied. | Original SVG and icon illustrations. No stock photos and no invented people. |
| SEO | The root layout sets the `%s · Global Online Education` template. There is no `metadataBase` and no Open Graph setup anywhere. | The title is `absolute`; the page adds Open Graph title, description and type, with no image because none exists. |

## Destinations for the calls to action (existing routes only)

| Call to action | Route | Notes |
|---|---|---|
| Explore Our Learning Platform, Explore Learning, Explore Courses | `/courses` | Public course catalogue. |
| Become a Tutor, Parent Learning Support | `/register` | `/register` cannot pre-select a role, so the visitor picks Tutor or Parent there. |
| Institutional Enquiries, Connect With Us, Contact Our Team | `/contact` | There is no institutions route. The contact page (EDU-WEB-038) has a "School Partnership" enquiry category. |

## Platform capabilities checked before naming them

These are checked in the code. Only these are described as live on the page, in the learning-journey notes.

- **Courses:** organised into modules and lessons with learning objectives (lesson player).
- **Lessons:** video lessons exist and can be revisited in the student portal.
- **Live classes:** scheduled and joined from the portal.
- **Assignments and examinations:** they exist, and tutors evaluate submissions. They are described "where a course includes them".
- **Progress:** each student sees their progress per course (dashboard).
- **Parents:** they link to a child's account and follow their learning with the child's permission.

## Brand facts used, and what was left out

**Used**, as supplied by the brief:
- the platform serves students, tutors, parents and institutions;
- it was founded by engineers and PhD holders;
- its vision is a versatile learning environment for students worldwide;
- its philosophy is understanding, retention and application.

**Left out**, because no verified details exist:
- founder names, photographs and biographies;
- PhD fields and universities;
- founding date, registration details and address;
- accreditations, awards and partnerships;
- student numbers and success statistics.

No placeholder sections were added for any of these.

## Out of scope
- **Brand name.** The site logo, the root title template and the home page say "Global Online Education", while the brief and this page say "Online Global Education". This was raised in EDU-WEB-038 and still needs a decision.
- **Header redesign.** The mockup shows a different header ("For Parents", "For Institutions", a "Contact Us" button). The brief says not to redesign unrelated parts, so the shared header was not changed.
