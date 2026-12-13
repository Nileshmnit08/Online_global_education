import { LearningDeliveryService } from '../learning-delivery.service';

const row = (courseVersionId: string, completedLessons: number) => ({
  courseId: 'c1', courseVersionId, totalRequiredLessons: 2, completedLessons, progressPercentage: completedLessons * 50,
  courseStatus: completedLessons === 2 ? 'COMPLETED' : 'IN_PROGRESS', lastAccessedLessonId: null, lastAccessedAt: new Date(),
});

function service(rows: ReturnType<typeof row>[]) {
  const delivery = { listEnrolledCourseIds: async () => ['c1'], listCourseProgressByStudent: async () => rows };
  const content = {
    getCourseCatalogueItem: async () => ({ id: 'c1', publishedVersionId: 'v2' }),
    listModulesByVersion: async () => [{ id: 'm1' }],
    listLessonsByModule: async () => [{ id: 'l1', isMandatory: true }, { id: 'l2', isMandatory: true }],
  };
  return new LearningDeliveryService(delivery as never, content as never, {} as never, {} as never);
}
const actor = { userId: 's1', roles: ['STUDENT'] } as never;

describe('course list progress after a course is republished', () => {
  it('ignores progress recorded against an earlier version, whatever order the rows come in', async () => {
    for (const rows of [[row('v2', 1), row('v1', 2)], [row('v1', 2), row('v2', 1)]]) {
      const [course] = await service(rows).listEnrolledCourses(actor);
      expect(course).toMatchObject({ completedLessons: 1, progressPercentage: 50, courseStatus: 'IN_PROGRESS' });
    }
  });

  it('shows a new version as not started until it is opened', async () => {
    const [course] = await service([row('v1', 2)]).listEnrolledCourses(actor);
    expect(course).toMatchObject({ completedLessons: 0, progressPercentage: 0, courseStatus: 'NOT_STARTED', totalRequiredLessons: 2 });
  });
});
