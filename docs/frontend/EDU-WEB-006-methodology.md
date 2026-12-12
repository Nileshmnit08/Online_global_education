# EDU-WEB-006 — Calculation methodology

Every figure on `/student/analytics/*` is calculated in one file, `apps/web/src/lib/analytics.ts`, from records the API has already authorised for the signed-in student. A figure the platform cannot supply is shown as "—", "Not available" or "No data". It is never shown as 0. Each rule below is covered by `apps/web/tests/analytics.test.ts`, whose fixtures were worked out by hand.

## Conventions

- **Percentages** are `numerator / denominator × 100`, rounded to one decimal. With a denominator of 0 the result is `null`.
- **Averages** are the mean of the available values. An empty set gives `null`.
- **Time zone.** The API returns ISO timestamps. Days, months and the period boundaries use the browser's local time zone, and the filter panel says so. A date range runs from the start of the first day to the end of the last day.
- **Reporting period** is one of: all recorded time, last 30 days, last 90 days, or custom dates. No academic year is assumed or hard-coded, because students have no academic-calendar endpoint. A start date after the end date, or a date that does not exist (for example 31 February), is rejected, and period-dependent sections are withheld until it is valid.

## Overview cards

| Card | Calculation | Not available when |
|---|---|---|
| Overall progress | Σ min(completed, required) over courses ÷ Σ required lessons, from `GET /learning/courses`. Weighted by lessons, so a long course counts for more (a plain average of two courses would claim 50% where 2 of 20 lessons is 10%). | No course has required lessons |
| Courses completed | Distinct course ids that either an enrolment (`status = COMPLETED`) or the progress record (`courseStatus = COMPLETED`) marks completed. | — |
| Active courses | Enrolments with status ACTIVE, IN_PROGRESS or ENROLLED. | — |
| Assignments evaluated | Assignments whose latest submission has an evaluation **with a release time**. | — |
| Average exam score | The platform's average over released formal results (`GET /analytics/students/me/examinations`). | No released results, so it shows "—" |
| Attendance rate | None. | Always: the platform has no attendance records |

## Assignments

- One record per assignment, using its **latest submission**. A resubmitted assignment counts once. The API does not expose earlier attempts.
- **Submitted** means the latest submission has a submission time. A draft (`IN_PROGRESS`, no time) is not a submission.
- **Pending** = not submitted. **Overdue** = pending and past its due date.
- **Evaluated** and **marks** count released evaluations only. A mark that exists but has not been released is ignored. A released evaluation without marks counts as evaluated but adds nothing to the average. A missing mark is never treated as 0.
- **Mark** = the evaluation's `percentage`, otherwise `marksObtained ÷ maximumMarks × 100`. The newest released evaluation wins.
- **Average mark** = mean of those percentages, one value per assignment. It is not weighted by maximum marks.
- **On time / late** use the backend's `isLate` flag. No deadline arithmetic is repeated in the browser.
- **Marks distribution** bands: below 40, 40–59, 60–79, 80–100.
- **Period.** An assignment belongs to the period by its **due date**. The submission-by-month trend counts submissions by their submission time. The course and subject filters apply to both.

## Subjects

A course's subject comes from the public course metadata (`GET /courses/:id`). For each subject the page shows lesson progress (Σ completed ÷ Σ required over its courses) and the average released assignment mark side by side. **No combined subject score is computed**, because lesson progress and marks are different measures and the platform holds no assessment weights. Exam scores carry no subject on the API, so the examination column reads "Not available by subject".

## Examinations

Totals come from the platform: results counted, average, highest, lowest and pass percentage, for finalised and released formal results only. Pass and fail is the platform's own decision, and the browser applies no threshold. These totals **do not follow the filters**, because the endpoint accepts none. The page says so. Score trends, history and subject comparison are not drawn: no endpoint lists individual results (see the report).

## Learning activity

Built from `GET /learning/history` (lesson events) and assignment submission times. Only `LESSON_COMPLETED` events count as lessons completed; starts are ignored. An **active day** is a local day with at least one lesson completion or assignment submission. The history endpoint returns only the newest 50 events, and the page warns when that limit is reached. **Study time is not shown**, since the platform records no reliable duration and it is never inferred from page visits. Classes attended and examinations completed (dated) are not recorded.

## Insights

Rule-based, each showing the figures it rests on. Nothing is predicted.

| Insight | Rule |
|---|---|
| Lessons left | The course with the lowest completion that still has required lessons pending |
| Overdue work | One or more overdue assignments |
| Subject comparison | ≥ 2 subjects, each with ≥ 2 released assignment marks, and a gap of ≥ 10 points. Names the lower subject. |
| Strong subjects | Average ≥ 80% over ≥ 2 released marks |

With too little data, the section says there is not enough to compare.

## Report

The Academic Progress Report reuses the same figures, so it always agrees with the pages. It carries the student's name and email (from the session), the period, any course or subject filter, courses and completion, assignments, examination totals, subjects, and observations. **Print or save as PDF** uses the browser print dialog; the platform has no PDF service.
