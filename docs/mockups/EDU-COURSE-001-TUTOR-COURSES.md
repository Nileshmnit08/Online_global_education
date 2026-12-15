# UI Mockup Specification — Tutor My Courses (`EDU-COURSE-001`)

**Route:** `/tutor/courses` (`apps/web/src/app/tutor/courses/page.tsx`)  
**Portal Theme:** Tutor (`--accent: #7c3aed`, `--accent-soft: #f5f3ff`, Sidebar `#0f1f45`)  
**Design Inspiration:** Modern SaaS Course Manager Grid + Online Global Education `PortalShell`

---

## 1. Layout & Visual Structure

### Header Bar (Inside `PortalShell`)
- Left: Page title **My Courses** (`text-xl font-bold text-slate-900`) + subtitle *"Create, refine with AI assistance, and submit courses for academic approval."*
- Right: Primary CTA button **`+ Create New Course`** (`bg-[#7c3aed] text-white hover:bg-[#6d28d9]`, Lucide `Plus` icon).

### Filter & Search Toolbar
- **Search input:** Full-width on mobile, `max-w-sm` on desktop — `"Search by course title, subject, or level..."` (Lucide `Search`).
- **Status filter pills:** `All (6)` | `Draft (2)` | `AI Review (0)` | `Submitted (1)` | `Changes Requested (1)` | `Approved (1)` | `Published (1)` | `Rejected (0)`.
- **Sort dropdown:** `Last updated (newest)` | `Title (A–Z)` | `Status`.
- **View toggle:** Card Grid (default) / Compact Table.

### Course Card Grid (Responsive: 1 col mobile `<640px`, 2 cols tablet `768px`, 3–4 cols desktop `>=1280px`)
Each card (`rounded-xl border border-slate-200 bg-white shadow-sm`):
1. **Thumbnail header (`aspect-video`):** Subject-themed gradient/cover image + top-end **Status Badge** (`Draft` slate, `AI Review` indigo, `Submitted` blue, `Changes Requested` amber, `Approved` teal, `Published` emerald, `Rejected` red).
2. **Metadata row:** Subject badge (e.g. `Mathematics`) + Education Level pill (e.g. `Grade 10 · IGCSE`).
3. **Title & summary:** Course title (`line-clamp-2 font-bold text-slate-900`), updated timestamp (`Updated 2h ago`), version tag (`v1.0` or `v2.0 Draft`).
4. **Readiness progress bar:** Compact completion bar (e.g. `85% ready · 4 modules · 12 lessons`) or feedback banner if `Changes Requested`.
5. **Card footer actions (context-aware):**
   - `Draft`: **Edit** (primary) · **Preview**
   - `Changes Requested`: **View Feedback** (amber highlight) · **Continue Submission**
   - `Submitted`: **Preview** · **View Submission** (locked from direct edit while `IN_REVIEW`)
   - `Approved`: **Preview** (awaiting Admin Publish)
   - `Published`: **Preview** · **Create Draft v2**
   - `Rejected`: **View Feedback** · **Duplicate to Draft**
6. **Trailing "Expand Your Catalog" Card:** Dashed border (`border-dashed border-purple-300 bg-purple-50/40`) with Sparkles icon: *"Build your next course with AI-assisted curriculum & lesson structuring"* + **Create New Course** button.

### Empty State (0 Courses)
- Centered card with `BookOpen` icon, heading *"You haven't created any courses yet"*, short explanation of the guided AI-assisted builder + Admin approval workflow, and **`+ Create New Course`** CTA.

---

## 2. Annotated Wireframe (Desktop 1440px)

```text
+-----------------------------------------------------------------------------------+
| [PortalShell Sidebar] | My Courses                              [+ Create Course] |
| - Dashboard           |-----------------------------------------------------------|
| - My Courses (active) | [Search courses...]  [All] [Draft] [Submitted] [Changes]  |
| - My Students         |-----------------------------------------------------------|
| - Class Schedule      | +-------------------+ +-------------------+ +-----------+ |
| - Assignments         | | [Thumb]   [Draft] | | [Thumb] [Changes] | | + Expand  | |
| - Reviews & Ratings   | | Math · Grade 10   | | Physics · A-Level | |  Catalog  | |
|                       | | Algebra Mastery   | | Quantum Basics    | | [Create]  | |
|                       | | 4 mod · 12 less   | | Admin note ready  | |           | |
|                       | | [Edit]  [Preview] | | [View Feedback]   | |           | |
+-----------------------+-----------------------------------------------------------+
```

---

## 3. Sample Mock Data (Presentation Only)

| Course Title | Subject | Level | Status | Updated | Available Actions |
|---|---|---|---|---|---|
| Foundations of IGCSE Algebra | Mathematics | Grade 9–10 | `DRAFT` | 2026-12-15 | Edit, Preview |
| Quantum Mechanics Primer | Physics | A-Level | `CHANGES_REQUESTED` | 2026-12-14 | View Feedback, Continue Submission |
| Academic Essay Writing | English | High School | `SUBMITTED` | 2026-12-13 | Preview, View Status |
| Python for Data Literacy | Computer Science | Grade 11–12 | `APPROVED` | 2026-12-12 | Preview |
| Conversational Hindi A1 | Languages | Beginner | `PUBLISHED` | 2026-12-10 | Preview, Create Draft v2 |
