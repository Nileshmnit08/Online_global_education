# EDU-034 — Question Bank, Quizzes & Online Examination Management Verification Report

**Sprint:** EDU-034  
**Phase:** Phase 6 — Learning & Content  
**Status:** IMPLEMENTED & UNIT/INTEGRATION TESTED (Pending Live PostgreSQL Migration Execution)

---

## 1. Delivered Scope

### A. Database & Schema (`0027_edu034_question_bank_examinations.sql` & Prisma)
- Adds `question_banks`, `questions`, `question_options`, `question_resources`, `question_reviews`, `quizzes`, `quiz_questions`, `examinations`, `examination_targets`, `examination_attempts`, `examination_attempt_questions`, `examination_answers`, `examination_results`, and `examination_audit_logs`.

### B. Backend `AssessmentsModule` (`services/api/src/modules/assessments/`)
- **Question Bank & Validation:** `QuestionValidationService` validates all 13 question types (`MCQ_SINGLE`, `MCQ_MULTIPLE`, `TRUE_FALSE`, `SHORT_ANSWER`, `LONG_ANSWER`, `NUMERICAL`, `FILL_BLANK`, `MATCH_FOLLOWING`, `ORDERING`, `IMAGE_BASED`, `AUDIO_BASED`, `CASE_STUDY`, `MATH_EQUATION`).
- **Auto-Evaluation & Manual Grading:** `AnswerEvaluationService` grades objective question types (including numerical tolerance and negative marking) while routing descriptive questions to manual examiner evaluation (`POST /api/v1/examination-attempts/:attemptId/evaluate`) and controlled result publication (`POST /api/v1/examination-attempts/:attemptId/publish-result`).
- **Server-Controlled Timer & Integrity:** `serverDeadlineAt` is computed on the server at attempt start; reconnection returns the existing `serverDeadlineAt` without resetting the timer; expired attempts are automatically submitted (`AUTO_SUBMITTED`), and answer keys are stripped from student attempt snapshots until result publication.

### C. Frontend Interfaces
- Tutor Dynamic Question Bank Editor: `apps/public-web/src/components/assessments/TutorQuestionBankEditor.tsx`
- Student Distraction-Minimised Web Exam Player: `apps/public-web/src/components/assessments/StudentExaminationPlayer.tsx`
- Student Flutter Timed Exam Runner: `apps/student-mobile/lib/features/assessments/student_exam_screens.dart`

## 2. Verification Pending Live Environment
- Applying `infra/database/migrations/0027_edu034_question_bank_examinations.sql` to live Supabase/PostgreSQL (`psql`/`docker` unavailable locally).
- Staging concurrency/load verification and multi-device exam UI walkthrough.
