# UI Mockup Specification — AI-Assisted Course Builder (`EDU-COURSE-001`)

**Route (Prototype):** `/tutor/courses/new` & `/tutor/courses/[courseId]/builder`  
**Design Inspiration:** Split-pane Curriculum Tree + Center Editor + Right-hand AI Assistant Panel (all AI outputs rendered as editable suggestions requiring explicit tutor confirmation).

---

## 1. 7-Step Guided Wizard Architecture

Top stepper bar (`1. Basic Info` → `2. Outcomes` → `3. Curriculum` → `4. Lessons & Resources` → `5. Assessments` → `6. AI Quality Review` → `7. Submit for Approval`), with persistent **Save Draft** indicator (`Saved locally / Draft`) and **Preview** button.

### Step 1 — Basic Information
- Course Title, Subject, Category, Education Level, Interface/Course Language (BCP 47 selector), Description (rich text / markdown), Estimated Duration (hours), Learning Format (`LIVE_ONLINE` | `RECORDED` | `HYBRID` | `ASYNCHRONOUS`).
- Inline AI button: **Generate Course Description** (produces editable draft text with "Apply Suggestion" / "Discard").

### Step 2 — Learning Outcomes
- Dynamic list of Learning Objectives (mapped to `LearningObjective`), Expected Skills tags, Student Prerequisites selector (`CoursePrerequisite`).
- Inline AI button: **Suggest Learning Outcomes**.

### Step 3 — Curriculum & Modules
- Drag/reorderable Module cards (`CourseModule`), Lesson rows (`CourseLesson`) with `lessonType` (`VIDEO`, `READING`, `QUIZ`, `ASSIGNMENT`), `estimatedDurationMinutes`, and `isPreview`.
- Inline AI buttons: **Generate Curriculum** / **Generate Module Structure**.

### Step 4 — Lessons & Resources
- Selected lesson editor: Lesson Description, Content Blocks (`TEXT`, `HEADING`, `VIDEO`, `LINK`), Learning Resources (`LearningResource` upload or external link with virus-scan `CLEAN` badge).
- Inline AI button: **Generate Lesson Outline**.

### Step 5 — Assessments
- Attach Quiz / Assignment / Practice Questions (`Assessment` / `Assignment`) linked to module/course objectives.
- Inline AI button: **Generate Quiz Questions** (draft MCQs shown in editable review cards before saving).

### Step 6 — AI Quality Review (Advisory Only)
- Evaluates `readinessIssues()` + pedagogical checks:
  - Course completeness (title, description ≥ 20 chars, subject, level, ≥ 1 module, ≥ 1 lesson per module, clean resources).
  - Learning objective alignment.
  - Curriculum consistency & duration balance.
  - Missing information checklist & actionable improvement suggestions (`Apply` / `Dismiss`).
- **Explicit Guardrail Banner:** *"AI review is advisory only. Only you can submit this course, and an administrator must approve and publish it before students can see it."*

### Step 7 — Submit for Admin Approval
- Final read-only summary preview (metadata, outcomes, module/lesson count, readiness score, AI review status).
- Tutor confirmation checkbox: *"I confirm this content is original/licensed and ready for academic review."*
- **Submit for Admin Approval** button (`POST /api/v1/content/:versionId/submit-review` with `contentType: 'VERSION'`).

---

## 2. Split-Pane Layout + AI Assistant Panel (Desktop >=1280px)

```text
+---------------------------------------------------------------------------------------------------+
| <- My Courses | Algebra Mastery [Draft v1.0] | Step 3 of 7: Curriculum | [AI Assistant] [Preview] |
+--------------------+---------------------------------------------+--------------------------------+
| CURRICULUM TREE    | CENTER EDITOR                               | AI ASSISTANT (Mock / Advisory) |
|                    |                                             |                                |
| v Mod 1: Basics    | Module 1: Foundations of Equations          | [Sparkles] Course Assistant    |
|   - Intro Video    | [+ Add Lesson]  [Generate Module Structure] | Quick Actions:                 |
|   - Linear Eq.     |                                             | - Generate Course Description  |
|   - Practice Quiz  | 1. Intro to Variables   [15m] [Edit] [Up/Dn]| - Suggest Learning Outcomes    |
| > Mod 2: Quadratics| 2. Solving 1-Step Eq.   [20m] [Edit] [Up/Dn]| - Generate Curriculum          |
|                    | 3. Module 1 Quiz        [10m] [Edit] [Up/Dn]| - Generate Lesson Outline      |
| [+ Add Module]     |                                             | - Generate Quiz Questions      |
|                    |                                             | - Review Course Quality        |
|                    |                                             |                                |
|                    |                                             | Suggested Plan (Editable):     |
|                    |                                             | [Apply to Draft] [Regenerate]  |
+--------------------+---------------------------------------------+--------------------------------+
```

- **Tablet (768px–1024px):** AI Assistant opens as a slide-over drawer.
- **Mobile (375px):** Stepper collapses to `Step 3/7` dropdown; AI Assistant opens as a bottom sheet.
