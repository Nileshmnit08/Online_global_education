# EDU-E2E-001: Gaps and Roadmap

Defect numbers refer to the [audit report](EDU-E2E-001-AUDIT-REPORT.md). Each stage ends with its own tests and a review before the next.

## Stage A: fix what exists (no migration, no new service)

1. D1: release and correct grades.
2. D2: send students only the question fields known to be safe.
3. D3: release only submitted, fully marked attempts.
4. D4, D6: assignment targets and submissions require a current enrolment on the course.
5. D5: creating an assignment or exam no longer outlives the course assignment.
6. D7: parent analytics use the real permission codes and refuse by default.
7. D8, D9, D10: correct the submission rate; make submit and resubmit safe to repeat; return only submitted work.

Behaviour changes to note: D7 will remove access from any relationship that has no permission records. D5 will stop a replaced tutor from reading past submissions.

## Stage B: screens for what the API already does

- Tutor: create and publish assignments, question bank, exam, mark written answers, release results.
- Student: share results and assignments with a parent.
- Parent: released exam results.

## Stage C: group classes and attendance

- One class with several students (no migration).
- Attendance register (migration, approval needed).

## Stage D: grading and reports

- Five-criterion rubric (no migration).
- Exam feedback (migration).
- Individual report snapshots (migration) and computed group report.
- Notifications for tutors (work submitted) and permitted parents.

## Stage E: needs a provider or a decision, outside this sprint

| Item | Blocks |
|---|---|
| File storage | Attachments, handwritten answers, reviewing files |
| Email / push | Invitations and reminders outside the site |
| Video | Join and leave data, automatic attendance |

Until file storage exists, the acceptance criterion for submissions can only be met with typed answers.

## Acceptance criteria today

| Criterion | Today |
|---|---|
| One teacher manages four authorised students | Met |
| Individual classes | Met |
| Group classes | Not met |
| Attendance | Not met |
| Conduct exam | API only; D2, D3 |
| Common and individual homework | API only; D4 |
| Four independent submissions | Met for typed answers |
| Evaluate and release | Partly; D1, no rubric |
| Four individual reports, one group report | Not met |
| Share permitted information with parents | Partly; assignments only |

## Decisions needed

1. **Start Stage A?** Recommended first: these are defects in shipped code and need no schema change.
2. **Group classes as one class with several students?** Recommended. The alternative, four linked classes, is not one shared session.
3. **One course for Grades 6 and 7?** Recommended for this pilot, so one exam and one common assignment can reach all four.
4. **Attendance, exam feedback and report tables:** approve the proposals in the [data model review](EDU-E2E-001-DATA-MODEL-REVIEW.md) for local development when their stage starts.
5. **File storage:** choose a provider, or accept typed answers for now.
