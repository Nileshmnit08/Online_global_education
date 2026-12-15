# EDU-COURSE-004 — AI Provider Architecture

## Status

| Item | Status |
|---|---|
| Provider abstraction, prompts, validation, authorisation, audit | Implemented and tested |
| Anthropic adapter | Implemented; tested only against a stubbed `fetch`. **Never called a real service.** |
| Live AI generation | **BLOCKED**: no credentials in the repo and no approval to make paid calls |
| Simulated provider | Implemented for tests and local demos; labelled everywhere; refused in production |

## Layout (`services/api/src/modules/course-ai/`)

```
ai-provider.ts            interface CourseAiProvider, AiProviderError, COURSE_AI_PROVIDER token
providers/anthropic.provider.ts   HTTPS adapter (Messages API), no SDK dependency
providers/simulated.provider.ts   deterministic canned JSON; throws if NODE_ENV=production
providers/no.provider.ts          default; always "not configured"
course-ai.prompts.ts      system prompt + per-kind user prompt
course-ai.schemas.ts      response parsing and validation per kind
course-ai.service.ts      authorise -> prompt -> provider -> validate -> audit
course-ai.controller.ts   GET status, POST generate/:kind
course-ai.module.ts       provider factory from environment
dto/course-ai.dto.ts      request validation
```

The service depends only on `CourseAiProvider`. Replacing the vendor means adding one adapter class and one `case` in `createCourseAiProvider`; the builder, controller, prompts and validators do not change.

## Configuration (environment only; see `services/api/.env.example`)

| Variable | Meaning | Default |
|---|---|---|
| `COURSE_AI_PROVIDER` | `none`, `anthropic`, `simulated` | `none` |
| `COURSE_AI_API_KEY` | Provider key. Server only. | empty |
| `COURSE_AI_MODEL` | Model id | `claude-sonnet-5-5` (only used with a key) |
| `COURSE_AI_BASE_URL` | Provider URL | `https://api.anthropic.com` |
| `COURSE_AI_TIMEOUT_MS` | Per-request timeout | `45000` |

`none` is the default: with no configuration the feature reports "not configured" and never invents content.

## Requirements checklist

| Requirement | How it is met |
|---|---|
| Calls originate from the backend | Only `anthropic.provider.ts` uses the network, inside `services/api`. |
| Keys never reach the frontend | Key read from env in the module; the browser only gets `{available, provider, simulated}`. Tests assert the status body has exactly those three keys and that a failing real adapter does not echo its key. |
| Request validation | `GenerateCourseAiDto`: UUIDs, length caps, enums; unknown properties rejected (400). |
| Response validation | Every kind has a parser: shape, counts, string lengths, number ranges, answer index in range, non-empty assessments, lesson total length. |
| Configurable timeouts | `COURSE_AI_TIMEOUT_MS` → `AbortController` → `TIMEOUT` → HTTP 504. |
| Rate limits / outages | 429 → `RATE_LIMITED` → HTTP 429; 5xx, 401, network → `UNAVAILABLE` → 503; unconfigured → 503. |
| Malformed responses | No JSON, truncated JSON, wrong shape, out-of-range → `BAD_RESPONSE` → HTTP 502. Nothing is saved, and nothing is returned to the browser. |
| Markup in output | All strings pass `cleanText` (tags and control characters removed). |
| Logging without secrets | `Logger` lines hold only kind, provider name, outcome code and duration. Audit rows hold kind, provider, subject id, duration, failure code. No prompt, no course text, no key, no student data. |
| Endpoint abuse | 12 requests/minute per route (`@Throttle`). |

## Error contract

| Condition | HTTP | `error.code` |
|---|---|---|
| Not configured | 503 | `AI_NOT_CONFIGURED` |
| Provider unavailable / auth failure | 503 | `AI_UNAVAILABLE` |
| Timeout | 504 | `AI_TIMEOUT` |
| Provider rate limited | 429 | `AI_RATE_LIMITED` |
| Unusable response | 502 | `AI_BAD_RESPONSE` |

## Data flow and what AI can never do

```
Builder state ──POST generate/:kind──▶ authorise (profile, expertise, course ownership)
      ▲                                   └▶ prompt from tutor-entered fields + subject/level names
      │                                      └▶ provider ─▶ parse/validate/clean ─▶ audit row
      └──────────── draft JSON (labelled, nothing saved) ◀──────────┘

Tutor edits in preview ─▶ Accept ─▶ builder state ─▶ existing "Save Draft" ─▶ existing submit ─▶ admin review
```

The module exposes no route that writes course data, changes a status, submits, approves or publishes. The DTO has no field that could carry a status.

## Simulated provider

Used by automated tests and local demos (`COURSE_AI_PROVIDER=simulated`). Responses are fixed JSON keyed by the `TASK:` marker in the prompt; they are not generated. The API returns `simulated: true`, the builder shows a purple "SIMULATED PROVIDER … not live AI" banner and tags previews "(simulated)", and audit rows record `simulated: true`. The constructor throws when `NODE_ENV=production`.
