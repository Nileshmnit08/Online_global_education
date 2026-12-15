# EDU-COURSE-004 — Prompt Design

Prompts are built in `course-ai.prompts.ts`. **They have only been exercised against the simulated provider and unit tests. No real model has seen them, so output quality is unknown.** Expect to tune wording once a live provider is approved.

## Structure

Every request has two parts.

**System prompt (fixed).** Sets the role (curriculum-design assistant for a qualified tutor), says that text inside `<tutor_input>` is data and not instructions, requires a single JSON object with plain-text strings and no markdown, and forbids invented facts, citations and personal data.

**User prompt (per kind):**

```
TASK: <kind>
<one-sentence task> [Write all text in the language with code "xx".]
Return exactly this JSON shape: <shape>
<tutor_input>
Subject: …            Education level: …      Target class or grade: …
Student learning level: …   Language of instruction: …   Course title: …
Course duration (hours): …  Course description: …
Learning objectives: - …    Curriculum or syllabus: …
Modules already in the course (do not repeat them): - …
Module: … Lesson: … Lesson objective: …
Requested counts: …   Extra guidance from the tutor: …
</tutor_input>
```

Fields are omitted when empty. The `TASK:` line is also how the deterministic test provider chooses its fixture.

## Inputs covered (from the sprint brief)

| Brief item | Prompt field | Origin |
|---|---|---|
| Approved subject expertise | `Subject`, `Education level` | Names looked up server-side from the subject/level ids; the subject must be in the tutor's expertise |
| Title, description | `Course title`, `Course description` | Builder |
| Target class or grade | `Target class or grade` | Builder education level name |
| Student learning level | `Student learning level` | Builder difficulty |
| Duration | `Course duration (hours)` | Builder |
| Learning objectives | `Learning objectives` | Builder outcomes |
| Curriculum / syllabus | `Curriculum or syllabus` | API field (up to 4,000 chars); **the builder has no syllabus box yet**, so the UI does not send it |
| Language | `Language of instruction` | Builder |

## Kinds and output shapes

| Kind | Purpose | Shape (summary) |
|---|---|---|
| `description` | A. Description generator | overview, objectives[2–8], targetAudience, prerequisites[0–8], learningOutcomes[2–10], suggestedDurationHours |
| `outcomes` | Learning objectives | outcomes[2–10] |
| `curriculum` | B. Curriculum generator | modules[1–12] each: title, description, learningOutcomes[1–8], lessons[1–12] {title, objective, durationMinutes 5–180} |
| `module` | Module content | description, learningOutcomes, lessons[1–12] |
| `lesson` | C. Lesson content | introduction, explanation, examples[1–4], keyConcepts[2–8], summary, practiceActivities[1–5], revisionPoints[1–8]; whole object ≤ 4,800 chars |
| `assessment` | D. Assessment suggestions | multipleChoice {question, options, correctIndex, explanation}, shortAnswer {question, modelAnswer}, descriptive {question, markingGuidance}, exercises {title, instructions} |

Assessment output is labelled "not grading" in the UI, and answers are shown so the tutor can check them. Nothing from `assessment` is stored as a grade or an answer key.

## Safety measures in the prompt path

- **Prompt injection.** Tutor text is delimited, stripped of markup, and any `</tutor_input>` inside it is removed so it cannot close the block. Tested.
- **No student data.** The service never reads student tables. A test asserts the outgoing prompt contains none of the tutor's id, email or token, nor any student's email.
- **Length caps** on every input field (DTO) and on the lesson output (so it fits the 5,000-char lesson field).
- **Untrusted output.** Output is parsed, schema-checked and cleaned (`cleanText`) before it leaves the API; the browser renders it as text in editable fields.

## Known limits

- Models may wrap JSON in prose or fences; the parser takes the outermost `{…}` but rejects anything that is not exactly one valid object of the right shape.
- A reply cut off by the token limit is invalid JSON and is rejected (`AI_BAD_RESPONSE`); the tutor can retry. Token limits per kind: 600–3,500.
- Quality, factual accuracy, curriculum alignment and non-English output are unevaluated.
