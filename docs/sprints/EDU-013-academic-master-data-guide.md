# EDU-013 — Academic Master Data & Education Hierarchy Guide

**Sprint:** EDU-013  
**Module:** `services/api/src/modules/academic/`  
**Migration:** [0008_edu013_academic_master_data.sql](../../infra/database/migrations/0008_edu013_academic_master_data.sql)

---

## 1. Dual-Vertical Configurable Hierarchy

- **School Education:** `Country → Education System → Curriculum/Board → Pathway → Level → Grade/Class → Subject → Course → Academic Unit (Chapter/Topic/Subtopic) → Learning Objective`
- **Professional Education (Veterinary, Dairy, Agriculture, Skill):** `Pathway → Level → Subject → Course → Academic Unit (Module/Topic/Subtopic) → Learning Objective` (no school grades required).
- **Progression Models:** `GRADE`, `LEVEL`, `COMPETENCY`, `PREREQUISITE`.

---

## 2. REST Endpoints

### Public / Catalog Read APIs (`/api/v1/academic/*` — supports `search`, `status`, `page`, `limit`, `sortBy`, `sortOrder`)
- `GET /api/v1/academic/countries`
- `GET /api/v1/academic/education-systems`
- `GET /api/v1/academic/curricula`
- `GET /api/v1/academic/pathways`
- `GET /api/v1/academic/levels`
- `GET /api/v1/academic/grades`
- `GET /api/v1/academic/subjects`
- `GET /api/v1/academic/courses`

### Admin CMS APIs (`/api/v1/admin/academic/*` — protected by `academic.manage` & `academic.publish`)
- `POST /api/v1/admin/academic/countries`
- `POST /api/v1/admin/academic/education-systems`
- `POST /api/v1/admin/academic/curricula`
- `PATCH /api/v1/admin/academic/curricula/:id/publish` (`academic.publish`)
- `POST /api/v1/admin/academic/pathways`
- `POST /api/v1/admin/academic/levels`
- `POST /api/v1/admin/academic/grades`
- `POST /api/v1/admin/academic/subjects`
- `POST /api/v1/admin/academic/subject-mappings`
- `POST /api/v1/admin/academic/courses`
- `POST /api/v1/admin/academic/units`
- `POST /api/v1/admin/academic/learning-objectives`
- `POST /api/v1/admin/academic/prerequisites` (includes BFS cycle detection)
