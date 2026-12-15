# UI Mockup Specification — Admin Course Approval Centre (`EDU-COURSE-001`)

**Routes:** `/admin/courses` (extended with Approval Queue) & `/admin/courses/[courseId]/review`  
**Portal Theme:** Admin (`--accent: #a16207`, `--accent-soft: #fefce8`, Sidebar `#0f1f45`)

---

## 1. Screen A: Approval Dashboard (Sample Presentation Data)

Top KPI strip (`grid-cols-2 lg:grid-cols-5`):
1. **Pending Approvals:** `7` (Amber badge)
2. **Courses Approved (Ready to Publish):** `3` (Teal badge)
3. **Changes Requested:** `4` (Orange badge)
4. **Published Courses:** `24` (Emerald badge)
5. **Rejected Submissions:** `2` (Red badge)

*(All dashboard metrics explicitly labelled `"Sample presentation data"` in the mockup.)*

---

## 2. Screen B: Pending Course Queue

### Toolbar
- Search input (`"Search course title or tutor..."`)
- Filter chips: `Status: Submitted` | `Changes Requested` | `Approved` | `Published` | `Rejected`
- Subject filter, Level filter, Sort (`Oldest submission first` default for SLA fairness).

### Queue Table (Desktop) / Stacked Cards (Mobile)
| Course Title | Tutor | Subject | Level | Submitted | AI Review | Admin Status | Action |
|---|---|---|---|---|---|---|---|
| Quantum Mechanics Primer | Dr. A. Verma | Physics | A-Level | 2026-12-14 | Passed (92%) | `SUBMITTED` | **Review** |
| Academic Essay Writing | R. Sharma | English | High School | 2026-12-13 | Passed (88%) | `SUBMITTED` | **Review** |
| Organic Chemistry Basics | M. Patel | Chemistry | Grade 11 | 2026-12-12 | 1 Warning | `CHANGES_REQUESTED` | **Inspect** |
| Python for Data Literacy | S. Nair | CS | Grade 11–12 | 2026-12-11 | Passed (95%) | `APPROVED` | **Publish** |

---

## 3. Screen C: Course Review Details (`/admin/courses/[courseId]/review`)

Two-column review layout (`2fr` content inspection + `1fr` sticky Admin Decision Panel):

### Left Column (Inspection Tabs)
1. **Overview & Tutor Profile:** Title, description, duration, language, tutor bio, verified qualifications, and teaching history.
2. **Learning Outcomes:** Objectives, skills, prerequisites.
3. **Curriculum, Modules & Lessons:** Expandable tree showing every module, lesson, content block, and attached resource (with virus-scan `CLEAN` status).
4. **Assessments:** Quizzes and assignments.
5. **AI Quality Report:** Advisory completeness score and flagged items.
6. **Submission History:** Chronological audit log (`SUBMITTED` → `CHANGES_REQUESTED` → `RESUBMITTED` → `APPROVED` → `PUBLISHED`).

### Right Column — Sticky Decision & Publication Panel
- **Guardrail notice:** *"Approval and publication are separate steps. Approving records academic sign-off; only explicit Publish makes this course visible to students."*
- **Action 1 — Approve Course (`APPROVED`):** Optional reviewer comment → records `reviewedBy`, `reviewedAt`, and `APPROVE_CONTENT` audit log.
- **Action 2 — Request Changes (`CHANGES_REQUESTED`):** **Required** feedback textarea + checklist of sections needing fixes → returns course to tutor while preserving review history.
- **Action 3 — Reject Course (`REJECTED`):** **Required** rejection reason → archives submission and preserves decision history.
- **Action 4 — Publish Course (`PUBLISHED`):** Enabled **only** when status is `APPROVED` (and readiness checks pass). Shows confirmation banner: *"Publishing will immediately make this course discoverable and enrollable by students."*
