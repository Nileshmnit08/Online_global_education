import type { DraftModule } from './ai/helpers';

export const MIN_DESCRIPTION_LENGTH = 20;

export interface CourseSubmissionInput {
  subjectId: string | null | undefined;
  educationLevelId: string | null | undefined;
  title: string;
  description: string;
  outcomes: string[];
  modules: DraftModule[];
}

export interface ReadinessCheckItem {
  id: string;
  label: string;
  required: boolean;
  passed: boolean;
  detail: string;
  stepIndex: number;
}

/**
 * Authoritative frontend submission checklist matching `services/api/src/modules/course-admin/course-readiness.ts`.
 * `Save Draft` only requires subject + title; `Submit for Admin Approval` requires all `required: true` checks to pass.
 */
export function evaluateCourseReadiness(input: CourseSubmissionInput): {
  canSaveDraft: boolean;
  canSubmit: boolean;
  checklist: ReadinessCheckItem[];
  missingRequired: ReadinessCheckItem[];
} {
  const hasSubject = Boolean(input.subjectId);
  const hasTitle = input.title.trim().length > 0;
  const hasLevel = Boolean(input.educationLevelId);
  const descLen = input.description.trim().length;
  const hasDescription = descLen >= MIN_DESCRIPTION_LENGTH;
  const hasOutcomes = input.outcomes.some((o) => o.trim().length > 0);
  const hasModules = input.modules.length > 0 && input.modules.every((m) => m.title.trim().length > 0);
  const hasLessons =
    input.modules.length > 0 &&
    input.modules.every((m) => m.lessons.length > 0 && m.lessons.every((l) => l.title.trim().length > 0));
  const lessonsHaveContent =
    hasLessons && input.modules.every((m) => m.lessons.every((l) => l.summary.trim().length > 0));

  const checklist: ReadinessCheckItem[] = [
    {
      id: 'subject',
      label: 'Subject',
      required: true,
      passed: hasSubject,
      detail: hasSubject ? 'Complete' : 'Missing — select your teaching expertise',
      stepIndex: 0,
    },
    {
      id: 'title',
      label: 'Course title',
      required: true,
      passed: hasTitle,
      detail: hasTitle ? 'Complete' : 'Missing — enter a course title',
      stepIndex: 1,
    },
    {
      id: 'educationLevel',
      label: 'Education level',
      required: true,
      passed: hasLevel,
      detail: hasLevel ? 'Complete' : 'Missing — select an education level',
      stepIndex: 1,
    },
    {
      id: 'description',
      label: 'Course description',
      required: true,
      passed: hasDescription,
      detail: hasDescription
        ? 'Complete'
        : `Missing — write at least ${MIN_DESCRIPTION_LENGTH} characters (${descLen}/${MIN_DESCRIPTION_LENGTH})`,
      stepIndex: 1,
    },
    {
      id: 'curriculum',
      label: 'Curriculum & lesson content',
      required: true,
      passed: hasModules && hasLessons && lessonsHaveContent,
      detail: !hasModules
        ? 'Missing — add at least one titled module'
        : !hasLessons
          ? 'Missing — each module needs at least one titled lesson'
          : !lessonsHaveContent
            ? 'Missing — add lesson content for every lesson'
            : 'Complete',
      stepIndex: 3,
    },
    {
      id: 'outcomes',
      label: 'Learning outcomes',
      required: false,
      passed: hasOutcomes,
      detail: hasOutcomes ? 'Complete' : 'Optional — recommended before review',
      stepIndex: 2,
    },
  ];

  const missingRequired = checklist.filter((item) => item.required && !item.passed);
  return {
    canSaveDraft: hasSubject && hasTitle,
    canSubmit: missingRequired.length === 0,
    checklist,
    missingRequired,
  };
}
