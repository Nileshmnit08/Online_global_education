import { randomUUID } from 'crypto';
import {
  AcademicTransferRecord,
  CourseEnrolmentSource,
  EnrolmentSearchFilter,
  EnrolmentStatus,
  EnrolmentType,
  IEnrolmentRepository,
  StudentCourseEnrolmentRecord,
  StudentEnrolmentRecord,
  StudentSubjectEnrolmentRecord,
} from '../interfaces/enrolment.interfaces';

export class InMemoryEnrolmentRepository implements IEnrolmentRepository {
  public enrolments: StudentEnrolmentRecord[] = [];
  public subjectEnrolments: StudentSubjectEnrolmentRecord[] = [];
  public courseEnrolments: StudentCourseEnrolmentRecord[] = [];
  public classAssignments: Array<{
    id: string;
    studentEnrolmentId: string;
    classId: string;
    academicYearId: string;
    status: string;
  }> = [];
  public transfers: AcademicTransferRecord[] = [];
  public parentLinks = new Set<string>(); // `${parentUserId}:${studentUserId}`

  async findActiveEnrolmentConflict(input: {
    studentId: string;
    pathwayId: string;
    educationLevelId: string;
    academicYearId: string | null;
  }) {
    return (
      this.enrolments.find(
        (e) =>
          e.studentId === input.studentId &&
          e.pathwayId === input.pathwayId &&
          e.educationLevelId === input.educationLevelId &&
          e.academicYearId === input.academicYearId &&
          (e.status === 'PENDING' || e.status === 'ACTIVE'),
      ) ?? null
    );
  }

  async createEnrolment(input: {
    studentId: string;
    institutionId: string | null;
    academicYearId: string | null;
    curriculumId: string | null;
    pathwayId: string;
    educationLevelId: string;
    gradeId: string | null;
    enrolmentNumber: string;
    enrolmentType: EnrolmentType;
    status: EnrolmentStatus;
    approvedBy: string | null;
    approvedAt: Date | null;
    classId?: string | null;
  }): Promise<StudentEnrolmentRecord> {
    const rec: StudentEnrolmentRecord = {
      id: randomUUID(),
      studentId: input.studentId,
      institutionId: input.institutionId,
      academicYearId: input.academicYearId,
      curriculumId: input.curriculumId,
      pathwayId: input.pathwayId,
      educationLevelId: input.educationLevelId,
      gradeId: input.gradeId,
      enrolmentNumber: input.enrolmentNumber,
      enrolmentType: input.enrolmentType,
      enrolmentDate: new Date(),
      status: input.status,
      approvedBy: input.approvedBy,
      approvedAt: input.approvedAt,
      createdAt: new Date(),
    };
    this.enrolments.push(rec);
    if (input.classId && input.academicYearId) {
      this.classAssignments.push({
        id: randomUUID(),
        studentEnrolmentId: rec.id,
        classId: input.classId,
        academicYearId: input.academicYearId,
        status: 'ACTIVE',
      });
    }
    return rec;
  }

  async findEnrolmentById(id: string) {
    return this.enrolments.find((e) => e.id === id) ?? null;
  }

  async listEnrolmentsByStudent(studentId: string) {
    return this.enrolments.filter((e) => e.studentId === studentId);
  }

  async searchEnrolments(filter: EnrolmentSearchFilter) {
    const items = this.enrolments.filter(
      (e) =>
        (!filter.institutionId || e.institutionId === filter.institutionId) &&
        (!filter.academicYearId || e.academicYearId === filter.academicYearId) &&
        (!filter.status || e.status === filter.status) &&
        (!filter.studentId || e.studentId === filter.studentId),
    );
    return { items, total: items.length };
  }

  async updateEnrolmentStatus(
    id: string,
    status: EnrolmentStatus,
    approvedBy: string | null,
  ) {
    const rec = this.enrolments.find((e) => e.id === id)!;
    rec.status = status;
    if (approvedBy) {
      rec.approvedBy = approvedBy;
      rec.approvedAt = new Date();
    }
    return rec;
  }

  async addSubjectEnrolments(
    studentEnrolmentId: string,
    subjects: Array<{ subjectId: string; isMandatory: boolean }>,
  ) {
    const created: StudentSubjectEnrolmentRecord[] = [];
    for (const s of subjects) {
      const rec: StudentSubjectEnrolmentRecord = {
        id: randomUUID(),
        studentEnrolmentId,
        subjectId: s.subjectId,
        isMandatory: s.isMandatory,
        status: 'ACTIVE',
        enrolledAt: new Date(),
      };
      this.subjectEnrolments.push(rec);
      created.push(rec);
    }
    return created;
  }

  async listSubjectEnrolments(studentEnrolmentId: string) {
    return this.subjectEnrolments.filter(
      (s) => s.studentEnrolmentId === studentEnrolmentId,
    );
  }

  async findActiveCourseEnrolment(studentId: string, courseId: string) {
    return (
      this.courseEnrolments.find(
        (c) =>
          c.studentId === studentId &&
          c.courseId === courseId &&
          (c.status === 'PENDING' || c.status === 'ACTIVE' || c.status === 'COMPLETED'),
      ) ?? null
    );
  }

  async findCourseEnrolment(id: string) {
    return this.courseEnrolments.find((c) => c.id === id) ?? null;
  }

  /** Courses a test wants to treat as having nothing published. */
  public unpublishedVersions = new Set<string>();

  async hasPublishedVersion(courseId: string) {
    return !this.unpublishedVersions.has(courseId);
  }

  async describeCourses(courseIds: string[]) {
    return courseIds.map((id) => ({
      id, title: 'Course', status: 'PUBLISHED', subjectName: null, educationLevelName: null, estimatedHours: 0,
    }));
  }

  async dropCourseEnrolment(id: string, studentId: string) {
    const rec = this.courseEnrolments.find(
      (c) => c.id === id && c.studentId === studentId && c.enrolmentSource === 'DIRECT' && (c.status === 'PENDING' || c.status === 'ACTIVE'),
    );
    if (!rec) return null;
    rec.status = 'DROPPED';
    rec.actualEndDate = new Date();
    return rec;
  }

  async createCourseEnrolment(input: {
    studentId: string;
    studentEnrolmentId: string | null;
    courseId: string;
    courseVersionId: string | null;
    enrolmentSource: CourseEnrolmentSource;
    status: string;
  }): Promise<StudentCourseEnrolmentRecord | null> {
    if (await this.findActiveCourseEnrolment(input.studentId, input.courseId)) return null;
    const rec: StudentCourseEnrolmentRecord = {
      id: randomUUID(),
      studentId: input.studentId,
      studentEnrolmentId: input.studentEnrolmentId,
      courseId: input.courseId,
      courseVersionId: input.courseVersionId,
      enrolmentSource: input.enrolmentSource,
      startDate: new Date(),
      expectedEndDate: null,
      actualEndDate: null,
      status: input.status,
      createdAt: new Date(),
    };
    this.courseEnrolments.push(rec);
    return rec;
  }

  async listCourseEnrolmentsByStudent(studentId: string) {
    return this.courseEnrolments.filter((c) => c.studentId === studentId);
  }

  async transferStudentClass(input: {
    studentEnrolmentId: string;
    toClassId: string;
    academicYearId: string;
    transferReason: string | null;
    approvedBy: string;
  }): Promise<AcademicTransferRecord> {
    const current = this.classAssignments.find(
      (a) => a.studentEnrolmentId === input.studentEnrolmentId && a.status === 'ACTIVE',
    );
    if (current) current.status = 'TRANSFERRED';

    this.classAssignments.push({
      id: randomUUID(),
      studentEnrolmentId: input.studentEnrolmentId,
      classId: input.toClassId,
      academicYearId: input.academicYearId,
      status: 'ACTIVE',
    });

    const transfer: AcademicTransferRecord = {
      id: randomUUID(),
      studentEnrolmentId: input.studentEnrolmentId,
      fromClassId: current?.classId ?? null,
      toClassId: input.toClassId,
      transferDate: new Date(),
      transferReason: input.transferReason,
      approvedBy: input.approvedBy,
      createdAt: new Date(),
    };
    this.transfers.push(transfer);
    return transfer;
  }

  async isVerifiedParentOf(parentUserId: string, studentUserId: string) {
    return this.parentLinks.has(`${parentUserId}:${studentUserId}`);
  }
}
