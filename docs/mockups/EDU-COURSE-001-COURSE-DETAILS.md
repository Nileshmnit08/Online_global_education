# UI Mockup Specification — Tutor Course Details & Feedback View (`EDU-COURSE-001`)

**Route:** `/tutor/courses/[courseId]` (`apps/web/src/app/tutor/courses/[courseId]/page.tsx`)

---

## 1. Purpose

Give the tutor a single, unmistakable view of their course's completeness, AI quality findings, admin review feedback, submission history, and next required action.

## 2. Layout Sections

1. **Top Status Banner:**
   - Displays current status badge (`DRAFT`, `AI_REVIEW`, `SUBMITTED`, `CHANGES_REQUESTED`, `APPROVED`, `PUBLISHED`, `REJECTED`, `ARCHIVED`).
   - If `CHANGES_REQUESTED`: prominent amber callout showing the reviewer's exact feedback, timestamp, and **`Open Course Builder to Fix`** CTA.
   - If `APPROVED`: teal callout *"Approved by Academic Review — awaiting Admin publication."*
   - If `PUBLISHED`: emerald callout *"Live in Student Discovery — edits require creating a new draft version."*
2. **Readiness & Completeness Checklist:**
   - Derived from `readinessIssues()`: Title, Description ≥ 20 chars, Subject & Level, ≥ 1 Module, ≥ 1 Lesson per module, Lesson content/resources present, All resources `CLEAN`.
   - Incomplete items link directly to the corresponding step in the Course Builder.
3. **Tabbed Content Summary:**
   - **Overview & Outcomes** (metadata, learning objectives, prerequisites)
   - **Curriculum** (modules, lessons, estimated durations)
   - **Resources** (uploaded files with scan status + external links)
   - **Assessments** (quizzes & assignments)
   - **AI Review Status** (advisory report timestamp & suggestions)
   - **Submission History & Feedback** (immutable timeline of submissions and admin decisions)
