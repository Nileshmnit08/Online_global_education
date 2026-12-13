import { LearningContentService } from '../learning-content.service';

// The database accepts only these (migration 0024, column renamed in 0029). The in-memory
// repository used elsewhere accepts anything, which is how 'ACTIVE' went unnoticed.
const ALLOWED = ['DRAFT', 'READY', 'ARCHIVED'];

describe('new learning resources', () => {
  it('are saved with a status the database accepts', async () => {
    const saved: string[] = [];
    const repo = {
      createLearningResource: async (input: { status: string }) => { saved.push(input.status); return { id: 'r1', ...input }; },
      appendAuditLog: async () => undefined,
    };
    const storage = { validateSafeExternalUrl: (url: string) => url };
    const service = new LearningContentService(repo as never, storage as never);
    const actor = { userId: 'u1', roles: ['SUPER_ADMIN'] } as never;

    await service.createExternalResource({ resourceType: 'VIDEO', title: 'Clip', externalUrl: 'https://media.example.test/a.mp4' } as never, actor);

    expect(saved).toEqual(['READY']);
    expect(saved.every((status) => ALLOWED.includes(status))).toBe(true);
  });
});
