# EDU-WEB-039: About page and brand story, implementation

The work is local only. Nothing is committed, pushed or deployed, and there are no backend, database or configuration changes. No new dependencies were added.

## Files

| File | Change |
|---|---|
| `apps/web/src/app/(public)/about/page.tsx` | Rewritten. Holds the nine sections, the metadata and the content. Server component. |
| `apps/web/src/components/about.tsx` | New client components: `Reveal` (scroll reveal) and `LearningJourney` (the interactive four stages). |
| `apps/web/src/components/about-art.tsx` | New SVG illustrations: `ConnectedGlobe` (reusable), `HeroArt` and `IdeaArt`. |
| `apps/web/src/app/globals.css` | New `[data-reveal]` transition rules, inside `@media (prefers-reduced-motion: no-preference)`. |
| `apps/web/e2e/about.spec.ts` | New browser tests (11). |

Reused without change: the public layout (header, mobile menu, footer), `buttonClass`, `cx`, the theme colours and lucide icons.

## Sections

The page has one H1. Each section is a `<section>` with an H2, and card titles are H3.

| Section | Design |
|---|---|
| **A. Hero** | Eyebrow line "Online Global Education — Redefining How the World Learns". H1 "Education Without Boundaries. *Learning Without Limits.*" (the second half in a violet-to-blue gradient). Both supplied paragraphs. CTAs "Explore Our Learning Platform" → `/courses` and "Connect With Us" → `/contact`. The illustration is a connected globe with learner and teacher badges and four chips: Learn, Retain, Apply, Grow. |
| **B. Our Story** | An idea illustration (lit bulb and brain over learning icons), the six supplied paragraphs, then the core philosophy as a pull-quote (`figure` / `blockquote`). |
| **C. Learning Philosophy** | The four pillars as a numbered, connected journey. Choosing a stage (mouse, touch, Enter or Space; `aria-pressed`) highlights it, fills the connecting line up to it, and shows how the platform supports that stage today. On wide screens this appears in a shared panel; on narrow screens it appears under the chosen card. |
| **D. Why We Are Different** | Heading and intro side by side; six principle cards with icons. They are phrased as principles. "Continuous Learning" keeps "where available". |
| **E. A Platform for Everyone** | Four audience cards, each with a colour bar in its portal accent and a CTA link (destinations below). |
| **F. Our Vision** | Full-width navy band with the three supplied paragraphs and a large globe illustration. |
| **G. Our Mission** | Heading beside six numbered mission statements. |
| **H. Our Commitment** | Gradient panel with six commitments, each with a check mark. No accreditation, guarantee or recognition is claimed. |
| **I. Final CTA** | Gradient panel: "Your Learning Journey Deserves a Better Beginning.", the supplied text, "Explore Courses" → `/courses` and "Contact Our Team" → `/contact`. |

**SEO:**
- Title: `About Online Global Education | Redefining How the World Learns` (set as `absolute`, so the site's title template doesn't add a suffix).
- Description: the brief's text.
- Open Graph: title, description and `type: website`.

## Destinations for the calls to action

| Call to action | Route |
|---|---|
| Explore Our Learning Platform, Explore Learning, Explore Courses | `/courses` |
| Become a Tutor, Parent Learning Support | `/register` (role is chosen on the form) |
| Connect With Us, Institutional Enquiries, Contact Our Team | `/contact` |

## Interaction and motion

**Scroll reveal.** Sections below the first screen fade and rise into view once.
- Content already on screen is never hidden, so it doesn't flash when the page loads.
- Content is never hidden when JavaScript is off, IntersectionObserver is missing, or the visitor prefers reduced motion.
- The CSS that hides content only applies under `prefers-reduced-motion: no-preference`.

**Hover effects.** Cards lift slightly on hover, and the CTA arrows nudge. All of these use `motion-safe:`; the globe's pulsing nodes do too.

**No hydration mismatch.** `Reveal` renders the same markup on the server and the client, and changes state only after mounting.

## Accessibility
- **Headings and landmarks:** one H1, logical H2 and H3 order, and every section labelled by its heading.
- **Illustrations:** each has `role="img"` and a descriptive `aria-label`. Decorative icons are `aria-hidden`.
- **Keyboard:** every link and button can be reached with Tab and shows the site's focus outline. The journey stages are real buttons with `aria-pressed`.
- **Live updates:** the journey's desktop panel is `aria-live="polite"`.
- **Touch targets:** at least 44 px tall.
- **Contrast:** text colours are slate-600 or darker on white, and slate-200 or white on navy.

## Limitations
1. **No photography.** There are no photographs: none were supplied and none are invented. The mockup's student photos can be added once licensed images are provided (`next/image` and `apps/web/public` are ready for them).
2. **No Open Graph image.** The project has no `metadataBase` or share image, so none is set.
3. **Tutors and parents land on the general register form.** `/register` has no role parameter, so they choose Tutor or Parent there. A role-preselect link would be a small follow-up change to the register page, which was outside this sprint.
4. **Institutions use the contact page.** There is no institutions page, so "Institutional Enquiries" goes to `/contact`.
5. **Brand name mismatch.** "Online Global Education" (this page) differs from "Global Online Education" (logo, other titles). This needs a decision.
6. **No team or registration section.** There is no team, founder or registration section until verified details are supplied, as the brief asks.
