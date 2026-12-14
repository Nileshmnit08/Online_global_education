import { BadRequestException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';
import { tutorCourseIds } from '../learning-content/tutor-course-access';
import { CreateAnnouncementDto } from './dto/notifications.dto';
import { AnnouncementRecord, INotificationsRepository, NOTIFICATIONS_REPOSITORY } from './interfaces/notifications.interfaces';

export const PLATFORM_AUDIENCES = ['ALL_STUDENTS', 'ALL_TUTORS', 'ALL_USERS'];
const ENROLLED = ['ACTIVE', 'IN_PROGRESS', 'ENROLLED'];

/** Who may address whom. A tutor reaches only the courses they teach; only platform administrators reach everyone. */
@Injectable()
export class AnnouncementAccessService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(NOTIFICATIONS_REPOSITORY) private readonly repo: INotificationsRepository,
  ) {}

  private isPlatformAdmin = (actor: AuthenticatedUser) => actor.roles.includes('SUPER_ADMIN') || actor.roles.includes('PLATFORM_ADMIN');
  private isStaff = (actor: AuthenticatedUser) =>
    this.isPlatformAdmin(actor) || actor.roles.includes('INSTITUTION_ADMIN') || actor.roles.includes('ACADEMIC_MANAGER');

  async assertCanTarget(actor: AuthenticatedUser, target: Pick<CreateAnnouncementDto, 'targetType' | 'courseId' | 'academicGroupId' | 'academicContextId'>) {
    if (['ALL_TUTORS', 'ALL_USERS'].includes(target.targetType) && !(await this.widerAudiencesAvailable())) {
      throw new BadRequestException('This audience is not available until the announcement database update has been applied');
    }
    const needs = { COURSE: target.courseId, ACADEMIC_GROUP: target.academicGroupId, ACADEMIC_CONTEXT: target.academicContextId, INSTITUTION: target.academicContextId } as Record<string, string | undefined | null>;
    if (target.targetType in needs && !needs[target.targetType]) throw new BadRequestException('Choose who this announcement is for');

    if (this.isPlatformAdmin(actor)) return;
    if (PLATFORM_AUDIENCES.includes(target.targetType)) throw new ForbiddenException('Only a platform administrator can address everyone');
    if (this.isStaff(actor)) return;
    if (target.targetType !== 'COURSE' || !target.courseId) throw new ForbiddenException('Tutors can announce only to a course they teach');
    if (!(await tutorCourseIds(this.prisma, actor.userId, target.courseId)).length) {
      throw new ForbiddenException('You are not assigned to this course');
    }
  }

  private async widerAudiencesAvailable() {
    const rows = await this.prisma.$queryRaw<{ definition: string }[]>`SELECT pg_get_constraintdef(oid) AS definition FROM pg_constraint WHERE conname = 'announcements_target_type_check'`;
    return !rows.length || rows[0].definition.includes('ALL_TUTORS');
  }

  /** Platform administrators manage every announcement; everyone else only their own, and only while still allowed to target it. */
  async assertCanManage(actor: AuthenticatedUser, id: string): Promise<AnnouncementRecord> {
    const announcement = await this.repo.findAnnouncementById(id);
    if (!announcement) throw new NotFoundException('Announcement not found');
    if (this.isPlatformAdmin(actor)) return announcement;
    if (announcement.createdBy !== actor.userId) throw new ForbiddenException('This announcement belongs to someone else');
    await this.assertCanTarget(actor, {
      targetType: announcement.targetType,
      courseId: announcement.courseId ?? undefined,
      academicGroupId: announcement.academicGroupId ?? undefined,
      academicContextId: announcement.academicContextId ?? undefined,
    });
    return announcement;
  }

  visibleTo(actor: AuthenticatedUser, list: AnnouncementRecord[]) {
    return this.isPlatformAdmin(actor) ? list : list.filter((a) => a.createdBy === actor.userId);
  }

  /** How many accounts an audience covers today, or null where it cannot be counted cheaply. */
  async audienceSize(targetType: string, courseId?: string): Promise<number | null> {
    const active = (codes?: string[]) =>
      this.prisma.user.count({ where: { accountStatus: 'ACTIVE', ...(codes ? { roles: { some: { role: { code: { in: codes } } } } } : {}) } });
    if (targetType === 'ALL_USERS') return active();
    if (targetType === 'ALL_STUDENTS') return active(['STUDENT']);
    if (targetType === 'ALL_TUTORS') return active(['TUTOR', 'TEACHER']);
    if (targetType === 'COURSE' && courseId) {
      const rows = await this.prisma.studentCourseEnrolment.findMany({ where: { courseId, status: { in: ENROLLED } }, select: { studentId: true }, distinct: ['studentId'] });
      return rows.length;
    }
    return null;
  }

  /** Delivery and read totals per announcement, from the inbox rows that exist. */
  async reach(ids: string[]) {
    if (!ids.length) return new Map<string, { delivered: number; read: number }>();
    const rows = await this.prisma.notification.findMany({
      where: { sourceModule: 'ANNOUNCEMENTS', sourceRecordId: { in: ids } },
      select: { sourceRecordId: true, readAt: true },
    });
    const out = new Map<string, { delivered: number; read: number }>();
    for (const row of rows) {
      const entry = out.get(row.sourceRecordId!) ?? { delivered: 0, read: 0 };
      entry.delivered += 1;
      if (row.readAt) entry.read += 1;
      out.set(row.sourceRecordId!, entry);
    }
    return out;
  }
}
