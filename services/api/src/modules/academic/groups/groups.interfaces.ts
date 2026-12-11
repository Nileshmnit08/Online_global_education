export type AcademicGroupType =
  | 'CLASSROOM'
  | 'BATCH'
  | 'COHORT'
  | 'STUDY_GROUP'
  | 'ONE_TO_ONE';

export type AcademicGroupStatus =
  | 'DRAFT'
  | 'ACTIVE'
  | 'FULL'
  | 'COMPLETED'
  | 'ARCHIVED';

export interface AcademicGroupRecord {
  id: string;
  groupCode: string;
  groupName: string;
  groupType: AcademicGroupType;
  institutionId: string | null;
  academicYearId: string | null;
  educationLevelId: string | null;
  gradeId: string | null;
  pathwayId: string | null;
  courseId: string | null;
  subjectId: string | null;
  parentGroupId: string | null;
  description: string | null;
  capacity: number;
  status: AcademicGroupStatus;
  startDate: Date | null;
  endDate: Date | null;
}

export interface GroupMembershipRecord {
  id: string;
  groupId: string;
  studentId: string;
  enrolmentId: string | null;
  membershipRole: 'STUDENT' | 'LEADER';
  joinedAt: Date;
  leftAt: Date | null;
  status: 'PENDING' | 'ACTIVE' | 'TRANSFERRED' | 'REMOVED';
}

export interface GroupInstructorRecord {
  id: string;
  groupId: string;
  instructorId: string;
  instructorRole: 'PRIMARY' | 'ASSISTANT' | 'SUBSTITUTE';
  assignedFrom: Date;
  assignedTo: Date | null;
  status: 'ACTIVE' | 'INACTIVE';
  assignedBy: string | null;
}

export interface GroupSubjectRecord {
  id: string;
  groupId: string;
  subjectId: string;
  courseId: string | null;
  instructorId: string | null;
  status: string;
}

export interface GroupTransferRecord {
  id: string;
  studentId: string;
  fromGroupId: string | null;
  toGroupId: string;
  transferDate: Date;
  reason: string | null;
  approvedBy: string | null;
}

export interface GroupQueryFilter {
  search?: string;
  groupType?: AcademicGroupType;
  institutionId?: string;
  academicYearId?: string;
  status?: AcademicGroupStatus;
  page?: number;
  limit?: number;
}

export const GROUPS_REPOSITORY = Symbol('GROUPS_REPOSITORY');

export interface IGroupsRepository {
  listGroups(filter: GroupQueryFilter): Promise<{ items: AcademicGroupRecord[]; total: number }>;
  findGroupById(id: string): Promise<AcademicGroupRecord | null>;
  createGroup(
    input: Omit<AcademicGroupRecord, 'id'>,
    settings?: { allowSelfJoin?: boolean; requireApproval?: boolean; visibility?: string },
  ): Promise<AcademicGroupRecord>;
  updateGroup(
    id: string,
    input: Partial<Omit<AcademicGroupRecord, 'id' | 'groupCode'>>,
  ): Promise<AcademicGroupRecord>;

  countActiveMembers(groupId: string): Promise<number>;
  findActiveMembership(groupId: string, studentId: string): Promise<GroupMembershipRecord | null>;
  listMembershipsByGroup(groupId: string): Promise<GroupMembershipRecord[]>;
  listGroupsForStudent(studentId: string): Promise<AcademicGroupRecord[]>;
  listGroupsForInstructor(instructorId: string): Promise<AcademicGroupRecord[]>;
  allocateStudent(input: {
    groupId: string;
    studentId: string;
    enrolmentId: string | null;
    membershipRole: 'STUDENT' | 'LEADER';
  }): Promise<GroupMembershipRecord>;
  removeStudent(groupId: string, studentId: string): Promise<boolean>;

  transferStudent(input: {
    fromGroupId: string;
    toGroupId: string;
    studentId: string;
    enrolmentId: string | null;
    reason: string | null;
    approvedBy: string;
  }): Promise<GroupTransferRecord>;

  assignInstructor(input: Omit<GroupInstructorRecord, 'id'>): Promise<GroupInstructorRecord>;
  removeInstructor(groupId: string, instructorId: string): Promise<boolean>;
  listInstructors(groupId: string): Promise<GroupInstructorRecord[]>;

  mapSubject(input: Omit<GroupSubjectRecord, 'id'>): Promise<GroupSubjectRecord>;
  listSubjects(groupId: string): Promise<GroupSubjectRecord[]>;
}
