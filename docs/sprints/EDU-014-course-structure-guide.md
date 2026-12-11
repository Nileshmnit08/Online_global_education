# EDU-014 — Subject, Course, Chapter & Learning Objective Management Guide

**Sprint:** EDU-014  
**Module:** `services/api/src/modules/academic/courses/`  
**Migration:** [0009_edu014_course_content_structure.sql](../../infra/database/migrations/0009_edu014_course_content_structure.sql)

---

## 1. Key Capabilities

- **Course Versioning & Immutability:** Published courses cannot be overwritten directly; `POST /api/v1/admin/academic/courses/:id/versions` creates a new `DRAFT` version (`version + 1`).
- **Hierarchical Topics & Subtopics:** `chapter_topics.parent_topic_id` with cycle detection prevents circular hierarchies.
- **Learning Objectives & Competencies:** Supports 6 learning domains (`KNOWLEDGE`, `UNDERSTANDING`, `APPLICATION`, `ANALYSIS`, `PRACTICAL_SKILL`, `PROFESSIONAL_COMPETENCY`) and M:N competency mapping.
- **Course Prerequisites:** BFS cycle detection on `course_prerequisites` (`REQUIRED` / `RECOMMENDED`).
- **Draft Protection:** Public `GET /api/v1/academic/courses/:id/structure` rejects unpublished courses (`403`).

---

## 2. REST Endpoints

| Method | Endpoint | Auth / Permission | Purpose |
|---|---|---|---|
| `PUT` | `/api/v1/admin/academic/subjects/:id` | `academic.manage` | Update subject |
| `PUT` | `/api/v1/admin/academic/courses/:id` | `academic.manage` | Update draft course |
| `POST` | `/api/v1/admin/academic/courses/:id/versions` | `academic.manage` | Create new draft version |
| `GET` | `/api/v1/academic/courses/:id/structure` | Public | Get published course structure |
| `GET` | `/api/v1/admin/academic/courses/:id/structure` | `academic.manage` | Preview draft/published structure |
| `POST` | `/api/v1/admin/academic/courses/:id/chapters` | `academic.manage` | Add chapter/module |
| `PUT` | `/api/v1/admin/academic/chapters/:id` | `academic.manage` | Update/reorder chapter |
| `POST` | `/api/v1/admin/academic/chapters/:id/topics` | `academic.manage` | Add topic or subtopic |
| `PUT` | `/api/v1/admin/academic/topics/:id` | `academic.manage` | Update/move topic |
| `POST` | `/api/v1/admin/academic/objectives` | `academic.manage` | Create learning objective & link competencies |
| `POST` | `/api/v1/admin/academic/competencies` | `academic.manage` | Create competency |
| `POST` | `/api/v1/admin/academic/courses/:id/prerequisites` | `academic.manage` | Add course prerequisite (cycle-checked) |
| `POST` | `/api/v1/admin/academic/courses/:id/publish` | `academic.publish` | Publish course version |
