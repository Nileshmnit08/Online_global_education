# EDU-CATALOG-001 — Implementation Report

**Status:** Phases 1–4 complete. Waiting for approval. Nothing has been written to the live database, and nothing is committed, pushed or deployed.

## Seed preview

| Created if missing | Count |
|---|---|
| Subjects | 16 |
| Education levels under `SCHOOL_STD` | 3: Primary (3–5), Middle School (6–8), High School (9–12) |
| Courses, all `DRAFT` | 24 |
| Recommended prerequisites | Listed per course in the JSON |
| Curricula, offerings, tutors, students, schools, enrolments | 0 |

| Category | Courses |
|---|---|
| Academic Foundation | Mathematics Mastery; Advanced Mathematics & Algebra; Geometry & Trigonometry; Calculus & Advanced Mathematics; English Reading & Comprehension; Academic Writing & Essay Skills; Physics & Problem Solving; Chemistry Mastery; Biology & Life Sciences; Science Foundation |
| Technology and AI | AI Literacy for Young Learners; AI & Computational Thinking; Artificial Intelligence Foundations; Scratch Coding & Game Design; Python Programming; Robotics & Automation; Cybersecurity & Digital Safety; Data Science Foundations |
| Life and Career Skills | Financial Literacy & Money Management; Public Speaking & Communication; Critical Thinking & Problem Solving; Entrepreneurship & Business Basics; Digital Citizenship & Online Safety; Design Thinking & Innovation |

Descriptions, hours and difficulty are proposals for you to review.

The seed (`services/api/scripts/seed-catalog.js`) previews unless given `--apply`, reads the connection only from `SEED_DATABASE_URL`, creates only what is missing, never edits an existing row and runs in one transaction. A course whose title, slug or code already exists is skipped.

## Curriculum mapping

70 rows: 67 proposed offerings for 21 courses, all `UNVERIFIED`, and 3 courses (AI Literacy, AI & Computational Thinking, Critical Thinking) with no alignment claimed. The source references are publisher pages to consult. **None has been opened or checked.**

Corrections to the brief:

- **SAT** is an admissions test and **NAPLAN** a national assessment, not curricula.
- **ATAR** is a ranking. The syllabus is a state certificate such as HSC or VCE.
- **Common Core** covers mathematics and English only. US science uses NGSS or state standards.
- **GCSE and A-Level** rows are for England, and need an exam board.
- **AP, SAT and IB** names are trademarks. Say "preparation for" until you have permission to claim more.

**Europe:** no rows. Each country needs its own curriculum, language and grade numbering, under the same offering structure.

## Proposed schema changes (not applied, not yet tested)

No migration file has been created. Seeding the drafts needs none of this.

| Change | Fixes |
|---|---|
| `education_systems.vertical_id` optional | S1 |
| Drop the one-grade-per-level constraint | S2 |
| `course_offerings`: offering course, parent course, curriculum, grade from and to, examination pathway, source reference, verification status and who verified it | S3, S4, S8 |
| `courses.learning_objectives`, `courses.expected_outcomes` | S5 |
| `tutor_course_applications`: tutor, course, qualifications, status, reviewer | S6 |
| `institution_courses`: institution, course, status | S7 |

New tables would have row level security on with no policy.

Code needed with them: refuse to publish an offering whose mapping is not `VERIFIED`; limit institution availability to that institution's members; add country, curriculum and grade filters to the catalogue.

## Proposed workflows

**Tutor:** browses published and open-to-teach courses → applies for a parent course and chosen offerings with qualifications → administrator approves or rejects → approval writes the existing course assignment. Approval grants access to that course only.

**Student:** picks country, curriculum and grade → browses offerings → enrols through the existing endpoint.

**School:** browses the catalogue → an institution administrator adds offerings to the school → its students see them. Enrolment stays the existing one.

## Validation

On a throwaway database (`seed-catalog.db.spec.ts`, 2 passed):

- The seed file has no duplicate codes, slugs or titles and no broken references.
- Preview writes nothing.
- With one course title already present, 23 drafts are created and that course is left unchanged.
- A second run creates nothing.
- No users or enrolments are created; no draft appears in the public catalogue.
- Both schema limits (S1, S2) are reproduced.

## Blockers

1. Your approval to write to the live database.
2. The database password in `services/api/.env` is rejected.
3. No Super Admin has been confirmed, and one is needed to edit and publish.
4. Courses cannot be published until modules and lessons are written.
5. Curriculum offerings need the schema changes and a subject specialist to verify each mapping.

## Approval and how to run it

The live write was **approved on 2026-12-14**. It has not happened: the database password was rejected again. `EDU-CATALOG-001-SEED.sql` does the same seed from the Supabase SQL editor, with no database password. On a throwaway database it produced the same records as the script and a second run changed nothing (3 tests passed).

With a working password, the script can be used instead:

```powershell
cd d:\Online_Global_Tution\services\api
$env:SEED_DATABASE_URL = "<live connection string>"
node scripts/seed-catalog.js                                  # preview
node scripts/seed-catalog.js --apply --host=<database host>   # write
```
