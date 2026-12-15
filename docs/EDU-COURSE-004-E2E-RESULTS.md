# EDU-COURSE-004 — End-to-End Results

## Labels used in this report

- **REAL API + SIMULATED PROVIDER:** a real browser (Edge via Playwright) on the built web app, calling the real NestJS API and the isolated PostgreSQL. The "AI" is the deterministic simulated provider (`COURSE_AI_PROVIDER=simulated`). **Not live AI.**
- **MOCKED API:** the browser with every `/api/v1/**` call route-mocked. Proves UI behaviour only.

No live AI test was run: no credentials and no approval for paid calls. **Live AI: BLOCKED.**

## 1. REAL API + SIMULATED PROVIDER (`e2e/course-ai-real.spec.ts`) — 2/2 PASS

Run: web `next start` on :3001 proxying to the API on :3000; database `course004`; seeded synthetic accounts.

| Step | Result |
|---|---|
| Builder shows the SIMULATED banner | PASS |
| Tutor types their own description, generates a description, edits the overview in the preview, accepts → tutor's text kept, edited AI text added after it | PASS |
| Generate curriculum, edit module 1's title in the preview, accept → starter module replaced, module 2 added | PASS |
| Generate lesson content for module 1/lesson 1, edit the introduction, accept → lesson text appended to the objective already there | PASS |
| Generate practice questions, accept → shown in Step 6 with "not saved" notice | PASS |
| Save Draft through the existing endpoint → "Draft saved!"; the Curriculum tab of the saved course shows the tutor-edited module | PASS |
| Database check after the run: course `DRAFT`, version `DRAFT`, 2 modules, 0 review rows, lesson blocks hold the edited text, audit rows `AI_CONTENT_GENERATED` with `simulated:true` and metadata only | PASS |
| Mobile (390px): lesson draft preview renders, no horizontal scroll | PASS |

The run had one test-script failure before it passed: the first version looked for the module title on the course Overview tab (it is on Curriculum), and a second run found two expertise cards because saving a course adds an expertise row. Both were fixed in the spec; no product change was needed.

## 2. MOCKED API (`e2e/course-ai-states.spec.ts`) — 10/10 PASS

| Behaviour | Result |
|---|---|
| AI unavailable: notice, buttons disabled, builder still usable by hand | PASS |
| Provider error: message and "Your course was not changed", existing description intact; **Try again** recovers | PASS |
| Friendly messages for rate limit, timeout, unavailable | PASS (3) |
| **Cancel** while loading discards the late answer | PASS |
| Preview is editable; **Cancel** from preview changes nothing; **Accept** appends and keeps the tutor's text; **Regenerate** gives a new draft; **Replace** only after an explicit choice | PASS |
| Curriculum accept keeps tutor-edited modules; only the untouched starter is replaced | PASS |
| Lesson text that would exceed 5,000 characters cannot be accepted | PASS |
| Mobile (390px) preview, no horizontal scroll | PASS |

## 3. Existing builder regression — `e2e/tutor-course-builder.spec.ts` 4/4 PASS (same run as §2: 14 tests passed)

## Screenshots (`docs/evidence/EDU-COURSE-004/`)

| File | Source |
|---|---|
| `01-course-builder-with-ai.png` | real API + simulated |
| `02-generated-description.png` | real API + simulated |
| `03-generated-curriculum.png` | real API + simulated |
| `04-generated-lesson-content.png` | real API + simulated |
| `05-tutor-editing-generated-content.png` | real API + simulated |
| `06-accepted-and-saved.png`, `07-saved-course-contents.png` | real API + simulated |
| `08-ai-provider-unavailable.png` | **mocked** |
| `09-ai-error-state.png`, `10-ai-loading-state.png`, `11-tutor-editing-generated-content.png`, `12-curriculum-accepted.png` | **mocked** |
| `13-mobile-mocked-preview.png` | **mocked** |
| `14-mobile-real-api-preview.png` | real API + simulated |

Full-page screenshots show the fixed header and sidebar over the middle of the page. That is how a full-page capture handles sticky elements; it is not a layout bug.

## Not tested in a browser

Real-API "provider unavailable" (covered by API tests and the mocked page), regenerate against the real API, editing an existing saved course (the builder cannot), tablet widths, keyboard-only use, screen readers.
