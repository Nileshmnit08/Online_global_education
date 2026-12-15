import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  AssignmentRecord,
  AssignmentsRepository,
  AssignmentSubmissionRecord,
} from '../../assignments/interfaces/assignments.interfaces';
import { ASSIGNMENTS_REPOSITORY } from '../../assignments/assignments.service';
import { LearningContentRepository } from '../../learning-content/interfaces/learning-content.interfaces';
import { LEARNING_CONTENT_REPOSITORY } from '../../learning-content/learning-content.service';
import { IUsersRepository, USERS_REPOSITORY } from '../../users/interfaces/users.interfaces';
import { IParentsRepository, PARENTS_REPOSITORY } from '../interfaces/parents.interfaces';
import {
  AssignmentSummaryProvider,
  AssignmentSummaryResponse,
  MonitoringQueryFilter,
} from '../monitoring/monitoring-providers.interfaces';
import {
  countByStatus,
  deriveProgress,
  inGroup,
  ParentAssignmentGroup,
  ParentAssignmentStatus,
} from './parent-assignment-status';

export interface ParentAssignmentFilter {
  studentId?: string;
  courseId?: string;
  status?: ParentAssignmentStatus;
  group?: ParentAssignmentGroup;
}

export interface ParentAssignmentItem {
  studentId: string;
  studentName: string;
  assignmentId: string;
  title: string;
  courseId: string;
  courseName: string;
  moduleTitle: string | null;
  lessonTitle: string | null;
  assignedAt: string;
  dueAt: string;
  status: ParentAssignmentStatus;
  isLate: boolean;
  submittedAt: string | null;
  /** Null until the tutor has published the evaluation. */
  grade: { marksObtained: number; maximumMarks: number; percentage: number; releasedAt: string } | null;
  feedback: string | null;
}

interface LinkedChild {
  studentId: string;
  studentName: string;
  /** Whether this parent holds VIEW_ASSIGNMENTS for the child. */
  shared: boolean;
}

interface Built {
  item: ParentAssignmentItem;
  assignment: AssignmentRecord;
  handedIn: AssignmentSubmissionRecord | null;
}

type Lookup = (key: string) => Promise<string | null>;

const cached = (load: Lookup): Lookup => {
  const seen = new Map<string, Promise<string | null>>();
  return (key) => {
    if (!seen.has(key)) seen.set(key, load(key));
    return seen.get(key)!;
  };
};

/**
 * The one source of a parent's view of assignments: the list, one assignment and the dashboard
 * figures. It only reads. Every path to a child's data goes through an ACTIVE relationship with a
 * granted VIEW_ASSIGNMENTS permission.
 */
@Injectable()
export class ParentAssignmentsService implements AssignmentSummaryProvider {
  constructor(
    @Inject(PARENTS_REPOSITORY) private readonly parentsRepo: IParentsRepository,
    @Inject(USERS_REPOSITORY) private readonly usersRepo: IUsersRepository,
    @Inject(ASSIGNMENTS_REPOSITORY) private readonly assignmentsRepo: AssignmentsRepository,
    @Inject(LEARNING_CONTENT_REPOSITORY) private readonly contentRepo: LearningContentRepository,
  ) {}

  async listForParent(parentUserId: string, filter: ParentAssignmentFilter, requestId?: string) {
    const linked = await this.linkedChildren(parentUserId);
    // A child ID from the browser only narrows what the server already allows.
    if (filter.studentId) this.assertShared(linked, filter.studentId);

    const names = this.lookups();
    const perChild = await Promise.all(
      linked.map(async (child) => {
        if (!child.shared || (filter.studentId && child.studentId !== filter.studentId)) {
          return { child, items: null };
        }
        const built = await this.build(child, names);
        await this.logAccess(parentUserId, child.studentId, requestId);
        return { child, items: built.map((b) => b.item) };
      }),
    );

    const all = perChild.flatMap((c) => c.items ?? []);
    const courses = [...new Map(all.map((i) => [i.courseId, i.courseName])).entries()]
      .map(([courseId, courseName]) => ({ courseId, courseName }))
      .sort((a, b) => a.courseName.localeCompare(b.courseName));

    const scoped = all.filter((i) => !filter.courseId || i.courseId === filter.courseId);
    const items = scoped
      .filter((i) => !filter.status || i.status === filter.status)
      .filter((i) => !filter.group || inGroup(i.status, filter.group))
      .sort((a, b) => a.dueAt.localeCompare(b.dueAt) || a.studentName.localeCompare(b.studentName));

    return {
      children: perChild.map(({ child, items: own }) => ({
        ...child,
        summary: own ? countByStatus(own.filter((i) => !filter.courseId || i.courseId === filter.courseId)) : null,
      })),
      summary: countByStatus(scoped),
      courses,
      items,
    };
  }

  async getForParent(parentUserId: string, studentId: string, assignmentId: string, requestId?: string) {
    const child = this.assertShared(await this.linkedChildren(parentUserId), studentId);
    // Found only among the child's own published assignments, so any other ID is "not found".
    const found = (await this.build(child, this.lookups(), assignmentId))[0];
    if (!found) throw new NotFoundException('Assignment not found for this child');

    const resources = await this.assignmentsRepo.listAssignmentResources(assignmentId);
    await this.logAccess(parentUserId, studentId, requestId);

    return {
      ...found.item,
      description: found.assignment.description,
      instructions: found.assignment.instructions,
      maximumMarks: found.assignment.maximumMarks,
      allowLateSubmission: found.assignment.allowLateSubmission,
      // Names only: a parent is given no storage key or download link.
      resources: await Promise.all(
        resources.map(async (r) => ({
          title:
            r.displayTitle ??
            (await this.contentRepo.getLearningResourceById(r.resourceId))?.title ??
            'Attachment',
        })),
      ),
      submittedFiles: (found.handedIn?.files ?? []).map((f) => ({ name: f.displayName })),
    };
  }

  /** Dashboard figures for one child. The caller has already checked VIEW_ASSIGNMENTS. */
  async getAssignmentSummary(studentId: string, filter: MonitoringQueryFilter): Promise<AssignmentSummaryResponse> {
    const built = await this.build(
      { studentId, studentName: await this.studentName(studentId), shared: true },
      this.lookups(),
    );
    const from = filter.fromDate ? new Date(filter.fromDate) : null;
    const to = filter.toDate ? new Date(filter.toDate) : null;
    const items = built
      .filter((b) => (!from || b.assignment.dueAt >= from) && (!to || b.assignment.dueAt <= to))
      .map((b) => b.item);

    const counts = countByStatus(items);
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 20;
    return {
      integrationStatus: 'AVAILABLE',
      totalAssigned: counts.total,
      pendingCount: counts.pending,
      submittedCount: counts.submitted,
      evaluatedCount: counts.graded,
      overdueCount: counts.overdue,
      items: items.slice((page - 1) * limit, page * limit).map((i) => ({
        id: i.assignmentId,
        title: i.title,
        subjectOrCourse: i.courseName,
        assignedDate: i.assignedAt,
        dueDate: i.dueAt,
        submissionStatus: i.status,
        marks: i.grade?.marksObtained ?? null,
        maxMarks: i.grade?.maximumMarks ?? null,
        feedback: i.feedback,
      })),
      total: items.length,
      page,
      limit,
      lastUpdatedAt: new Date().toISOString(),
    };
  }

  /** ACTIVE links only: a pending, suspended or revoked link does not even name the child. */
  private async linkedChildren(parentUserId: string): Promise<LinkedChild[]> {
    const relationships = (await this.parentsRepo.listRelationshipsForGuardian(parentUserId)).filter(
      (r) => r.accessStatus === 'ACTIVE',
    );
    return Promise.all(
      relationships.map(async (rel) => ({
        studentId: rel.studentId,
        studentName: await this.studentName(rel.studentId),
        shared: (await this.parentsRepo.getPermissionsForRelationship(rel.id)).some(
          (p) => p.permissionCode === 'VIEW_ASSIGNMENTS' && p.permissionStatus === 'GRANTED',
        ),
      })),
    );
  }

  private assertShared(linked: LinkedChild[], studentId: string): LinkedChild {
    const child = linked.find((c) => c.studentId === studentId);
    if (!child) throw new ForbiddenException('Active verified guardian relationship required');
    if (!child.shared) throw new ForbiddenException('Missing required guardian permission: VIEW_ASSIGNMENTS');
    return child;
  }

  private async studentName(studentId: string): Promise<string> {
    const profile = await this.usersRepo.getProfileByUserId(studentId);
    return profile?.displayName ?? ([profile?.firstName, profile?.lastName].filter(Boolean).join(' ') || 'Student');
  }

  private lookups() {
    return {
      course: cached(async (id) => (await this.contentRepo.getCourseCatalogueItem(id))?.courseName ?? null),
      module: cached(async (id) => (await this.contentRepo.getModuleById(id))?.title ?? null),
      lesson: cached(async (id) => (await this.contentRepo.getLessonById(id))?.title ?? null),
    };
  }

  private async build(
    child: LinkedChild,
    names: ReturnType<ParentAssignmentsService['lookups']>,
    onlyAssignmentId?: string,
  ): Promise<Built[]> {
    const assignments = (await this.assignmentsRepo.listAssignmentsForStudent(child.studentId)).filter(
      (a) => !onlyAssignmentId || a.id === onlyAssignmentId,
    );
    const now = new Date();
    return Promise.all(
      assignments.map(async (assignment) => {
        const attempts = await this.assignmentsRepo.listSubmissionsByStudentAndAssignment(
          child.studentId,
          assignment.id,
        );
        const { status, handedIn, released } = deriveProgress(assignment, attempts, now);
        const item: ParentAssignmentItem = {
          studentId: child.studentId,
          studentName: child.studentName,
          assignmentId: assignment.id,
          title: assignment.title,
          courseId: assignment.courseId,
          courseName: (await names.course(assignment.courseId)) ?? 'Course',
          moduleTitle: assignment.moduleId ? await names.module(assignment.moduleId) : null,
          lessonTitle: assignment.lessonId ? await names.lesson(assignment.lessonId) : null,
          assignedAt: assignment.startAt.toISOString(),
          dueAt: assignment.dueAt.toISOString(),
          status,
          isLate: handedIn?.isLate ?? false,
          submittedAt: handedIn?.submittedAt?.toISOString() ?? null,
          grade: released
            ? {
                marksObtained: released.marksObtained,
                maximumMarks: released.maximumMarks,
                percentage: released.percentage,
                releasedAt: released.publishedAt!.toISOString(),
              }
            : null,
          feedback: released?.feedback ?? null,
        };
        return { item, assignment, handedIn };
      }),
    );
  }

  private logAccess(parentUserId: string, studentId: string, requestId?: string) {
    return this.parentsRepo.recordDashboardAccessLog({
      parentUserId,
      studentId,
      resourceType: 'ASSIGNMENTS',
      accessAction: 'VIEW',
      requestId,
    });
  }
}
