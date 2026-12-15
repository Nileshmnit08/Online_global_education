# EDU-ASSIGN-002 — Submission and grading independence

Verified in PostgreSQL (see `EDU-ASSIGN-002-POSTGRES-E2E.md`):

- Recipients are `assignment_targets` rows of type STUDENT; status is derived from each student's own `assignment_submissions` rows. Two targets, two independent submission rows.
- Rahul's hand-in left Amit with no submission row and status PENDING; the overview showed `SUBMITTED 1, PENDING 1`.
- Grading Rahul (85, feedback "Good, show more steps", private note) created exactly one evaluation, on Rahul's submission. Amit's submission stayed SUBMITTED with zero evaluations until graded separately (62, "Check the discriminant").
- Rahul's own status response shows his released grade with `privateNotes: null`; the private note appears in no student or parent response.
- A student cannot edit a graded submission or change marks (refused, mark stays 85). Over-maximum marks are rejected with 400.
- Both grades and feedback survive an application restart. Cancelling the assignment keeps both submissions and both evaluations.
- Overview totals after grading: pending 0, submitted 0, evaluated 2.

Not verified: result-release timing rules (the tutor evaluates with the default publish=true, so grades were released immediately); the UI grading screens against the real API.
