# EDU-CATALOG-001 — Entity Relationships and Field Mapping

## Today

```mermaid
erDiagram
  SUBJECT ||--o{ COURSE : has
  EDUCATION_PATHWAY ||--o{ EDUCATION_LEVEL : has
  EDUCATION_LEVEL ||--o{ COURSE : "one per course"
  EDUCATION_LEVEL ||--o| GRADE : "at most one"
  COURSE ||--o{ COURSE_VERSION : has
  COURSE_VERSION ||--o{ COURSE_MODULE : has
  COURSE_MODULE ||--o{ COURSE_LESSON : has
  COURSE ||--o{ COURSE_PREREQUISITE : needs
  COURSE ||--o{ STUDENT_COURSE_ENROLMENT : has
  COURSE |o--o{ TUTOR_SUBJECT_EXPERTISE : "admin assigns"
  EDUCATION_SYSTEM ||--o{ CURRICULUM : has
  CURRICULUM |o--o{ GRADE : has
```

## Proposed

A curriculum offering is **itself a course** that points to its parent. Versions, lessons, assessments, tutor assignment, publication and enrolment then work unchanged. The alternative, offerings as separate records with their own versions, would mean changing all of those.

```mermaid
erDiagram
  COURSE ||--o{ COURSE_OFFERING : "parent of"
  COURSE ||--o| COURSE_OFFERING : "is the offering"
  CURRICULUM ||--o{ COURSE_OFFERING : "mapped by"
  COURSE ||--o{ COURSE_VERSION : has
  COURSE ||--o{ STUDENT_COURSE_ENROLMENT : has
  TUTOR_PROFILE ||--o{ TUTOR_COURSE_APPLICATION : submits
  COURSE ||--o{ TUTOR_COURSE_APPLICATION : for
  INSTITUTION ||--o{ INSTITUTION_COURSE : offers
  COURSE ||--o{ INSTITUTION_COURSE : in
```

## Field mapping

| Brief field | Stored in | Seeded |
|---|---|---|
| Stable slug | `courses.slug`, plus `course_code` `OGE-001`–`OGE-024` | Yes |
| Title, description | `courses.title`, `courses.description` | Yes |
| Category | `subjects.subject_category` | Yes |
| Subject | `courses.subject_id` | Yes |
| Grade range | `courses.education_level_id` (one band only) | Band only |
| Difficulty | `courses.difficulty_level` | Yes |
| Duration | `courses.estimated_duration_hours` | Yes |
| Language | `courses.language_code` | Yes |
| Prerequisites | `course_prerequisites`, `RECOMMENDED` | Yes |
| Market | No column | No |
| Learning objectives, expected outcomes | No course column (objectives belong to lessons) | No |

Fields marked "No" are kept in the seed JSON for later.
