# EDU-WEB-038: Contact page and WhatsApp integration, implementation

The work is local only. Nothing is committed, pushed or deployed, and there are no backend, database or configuration changes.

## Files

| File | Change |
|---|---|
| `apps/web/src/app/(public)/contact/page.tsx` | Rewritten. The placeholder is replaced by the full page and its SEO metadata. |
| `apps/web/src/components/contact.tsx` | New client components: `WhatsAppLink`, `FloatingWhatsApp`, `EnquiryForm`, the hand-off panel and `Faq`. |
| `apps/web/src/lib/whatsapp.ts` | New. Holds the number, categories, validation schema, text cleaning, message builder, preset messages and URL builder. |
| `apps/web/src/lib/validation.ts` | One line changed: `MOBILE` is now exported so it can be reused. |
| `apps/web/tests/whatsapp.test.ts` | New unit tests (9). |
| `apps/web/e2e/contact.spec.ts` | New browser tests (14). |

There are no new dependencies. Existing uncommitted work was left untouched.

## Page structure

The page has exactly one H1.

| Section | Contents |
|---|---|
| **Hero** | The H1 "We’re Here to Help You Learn and Grow.", the supporting text, "Chat with Us on WhatsApp" (opens WhatsApp) and "Send an Enquiry" (jumps to the form). |
| **How we can help** | Three cards: WhatsApp Support (number and "Start WhatsApp Chat"), Course Enquiries ("Send an Enquiry") and Tutor & Teaching Enquiries ("Contact Support"). Each opens WhatsApp with a matching opening message. |
| **Send an enquiry** | Three short steps and the form: Full name\*, Enquiry category\* (the 6 categories in the brief), Email (optional), WhatsApp/mobile (optional), Subject\*, Message\* with a character counter, and the "Send Enquiry via WhatsApp" button. |
| **Frequently asked questions** | An accordion of 6 questions, one open at a time. Each question is a button with `aria-expanded`, and its answer region is linked to it with `aria-controls`. |
| **Final CTA** | "Let’s Find the Right Learning Path for You.", the supporting text and "Chat on WhatsApp". |
| **Floating button** | A fixed WhatsApp button in the bottom-right corner. Its label is "Chat with us on WhatsApp (opens in a new tab)". |

**SEO:**
- Title: `Contact Online Global Education | Course & Learning Support`. It is set as `absolute`, so the site's title template doesn't add a suffix.
- Description: the brief's text, unchanged.

## WhatsApp hand-off

**Number.** One constant: `919352276227`, displayed as `+91 93522 76227`. Every link is `https://wa.me/919352276227`, optionally with `?text=<encodeURIComponent(message)>`.

**Validation (zod).** Errors appear next to each field, and what the visitor typed is kept when validation fails.
- Required fields are checked after trimming.
- Fields have length limits: name 100, subject 150, message 1500 characters.
- Email and mobile are checked only if filled in.
- The category must be one of the six.

**Message format.** This is the brief's format. Email and Mobile lines are left out when those fields are empty:

```
Hello Online Global Education Team,

I would like to make an enquiry.

Name: …
Email: …
Mobile: …
Category: …
Subject: …

Message:
…

Please guide me further.
```

**Safety.**
- **Clean text:** Windows and old Mac line breaks are converted to `\n`. Control characters and invisible direction-override characters are removed, and long runs of blank lines are shortened.
- **Encoding:** text is encoded with `encodeURIComponent`, so characters like `&`, `#`, `?`, quotes and `<>` cannot break the URL.
- **No HTML injection:** the page renders text only through React; `dangerouslySetInnerHTML` is not used.
- **Nothing sent or logged:** form data never leaves the browser except inside the WhatsApp link the visitor opens. Nothing is logged.

**After submit.**
- `window.open(url, '_blank', 'noopener,noreferrer')` runs directly from the click, so pop-up blockers allow it. On phones, wa.me hands the link to the WhatsApp app.
- A hand-off panel then appears and takes focus. It is announced to screen readers (`role="status"`). It says:
  - **"Your message is ready in WhatsApp"**
  - "It has not been sent yet: press Send in WhatsApp to send it."
- Nowhere does the page say a message was sent.

**Fallback.** The panel always shows the number, so it works even when WhatsApp did not open. It also offers:
- **Open WhatsApp again;**
- **Copy message**, which uses the clipboard and confirms "Message copied";
- if the browser blocks the clipboard, the message is shown in a read-only box, already selected, for copying by hand.

## Accessibility
- Every WhatsApp link says it opens in a new tab, and each accessible name contains its visible text.
- Touch targets are at least 44 px tall.
- Focus outlines are the site's existing `:focus-visible` style.
- The FAQ works with the keyboard (Enter or Space).
- Invalid fields are marked with `aria-invalid`, and each error is linked to its field.
- Hover motion only runs when `prefers-reduced-motion` allows it.

## Limitations and open items
1. **WhatsApp delivery cannot be confirmed.** wa.me gives a website no way to know whether the visitor pressed Send. The page says so honestly and does not claim success.
2. **The hand-off needs WhatsApp.** The visitor needs WhatsApp installed (on a phone) or WhatsApp Web reachable (on desktop). Otherwise, the number and the copy fallback are what remain.
3. **Brand name mismatch.** The page uses "Online Global Education" as the brief asks. The site logo and other titles say "Global Online Education". This needs a decision.
4. **No other channels.** Email, address and hours are not shown because none is approved. They can be added once supplied.
