# EDU-WEB-034 — Root Cause: Courses Page Could Not Load

Date: 2026-12-15. Investigation used read-only requests. Nothing in production was changed.

## 1. Result

**Confirmed defect:** the web app's built-in API address points at a deployment that no longer exists. Any web build on Vercel without its own `API_URL` setting fails with your message.

**The production site is not failing now.** `online-global-education-web.vercel.app/courses` loaded correctly in three browser runs, showing the empty catalogue. **I have not seen which address you got the error on.** It fits a preview deployment, or a new Vercel project or environment without `API_URL`. Please tell me the address if it was the production one.

## 2. Failing request

| | |
|---|---|
| Browser request | `GET /api/v1/courses/catalogue?status=PUBLISHED&page=1&limit=12` |
| Forwarded to (no `API_URL`) | `https://api-brown-seven-35.vercel.app` |
| Response | `404`, `text/plain`, header `x-vercel-error: DEPLOYMENT_NOT_FOUND` |
| Body | `The deployment could not be found on Vercel. DEPLOYMENT_NOT_FOUND` |
| Screen | "Could not load this. The service could not be reached right now. Please try again later." |

The subjects, levels and tutors requests fail the same way.

**Reproduced** by building the web app with `VERCEL=1` and no `API_URL`, the configuration of such a deployment.

## 3. Why

`apps/web/src/lib/apiUrl.ts` supplies the address when `API_URL` is unset. `next.config.ts` fixes it into the build. The app shows "could not be reached" for a 404 or 5xx that does not carry the API's own error format, which is what Vercel returned.

## 4. Ruled out on production

| Suspect | Finding |
|---|---|
| Backend down or database | `/health` and the catalogue answered 200 |
| Wrong endpoint or response shape | The page calls `/courses/catalogue` and reads the response correctly |
| Authentication | The endpoint is public; visitors load it |
| CORS | Not involved: the browser calls its own origin, which forwards |
| Timeout | Responses took about 2 seconds (limit 15) |

Backend logs: I have no access to Vercel logs, so intermittent production failures cannot be excluded.

## 5. A second defect, not yet triggered

The catalogue query loaded every lesson column, including `created_by`. The database allows it to be empty but the data model does not, so **one published course with one such lesson would make the whole list return 500**. Reproduced on a throwaway database. It would show a different message ("The service is unavailable right now").

## 6. Also found

- The production catalogue has **no published courses**, so an empty page is correct there.
- The education level filter in your brief is **not on production**. It exists in unreleased local work (EDU-WEB-029). Production has subject and difficulty filters.
