// The one place that decides whether a student has earned a course certificate.
// Pure: the service gathers the facts from the database, and nothing here comes from the browser.

export interface RequirementFact {
  id: string;
  title: string;
  /** False when the required item no longer exists on this course, or was cancelled. */
  available: boolean;
  /** When the student's pass was released. Null if not passed, or not released yet. */
  passedAt: Date | null;
}

export interface EligibilityFacts {
  enrolled: boolean;
  recipientName: string | null;
  courseTitle: string;
  lessons: { total: number; completed: number; lastCompletedAt: Date | null };
  examinations: RequirementFact[];
  assignments: RequirementFact[];
}

export interface Requirement {
  kind: 'ENROLMENT' | 'NAME' | 'LESSONS' | 'EXAMINATION' | 'ASSIGNMENT';
  label: string;
  met: boolean;
}

// The certificate is set in the standard PDF fonts, which cover Latin (Windows-1252) characters only.
const PRINTABLE =
  /^[\x20-\x7E -ÿŒœŠšŸŽžƒˆ˜–—‘’‚“”„†‡•…‰‹›€™]+$/;
export const isPrintable = (text: string) => PRINTABLE.test(text);

export function evaluateEligibility(facts: EligibilityFacts) {
  const { lessons } = facts;
  const name = facts.recipientName?.trim() ?? '';
  const item = (kind: 'EXAMINATION' | 'ASSIGNMENT', verb: string, fact: RequirementFact): Requirement => ({
    kind,
    label: fact.available ? `${verb} “${fact.title}”` : `${verb} a required item that is no longer available`,
    met: fact.available && fact.passedAt !== null,
  });

  const requirements: Requirement[] = [
    { kind: 'ENROLMENT', label: 'Be enrolled on the course', met: facts.enrolled },
    {
      kind: 'NAME',
      label: name && !isPrintable(name) ? 'Write your profile name in Latin letters, so that it can be printed' : 'Add your name to your profile',
      met: name !== '' && isPrintable(name),
    },
    {
      kind: 'LESSONS',
      label: `Complete the required lessons (${lessons.completed} of ${lessons.total})`,
      met: lessons.total > 0 && lessons.completed >= lessons.total,
    },
    ...facts.examinations.map((e) => item('EXAMINATION', 'Pass the examination', e)),
    ...facts.assignments.map((a) => item('ASSIGNMENT', 'Pass the assignment', a)),
  ];

  // A rule without an examination cannot be saved; refuse here too rather than certify on lessons alone.
  const eligible = facts.examinations.length > 0 && isPrintable(facts.courseTitle) && requirements.every((r) => r.met);

  const dates = [lessons.lastCompletedAt, ...facts.examinations.map((e) => e.passedAt), ...facts.assignments.map((a) => a.passedAt)]
    .filter((d): d is Date => d !== null)
    .map((d) => d.getTime());

  return { eligible, requirements, completedAt: eligible ? new Date(Math.max(...dates)) : null };
}
