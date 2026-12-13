export type EnrolmentType = 'INSTITUTION' | 'DIRECT';
export type EnrolmentStatus = 'PENDING' | 'ACTIVE' | 'COMPLETED' | 'WITHDRAWN';
export type CourseEnrolmentSource = 'INSTITUTION' | 'DIRECT' | 'ADMIN';

export interface StudentEnrolmentRecord {
  id: string;
  studentId: string;
  institutionId: string | null;
  academicYearId: string | null;
  curriculumId: string | null;
  pathwayId: string;
  educationLevelId: string;
  gradeId: string | null;
  enrolmentNumber: string;
  enrolmentType: EnrolmentType;
  enrolmentDate: Date;
  status: EnrolmentStatus;
  approvedBy: string | null;
  approvedAt: Date | null;
  createdAt: Date;
}

export interface StudentSubjectEnrolmentRecord {
  id: string;
  studentEnrolmentId: string;
  subjectId: string;
  isMandatory: boolean;
  status: string;
  enrolledAt: Date;
}

export interface StudentCourseEnrolmentRecord {
  id: string;
  studentId: string;
  studentEnrolmentId: string | null;
  courseId: string;
  courseVersionId: string | null;
  enrolmentSource: CourseEnrolmentSource;
  startDate: Date;
  expectedEndDate: Date | null;
  actualEndDate: Date | null;
  status: string;
  createdAt: Date;
}

export interface AcademicTransferRecord {
  id: string;
  studentEnrolmentId: string;
  fromClassId: string | null;
  toClassId: string;
  transferDate: Date;
  transferReason: string | null;
  approvedBy: string | null;
  createdAt: Date;
}

export interface EnrolmentSearchFilter {
  institutionId?: string;
  academicYearId?: string;
  status?: string;
  studentId?: string;
  page?: number;
  limit?: number;
}

export const ENROLMENT_REPOSITORY = Symbol('ENROLMENT_REPOSITORY');

/** Course facts shown beside an enrolment, also for courses no longer in the public catalogue. */
export interface EnrolledCourseSummary {
  id: string;
  title: string;
  status: string;
  subjectName: string | null;
  educationLevelName: string | null;
  estimatedHours: number;
}

/** A student holds at most one course enrolment in these states. */
export const OPEN_COURSE_ENROLMENT_STATUSES = ['PENDING', 'ACTIVE', 'COMPLETED'];

export interface IEnrolmentRepository {
  findActiveEnrolmentConflict(input: {
    studentId: string;
    pathwayId: string;
    educationLevelId: string;
    academicYearId: string | null;
  }): Promise<StudentEnrolmentRecord | null>;
  createEnrolment(input: {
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
  }): Promise<StudentEnrolmentRecord>;
  findEnrolmentById(id: string): Promise<StudentEnrolmentRecord | null>;
  listEnrolmentsByStudent(studentId: string): Promise<StudentEnrolmentRecord[]>;
  searchEnrolments(filter: EnrolmentSearchFilter): Promise<{ items: StudentEnrolmentRecord[]; total: number }>;
  updateEnrolmentStatus(
    id: string,
    status: EnrolmentStatus,
    approvedBy: string | null,
  ): Promise<StudentEnrolmentRecord>;

  addSubjectEnrolments(
    studentEnrolmentId: string,
    subjects: Array<{ subjectId: string; isMandatory: boolean }>,
  ): Promise<StudentSubjectEnrolmentRecord[]>;
  listSubjectEnrolments(studentEnrolmentId: string): Promise<StudentSubjectEnrolmentRecord[]>;

  findActiveCourseEnrolment(studentId: string, courseId: string): Promise<StudentCourseEnrolmentRecord | null>;
  findCourseEnrolment(id: string): Promise<StudentCourseEnrolmentRecord | null>;
  hasPublishedVersion(courseId: string): Promise<boolean>;
  describeCourses(courseIds: string[]): Promise<EnrolledCourseSummary[]>;
  /** Marks the student's own open, direct enrolment DROPPED; null if it was no longer in that state. */
  dropCourseEnrolment(id: string, studentId: string): Promise<StudentCourseEnrolmentRecord | null>;
  /** Creates the enrolment unless an open one already exists, in which case it returns null. */
  createCourseEnrolment(input: {
    studentId: string;
    studentEnrolmentId: string | null;
    courseId: string;
    courseVersionId: string | null;
    enrolmentSource: CourseEnrolmentSource;
    status: string;
  }): Promise<StudentCourseEnrolmentRecord | null>;
  listCourseEnrolmentsByStudent(studentId: string): Promise<StudentCourseEnrolmentRecord[]>;

  transferStudentClass(input: {
    studentEnrolmentId: string;
    toClassId: string;
    academicYearId: string;
    transferReason: string | null;
    approvedBy: string;
  }): Promise<AcademicTransferRecord>;

  isVerifiedParentOf(parentUserId: string, studentUserId: string): Promise<boolean>;
}
