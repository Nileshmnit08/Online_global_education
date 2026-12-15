# EDU-WEB-019 Audit Report: Student Assignments & Assessment System

**Status: PASS WITH LIMITATIONS** (13 December 2026). The first pass was BLOCKED. This revision records the findings and how each was closed in the working tree. Nothing is committed, deployed or applied to the live database.

## Finding 1: students could not submit assignments or start examinations

`0001_initial_schema.sql` made `student_id` in `assignment_submissions`, `examination_attempts` and `examination_results` reference the legacy `students` table. The application stores `users.id` and never writes to `students`. Later migrations use `CREATE TABLE IF NOT EXISTS`, so the old constraint survived.

On a database built from the repository's migrations alone:

| Student action | Before 0030 | With 0030 |
|---|---|---|
| Enrol, start and complete a lesson | 201 | 201 |
| List own assignments | 200 | 200 |
| Start an assignment | **500** | 201 |
| Save a written answer | **500** | 201 |
| Start an examination | **500** | 201 |

**Why earlier tests passed.** My local setup scripts, outside the repository, deleted these constraints. Every earlier statement that written answers or examinations work, including mine in EDU-WEB-019-UPLOAD-01, was made on an altered database. The deletions are now removed from the scripts the regression uses.

## Target database: not verified

A read-only check of the configured database could not connect (port 6543 unreachable from this machine). Neither its schema nor its data has been verified. **Run this before applying the migration:**

```sql
-- 1. Current definitions. "REFERENCES students(id)" means the live site has the failure.
select conrelid::regclass, pg_get_constraintdef(oid) from pg_constraint where conname in
  ('assignment_submissions_student_id_fkey','examination_attempts_student_id_fkey','examination_results_student_id_fkey');

-- 2. Rows that are not a user. All three counts should be 0.
select 'assignment_submissions' t, count(*) from assignment_submissions x where not exists (select 1 from users u where u.id = x.student_id)
union all select 'examination_attempts', count(*) from examination_attempts x where not exists (select 1 from users u where u.id = x.student_id)
union all select 'examination_results', count(*) from examination_results x where not exists (select 1 from users u where u.id = x.student_id);
```

The migration repeats check 2 itself and stops without changing anything if a count is not zero.

## Findings 2 to 5: examination data exposure

See the [security report](EDU-WEB-019-SECURITY-REPORT.md). All are fixed in the API.

## Prerequisite gates

| Gate | Result | Detail |
|---|---|---|
| A: EDU-WEB-018 | Met | Passed with limitations; regression passes |
| B: EDU-SECURITY-01 | Partly met | Access controls pass. Upload completion is refused because no storage exists |
| C: Storage architecture | **Not met** | Not approved. File upload was therefore left out of this work |

## Gaps against the brief and how they were handled

| Area | Gap found | Outcome |
|---|---|---|
| Assignment list | No summary, description or Under Review filter | Added |
| Assignment details | None for written work | Unchanged |
| Examination list | No In Progress, Completed or Results Available | Added; the list API now returns the student's own attempts |
| Attempt screen | No progress bar or unanswered/marked filter | Added |
| Results | No attempt history, time taken or released answers | Added |
| Dashboard | No assignment or assessment summary | One card added |
| File upload, drag and drop | Needs storage | Not done |
| Assessment "type" | No such field exists | Not shown |

Existing routes (`/student/examinations`) and models were reused. No new entity, route or table was added.

## Noted but outside this approval

- Other columns still reference the legacy `students` and `tutors` tables (for example `tutor_reviews.tutor_id`, `courses.tutor_id`, `assignments.tutor_id`). The [0029 schema review](database/0029-schema-reconciliation-review.md) had proposed a wider 0030. Only the three approved keys are in this one.
- Nothing in the application sets the `UNDER_REVIEW` submission status. The filter appears only if such a row exists.
