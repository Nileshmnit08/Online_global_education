import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import {
  AcademicTransferRecord,
  CourseEnrolmentSource,
  ENROLMENT_REPOSITORY,
  EnrolmentSearchFilter,
  EnrolmentStatus,
  EnrolmentType,
  IEnrolmentRepository,
  OPEN_COURSE_ENROLMENT_STATUSES,
  StudentCourseEnrolmentRecord,
  StudentEnrolmentRecord,
  StudentSubjectEnrolmentRecord,
} from './interfaces/enrolment.interfaces';

@Injectable()
export class EnrolmentRepository implements IEnrolmentRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findActiveEnrolmentConflict(input: {
    studentId: string;
    pathwayId: string;
    educationLevelId: string;
    academicYearId: string | null;
  }) {
    return (await this.prisma.studentEnrolment.findFirst({
      where: {
        studentId: input.studentId,
        pathwayId: input.pathwayId,
        educationLevelId: input.educationLevelId,
        academicYearId: input.academicYearId,
        status: { in: ['PENDING', 'ACTIVE'] },
      },
    })) as StudentEnrolmentRecord | null;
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
    return this.prisma.$transaction(async (tx) => {
      const enrolment = await tx.studentEnrolment.create({
        data: {
          studentId: input.studentId,
          institutionId: input.institutionId,
          academicYearId: input.academicYearId,
          curriculumId: input.curriculumId,
          pathwayId: input.pathwayId,
          educationLevelId: input.educationLevelId,
          gradeId: input.gradeId,
          enrolmentNumber: input.enrolmentNumber,
          enrolmentType: input.enrolmentType,
          status: input.status,
          approvedBy: input.approvedBy,
          approvedAt: input.approvedAt,
        },
      });

      if (input.classId && input.academicYearId) {
        await tx.studentClassAssignment.create({
          data: {
            studentEnrolmentId: enrolment.id,
            classId: input.classId,
            academicYearId: input.academicYearId,
            status: 'ACTIVE',
          },
        });
      }

      return enrolment as StudentEnrolmentRecord;
    });
  }

  async findEnrolmentById(id: string) {
    return (await this.prisma.studentEnrolment.findUnique({
      where: { id },
    })) as StudentEnrolmentRecord | null;
  }

  async listEnrolmentsByStudent(studentId: string) {
    return (await this.prisma.studentEnrolment.findMany({
      where: { studentId },
      orderBy: { createdAt: 'desc' },
    })) as StudentEnrolmentRecord[];
  }

  async searchEnrolments(filter: EnrolmentSearchFilter) {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 20;
    const where: Prisma.StudentEnrolmentWhereInput = {
      ...(filter.institutionId ? { institutionId: filter.institutionId } : {}),
      ...(filter.academicYearId ? { academicYearId: filter.academicYearId } : {}),
      ...(filter.status ? { status: filter.status } : {}),
      ...(filter.studentId ? { studentId: filter.studentId } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.studentEnrolment.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.studentEnrolment.count({ where }),
    ]);
    return { items: items as StudentEnrolmentRecord[], total };
  }

  async updateEnrolmentStatus(
    id: string,
    status: EnrolmentStatus,
    approvedBy: string | null,
  ) {
    return (await this.prisma.studentEnrolment.update({
      where: { id },
      data: {
        status,
        ...(approvedBy ? { approvedBy, approvedAt: new Date() } : {}),
      },
    })) as StudentEnrolmentRecord;
  }

  async addSubjectEnrolments(
    studentEnrolmentId: string,
    subjects: Array<{ subjectId: string; isMandatory: boolean }>,
  ): Promise<StudentSubjectEnrolmentRecord[]> {
    const results: StudentSubjectEnrolmentRecord[] = [];
    for (const s of subjects) {
      const rec = await this.prisma.studentSubjectEnrolment.upsert({
        where: {
          studentEnrolmentId_subjectId: {
            studentEnrolmentId,
            subjectId: s.subjectId,
          },
        },
        create: {
          studentEnrolmentId,
          subjectId: s.subjectId,
          isMandatory: s.isMandatory,
          status: 'ACTIVE',
        },
        update: { status: 'ACTIVE', isMandatory: s.isMandatory },
      });
      results.push(rec);
    }
    return results;
  }

  listSubjectEnrolments(studentEnrolmentId: string) {
    return this.prisma.studentSubjectEnrolment.findMany({
      where: { studentEnrolmentId },
    });
  }

  async findActiveCourseEnrolment(studentId: string, courseId: string) {
    return (await this.prisma.studentCourseEnrolment.findFirst({
      where: {
        studentId,
        courseId,
        status: { in: OPEN_COURSE_ENROLMENT_STATUSES },
      },
    })) as StudentCourseEnrolmentRecord | null;
  }

  async findCourseEnrolment(id: string) {
    return (await this.prisma.studentCourseEnrolment.findUnique({
      where: { id },
    })) as StudentCourseEnrolmentRecord | null;
  }

  async hasPublishedVersion(courseId: string) {
    return (await this.prisma.courseVersion.count({ where: { courseId, status: 'PUBLISHED' } })) > 0;
  }

  async describeCourses(courseIds: string[]) {
    const rows = await this.prisma.course.findMany({
      where: { id: { in: courseIds } },
      include: { subject: true, educationLevel: true },
    });
    return rows.map((c) => ({
      id: c.id,
      title: c.title,
      status: c.status,
      subjectName: c.subject?.name ?? null,
      educationLevelName: c.educationLevel?.name ?? null,
      estimatedHours: Number(c.estimatedDurationHours),
    }));
  }

  async dropCourseEnrolment(id: string, studentId: string) {
    const { count } = await this.prisma.studentCourseEnrolment.updateMany({
      where: { id, studentId, enrolmentSource: 'DIRECT', status: { in: ['PENDING', 'ACTIVE'] } },
      data: { status: 'DROPPED', actualEndDate: new Date() },
    });
    return count ? this.findCourseEnrolment(id) : null;
  }

  async createCourseEnrolment(input: {
    studentId: string;
    studentEnrolmentId: string | null;
    courseId: string;
    courseVersionId: string | null;
    enrolmentSource: CourseEnrolmentSource;
    status: string;
  }) {
    // No unique index covers (student, course), so two simultaneous requests are serialised here.
    return this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${input.studentId}), hashtext(${input.courseId}))`;
      const open = await tx.studentCourseEnrolment.count({
        where: {
          studentId: input.studentId,
          courseId: input.courseId,
          status: { in: OPEN_COURSE_ENROLMENT_STATUSES },
        },
      });
      if (open) return null;
      return (await tx.studentCourseEnrolment.create({ data: input })) as StudentCourseEnrolmentRecord;
    });
  }

  async listCourseEnrolmentsByStudent(studentId: string) {
    return (await this.prisma.studentCourseEnrolment.findMany({
      where: { studentId },
      orderBy: { createdAt: 'desc' },
    })) as StudentCourseEnrolmentRecord[];
  }

  async transferStudentClass(input: {
    studentEnrolmentId: string;
    toClassId: string;
    academicYearId: string;
    transferReason: string | null;
    approvedBy: string;
  }): Promise<AcademicTransferRecord> {
    return this.prisma.$transaction(async (tx) => {
      const current = await tx.studentClassAssignment.findFirst({
        where: {
          studentEnrolmentId: input.studentEnrolmentId,
          status: 'ACTIVE',
        },
      });

      if (current) {
        await tx.studentClassAssignment.update({
          where: { id: current.id },
          data: { status: 'TRANSFERRED' },
        });
      }

      await tx.studentClassAssignment.create({
        data: {
          studentEnrolmentId: input.studentEnrolmentId,
          classId: input.toClassId,
          academicYearId: input.academicYearId,
          status: 'ACTIVE',
        },
      });

      return tx.academicTransfer.create({
        data: {
          studentEnrolmentId: input.studentEnrolmentId,
          fromClassId: current?.classId ?? null,
          toClassId: input.toClassId,
          transferReason: input.transferReason,
          approvedBy: input.approvedBy,
        },
      });
    });
  }

  async isVerifiedParentOf(_parentUserId: string, _studentUserId: string): Promise<boolean> {
    const rows = await this.prisma.$queryRaw<Array<{ cnt: bigint }>>`
      SELECT count(*) AS cnt
      FROM parent_student_relationships psr
      JOIN parents p ON p.id = psr.parent_id
      JOIN students s ON s.id = psr.student_id
      WHERE p.user_id = ${_parentUserId}::uuid
        AND s.user_id = ${_studentUserId}::uuid
        AND psr.status = 'ACTIVE'
    `;
    return Number(rows[0]?.cnt ?? 0) > 0;
  }
}

export { ENROLMENT_REPOSITORY };
