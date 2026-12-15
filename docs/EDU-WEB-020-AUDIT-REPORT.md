# EDU-WEB-020 Audit Report: Certificates & Student Achievements

Audit of 14 December 2026. It first reported **BLOCKED**; the five decisions below were then approved and the feature was built locally. See the [implementation report](EDU-WEB-020-IMPLEMENTATION-REPORT.md) for the final state.

## Findings before the build

1. **No rule said who earns a certificate.** Nothing marked a course as awarding one, or an examination or assignment as required for it.
2. **Course completion was not reliable evidence.** A course with a text lesson and a 60-minute video reached `COMPLETED 100%` in 2.5 seconds through ordinary API calls, on a throwaway database.
3. **Nothing existed to build on.** No certificate model, API, page, PDF library or verification mechanism.

## EDU-WEB-019 gates

| Check | Result |
|---|---|
| Final status | PASS WITH LIMITATIONS |
| Examination security fixes | Committed (`4ddc3be`), CI and deployments succeeded; the live site was not probed |
| Migration 0030 | In the repository. **Not confirmed as applied to the live database** |

If 0030 is missing on the live database, no student there can sit an examination, so none can earn a certificate.

## What existed

| Need | Existing | Note |
|---|---|---|
| Lesson completion | `student_lesson_progress`, `student_course_progress` | Reliability issue above |
| Examination pass | `examination_results.pass_status`, `published_at` | Sound. Set by the server, shown only once published |
| Assignment pass | Published evaluation; `assignments.passing_marks` | Passing marks are optional |
| Enrolment | `student_course_enrolments.status` | No code path sets `COMPLETED` |
| Student name | `user_profiles` | The student can change it; there is no verified name |
| Institution, signatory | None | `institution_id` columns with no institution record behind them |
| PDF generation, document storage | None | |
| Public verification | None | |
| Proposed routes | None | No conflicts |

## Decisions approved

| # | Decision |
|---|---|
| 1 | An administrator switches certificates on per course and must name at least one examination. Required: all mandatory lessons, a published pass in each named examination (any attempt), and any named assignments |
| 2 | Watch time is counted no faster than real time, as a separate change |
| 3 | The printed name is the profile name, fixed at issue; false names are handled by revocation |
| 4 | Issuer "Online Global Education", no signatory |
| 5 | Migration 0031 and `pdfkit`, tested locally; live application needs separate approval |
