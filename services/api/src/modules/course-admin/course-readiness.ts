export interface ReadinessLesson {
  title: string;
  contentBlocks: unknown[];
  resourceLinks: { resource: { title: string; scanStatus: string } | null }[];
}

export interface ReadinessModule {
  title: string;
  lessons: ReadinessLesson[];
}

export interface ReadinessInput {
  title: string;
  description: string | null;
  subjectId: string | null;
  educationLevelId: string | null;
  modules: ReadinessModule[];
}

export const MIN_DESCRIPTION_LENGTH = 20;

/** Everything that stops a course from being published. An empty list means it is ready. */
export function readinessIssues(course: ReadinessInput): string[] {
  const issues: string[] = [];
  if (!course.title.trim()) issues.push('Add a course title.');
  if ((course.description?.trim().length ?? 0) < MIN_DESCRIPTION_LENGTH) {
    issues.push(`Write a description of at least ${MIN_DESCRIPTION_LENGTH} characters.`);
  }
  if (!course.subjectId) issues.push('Choose a subject.');
  if (!course.educationLevelId) issues.push('Choose an education level.');
  if (course.modules.length === 0) issues.push('Add at least one module.');

  for (const mod of course.modules) {
    if (mod.lessons.length === 0) {
      issues.push(`Module "${mod.title}" has no lessons.`);
    }
    for (const lesson of mod.lessons) {
      if (lesson.contentBlocks.length === 0 && lesson.resourceLinks.length === 0) {
        issues.push(`Lesson "${lesson.title}" has no content.`);
      }
      for (const { resource } of lesson.resourceLinks) {
        if (resource && resource.scanStatus !== 'CLEAN') {
          issues.push(`Resource "${resource.title}" has not passed its security scan.`);
        }
      }
    }
  }
  return issues;
}
