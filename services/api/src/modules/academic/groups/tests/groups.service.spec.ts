import { BadRequestException, ConflictException, ForbiddenException } from '@nestjs/common';
import { InMemoryAuthorizationRepository } from '../../../authorization/tests/in-memory-authorization.repository';
import { AuthenticatedUser } from '../../../identity/interfaces/identity.interfaces';
import { GroupsService } from '../groups.service';
import { InMemoryGroupsRepository } from './in-memory-groups.repository';

describe('GroupsService (EDU-017 Unit & Business Logic Tests)', () => {
  let repo: InMemoryGroupsRepository;
  let service: GroupsService;

  const admin: AuthenticatedUser = {
    userId: 'admin-1',
    sessionId: 's1',
    roles: ['SUPER_ADMIN'],
    email: 'admin@example.com',
    mobileNumber: null,
  };

  const instAdminA: AuthenticatedUser = {
    userId: 'ia-a',
    sessionId: 's2',
    roles: ['INSTITUTION_ADMIN'],
    email: 'ia@schoola.edu',
    mobileNumber: null,
  };

  beforeEach(() => {
    repo = new InMemoryGroupsRepository();
    service = new GroupsService(repo, new InMemoryAuthorizationRepository());
  });

  it('creates all group types, enforces ONE_TO_ONE capacity=1, prevents duplicates, and preserves transfer history', async () => {
    const clsA = await service.createGroup(admin, {
      groupCode: 'CLS_10_A',
      groupName: 'Class 10-A',
      groupType: 'CLASSROOM',
      institutionId: 'inst-a',
      capacity: 2,
    });
    const clsB = await service.createGroup(admin, {
      groupCode: 'CLS_10_B',
      groupName: 'Class 10-B',
      groupType: 'CLASSROOM',
      institutionId: 'inst-a',
      capacity: 2,
    });
    const oneToOne = await service.createGroup(admin, {
      groupCode: 'OTO_1',
      groupName: '1-on-1 Math',
      groupType: 'ONE_TO_ONE',
      capacity: 10, // Must clamp to 1
    });
    expect(oneToOne.capacity).toBe(1);

    await service.activateGroup(admin, clsA.id);
    await service.activateGroup(admin, clsB.id);

    await service.allocateStudents(admin, clsA.id, {
      students: [{ studentId: 'stu-1' }, { studentId: 'stu-2' }],
    });
    // Group becomes FULL at capacity 2
    expect((await repo.findGroupById(clsA.id))!.status).toBe('FULL');

    // Duplicate or over-capacity rejected
    await expect(
      service.allocateStudents(admin, clsA.id, { students: [{ studentId: 'stu-3' }] }),
    ).rejects.toThrow(BadRequestException);

    // Transfer stu-1 from Class 10-A -> Class 10-B preserves historical membership
    await service.transferStudent(admin, clsA.id, {
      studentId: 'stu-1',
      toGroupId: clsB.id,
      reason: 'Section rebalancing',
    });

    const clsAMembers = await repo.listMembershipsByGroup(clsA.id);
    expect(clsAMembers.find((m) => m.studentId === 'stu-1')?.status).toBe('TRANSFERRED');
    const clsBMembers = await repo.listMembershipsByGroup(clsB.id);
    expect(clsBMembers.find((m) => m.studentId === 'stu-1')?.status).toBe('ACTIVE');

    // Duplicate active membership in clsB rejected
    await expect(
      service.allocateStudents(admin, clsB.id, { students: [{ studentId: 'stu-1' }] }),
    ).rejects.toThrow(ConflictException);
  });

  it('prevents circular parent-groups, self-assigned instructors, and cross-institution access', async () => {
    const g1 = await service.createGroup(
      instAdminA,
      {
        groupCode: 'G1',
        groupName: 'G1',
        groupType: 'CLASSROOM',
        institutionId: 'inst-a',
      },
      'inst-a',
    );
    const g2 = await service.createGroup(
      instAdminA,
      {
        groupCode: 'G2',
        groupName: 'G2',
        groupType: 'STUDY_GROUP',
        institutionId: 'inst-a',
        parentGroupId: g1.id,
      },
      'inst-a',
    );

    await expect(
      service.updateGroup(instAdminA, g1.id, { parentGroupId: g2.id }, 'inst-a'),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.assignInstructor(
        instAdminA,
        g1.id,
        { instructorId: instAdminA.userId, instructorRole: 'PRIMARY' },
        'inst-a',
      ),
    ).rejects.toThrow(ForbiddenException);

    await expect(
      service.activateGroup(instAdminA, g1.id, 'inst-b'),
    ).rejects.toThrow(ForbiddenException);
  });
});
