# EDU-E2E-001: Data Model Review

Nothing here has been applied. Every migration below is a proposal awaiting approval, for the local database first.

## Enough as they are

| Need | Tables |
|---|---|
| Classes and history | `live_classes`, `live_class_participants` (unique per class and user), `live_class_events` |
| Assignments | `assignments`, `assignment_targets`, `assignment_submissions` (unique per student and attempt), `assignment_revision_requests`, `assignment_audit_logs` |
| Exams | `question_banks`, `questions`, `examinations`, `examination_targets`, attempts, attempt questions (frozen copy of the paper), answers, results |
| Parents | relationships, permissions, consents |
| Notifications | `notifications` with a unique key per event and person |

## Changes needed

| Need | Current state | Proposal | Migration |
|---|---|---|---|
| Group and small-group classes | Participants table already holds several users | One class, several `STUDENT` participants. Service code assumes exactly one and must change | **No** |
| Rubric marking | `assignment_evaluations.rubric_scores` (jsonb) exists but is not in the Prisma schema | Add it to Prisma; validate five criteria totalling 100 | **No** |
| Releasing and correcting grades (D1) | One evaluation row per submission | Update that row; record previous and new values in `assignment_audit_logs`; require a reason to change a released grade | **No** |
| Attendance | `live_class_attendance` needs a join time and has no status | New table (below) | **Yes** |
| Exam feedback | No column anywhere | `examination_answers.feedback text` | **Yes** |
| Report snapshots | `performance_reports` references the old `students` table, which new accounts do not use | New `academic_reports` table (below) | **Yes** |
| Attachments | Status value rejected by a database rule (D11) | Fix in code. Storage itself needs a provider decision | No for the status |

### Proposed attendance table

```sql
CREATE TABLE class_attendance_marks (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  live_class_id uuid NOT NULL REFERENCES live_classes(id) ON DELETE CASCADE,
  student_id uuid NOT NULL REFERENCES users(id),
  status varchar(16) NOT NULL CHECK (status IN ('PRESENT','ABSENT','LATE','EXCUSED')),
  note text,
  recorded_by uuid NOT NULL REFERENCES users(id),
  recorded_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (live_class_id, student_id)
);
-- plus an append-only history table (old status, new status, who, when, why),
-- row level security enabled as in migration 0033.
```

No row means "not recorded", never "absent". `live_class_attendance` is left for join and leave data if a video provider is added.

### Proposed report snapshot table

```sql
CREATE TABLE academic_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES users(id),
  course_id uuid NOT NULL REFERENCES courses(id),
  version integer NOT NULL,
  period_start date,
  period_end date,
  content jsonb NOT NULL,
  generated_by uuid NOT NULL REFERENCES users(id),
  generated_at timestamptz NOT NULL DEFAULT now(),
  released_at timestamptz,
  UNIQUE (student_id, course_id, version)
);
```

A snapshot is never edited; a new version is generated. The group report is computed on request from the same records and is never exposed to students or parents.

## Related risk

Eighteen foreign keys in the initial schema still point at the old `students` table, and others at the old `tutors` table (`assignments`, `courses`, `tutor_availability`, `tutor_reviews` and more). New accounts have no rows there. EDU-WEB-037 found this breaking tutor qualifications. It did not block this probe, but each new feature must check the constraints on the columns it writes.
