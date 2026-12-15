# EDU-WEB-019 Security Report

**Status: PASS WITH LIMITATIONS.** The four examination findings, and a fifth found while fixing them, are closed in the working tree. **They are not deployed**: the live API still behaves as before until this is committed and pushed. Production was not tested.

## Findings and fixes

| # | Finding | Severity | Fix | Verified |
|---|---|---|---|---|
| E1 | The student examination list sent **other students' IDs**, question IDs and the exam policy | High | The list returns named fields only, plus the student's own attempts | Unit test; probe: other ID and question IDs absent |
| E2 | The result showed the **answer key while another attempt remained** | High | Keys, explanations and per-question marking are released only when the result is published **and** the exam window has closed | Unit test; probe; browser test on a real database |
| E3 | With results held, the attempt showed **which answers were right** | High | `isCorrect`, `awardedMarks` and `evaluatedAt` are blank until release, on the attempt, save, submit and result responses | Unit test; probe: both `null` |
| E4 | Matching choices were sent **in answer order** | Medium | Right-hand choices, and ordering items, are reordered by a hash of the attempt question and the item text. Grading compares text, so marks are unaffected | Unit test with six items |
| E5 | Answer options were sent with their free-form `optionData`, which could hold a correctness flag | Medium (depends on content) | Only the option text and sequence number are sent | Unit test |

## Release rule

| Situation | Score and pass/fail | Answers, explanations, per-question marking |
|---|---|---|
| Not published | Hidden | Hidden |
| Published, window open | Shown | Hidden |
| Published, window closed | Shown | Shown |

Releasing as soon as one student had used all attempts was rejected: that student could pass the answers to others who had not yet sat the paper. **Change this if you want a different policy**; it is one line in `assessments.service.ts`.

Administrators still receive the stored record from the result endpoint.

## Controls that already held

| Check | Result |
|---|---|
| Another student reading or answering an attempt | 403 |
| Second final submission | 409 |
| Attempt limit | Third attempt refused (400) |
| Starting again during an attempt | Same attempt returned |
| Result before publication | 403 |

## Remaining risks

- With automatic publication and more than one attempt, the total score still changes with each answer, so a student can infer some answers across attempts. Holding publication until the window closes prevents this.
- Closing times govern release. Extending an exam after it has closed reopens a paper whose answers have been visible.
- Answer keys are removed by a list of known field names. A new question type with a new key field must be added to that list.
- Staff can mark an attempt that is still running. Students no longer see that marking, but the behaviour itself is unchanged.
