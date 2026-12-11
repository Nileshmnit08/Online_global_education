import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { InMemoryCalendarRepository } from '../../academic/calendar/tests/in-memory-calendar.repository';
import { InMemoryGroupsRepository } from '../../academic/groups/tests/in-memory-groups.repository';
import { InMemoryAcademicRepository } from '../../academic/tests/in-memory-academic.repository';
import { InMemoryEnrolmentRepository } from '../../enrolments/tests/in-memory-enrolment.repository';
import { InMemoryIdentityRepository } from '../../identity/tests/in-memory-identity.repository';
import { InMemoryUsersRepository } from '../../users/tests/in-memory-users.repository';
import { ParentsService } from '../parents.service';
import { InMemoryParentsRepository } from './in-memory-parents.repository';

describe('EDU-020: ParentsService Unit Tests', () => {
  let service: ParentsService;
  let identityRepo: InMemoryIdentityRepository;
  let parentUserId: string;
  let secondGuardianId: string;
  let studentOneId: string;
  let studentTwoId: string;

  beforeEach(async () => {
    identityRepo = new InMemoryIdentityRepository();
    const usersRepo = new InMemoryUsersRepository(identityRepo);
    const parentsRepo = new InMemoryParentsRepository();
    const enrolmentRepo = new InMemoryEnrolmentRepository();
    const academicRepo = new InMemoryAcademicRepository();
    const calendarRepo = new InMemoryCalendarRepository();
    const groupsRepo = new InMemoryGroupsRepository();

    service = new ParentsService(
      parentsRepo,
      identityRepo,
      usersRepo,
      enrolmentRepo,
      academicRepo,
      calendarRepo,
      groupsRepo,
    );

    const parent = await identityRepo.createUserWithRoles({
      email: 'mother@example.com',
      normalizedEmail: 'mother@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['PARENT'],
    });
    const father = await identityRepo.createUserWithRoles({
      email: 'father@example.com',
      normalizedEmail: 'father@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['PARENT'],
    });
    const s1 = await identityRepo.createUserWithRoles({
      email: 'child1@example.com',
      normalizedEmail: 'child1@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['STUDENT'],
    });
    const s2 = await identityRepo.createUserWithRoles({
      email: 'child2@example.com',
      normalizedEmail: 'child2@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['STUDENT'],
    });

    parentUserId = parent.id;
    secondGuardianId = father.id;
    studentOneId = s1.id;
    studentTwoId = s2.id;
  });

  it('prevents student enumeration on unknown email and blocks unverified dashboard access', async () => {
    const unknownInvite = await service.createInvitation(parentUserId, {
      direction: 'PARENT_TO_STUDENT',
      targetEmail: 'nonexistent-student@example.com',
      relationshipType: 'MOTHER',
    });
    expect(unknownInvite.dispatched).toBe(true);
    expect((unknownInvite as { invitationId?: string }).invitationId).toBeUndefined();

    await expect(service.getChildDashboard(parentUserId, studentOneId)).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('links multiple children and multiple guardians with explicit verification and consent', async () => {
    const inv1 = await service.createInvitation(parentUserId, {
      direction: 'PARENT_TO_STUDENT',
      targetEmail: 'child1@example.com',
      relationshipType: 'MOTHER',
      isPrimaryGuardian: true,
    });
    const accepted1 = await service.acceptInvitation(studentOneId, {
      invitationToken: inv1.invitationToken!,
    });
    // Cannot reuse token
    await expect(
      service.acceptInvitation(studentOneId, { invitationToken: inv1.invitationToken! }),
    ).rejects.toThrow(BadRequestException);

    // Still pending verification -> dashboard blocked
    await expect(service.getChildDashboard(parentUserId, studentOneId)).rejects.toThrow(
      ForbiddenException,
    );

    const verified1 = await service.verifyRelationship(
      studentOneId,
      ['STUDENT'],
      accepted1.relationshipId,
      { grantConsent: true, jurisdictionCode: 'IN' },
    );
    expect(verified1.accessStatus).toBe('ACTIVE');

    // Link second child
    const inv2 = await service.createInvitation(parentUserId, {
      direction: 'PARENT_TO_STUDENT',
      targetEmail: 'child2@example.com',
      relationshipType: 'MOTHER',
    });
    const accepted2 = await service.acceptInvitation(studentTwoId, {
      invitationToken: inv2.invitationToken!,
    });
    await service.verifyRelationship(studentTwoId, ['STUDENT'], accepted2.relationshipId, {
      grantConsent: true,
    });

    // Student invites second guardian (Father)
    const invFather = await service.createInvitation(studentOneId, {
      direction: 'STUDENT_TO_PARENT',
      targetEmail: 'father@example.com',
      relationshipType: 'FATHER',
    });
    const acceptedFather = await service.acceptInvitation(secondGuardianId, {
      invitationToken: invFather.invitationToken!,
    });
    await service.verifyRelationship(studentOneId, ['STUDENT'], acceptedFather.relationshipId, {
      grantConsent: true,
    });

    const children = await service.listLinkedChildren(parentUserId);
    expect(children.children).toHaveLength(2);

    const dashboard = await service.getChildDashboard(parentUserId, studentOneId);
    expect(dashboard.financialInfo.status).toBe('RESTRICTED');
    expect(dashboard.attendance.status).toBe('RESTRICTED');
    expect(dashboard.learningProgress.status).toBe('NOT_INTEGRATED');
  });

  it('prevents guardians from granting themselves permissions and revokes access on consent withdrawal or revoke', async () => {
    const inv = await service.createInvitation(parentUserId, {
      direction: 'PARENT_TO_STUDENT',
      targetEmail: 'child1@example.com',
      relationshipType: 'MOTHER',
    });
    const accepted = await service.acceptInvitation(studentOneId, {
      invitationToken: inv.invitationToken!,
    });
    await service.verifyRelationship(studentOneId, ['STUDENT'], accepted.relationshipId, {
      grantConsent: true,
    });

    // Guardian cannot grant themselves VIEW_FEES
    await expect(
      service.updateChildPermissions(parentUserId, ['PARENT'], studentOneId, {
        permissions: [{ permissionCode: 'VIEW_FEES', permissionStatus: 'GRANTED' }],
      }),
    ).rejects.toThrow(ForbiddenException);

    // Consent withdrawal immediately revokes permissions
    await service.recordChildConsent(parentUserId, studentOneId, {
      consentType: 'PARENTAL_LINKING',
      consentVersion: 'v1.0',
      consentStatus: 'WITHDRAWN',
    });
    await expect(service.getChildDashboard(parentUserId, studentOneId)).rejects.toThrow(
      ForbiddenException,
    );

    // Revoke relationship
    await service.revokeChildRelationship(studentOneId, ['STUDENT'], studentOneId, {
      guardianUserId: parentUserId,
      reason: 'Parent access ended',
    });
    await expect(service.getChildDashboard(parentUserId, studentOneId)).rejects.toThrow(
      ForbiddenException,
    );
  });
});
