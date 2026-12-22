import { createHash } from 'crypto';
import {
  BadRequestException, ForbiddenException, HttpException, HttpStatus, Injectable,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { tutorCourseIds } from '../learning-content/tutor-course-access';
import { NotificationsService } from '../notifications/notifications.service';
import {
  COMMS_DAILY_LIMIT, COMMS_MAX_STUDENTS, COMMS_MESSAGE_MAX, COMMS_TITLE_MAX,
  type CommsType, type TutorCommsHistoryQueryDto, type TutorCommsRecipientsQueryDto, type TutorCommsSendDto,
} from './dto/tutor-comms.dto';
import { LEARNER_STATUSES } from './tutor-overview.queries';

const AUDIT_ENTITY = 'TUTOR_COMMUNICATION';
const SOURCE_MODULE = 'TUTOR_DASHBOARD_COMMS';

/**
 * Approved wording. A fee reminder never states an amount: no fee API exists yet, so nothing here can be verified,
 * and the brief forbids inventing figures. The tutor may edit the text; the amount is simply not part of it.
 */
export const FEE_TEMPLATES = [
  {
    id: 'FEE_REMINDER_GENERIC',
    label: 'Fee payment reminder',
    title: 'Fee payment reminder',
    message: 'This is a friendly reminder to check the fee payment status for {student}. Please review the fee details with the institution or contact us if you have a question.',
  },
];

export type DeliveryOutcome = 'DELIVERED' | 'ALREADY_SENT' | 'SUPPRESSED_BY_PREFERENCE' | 'SKIPPED_NO_ELIGIBLE_PARENT' | 'SKIPPED_NO_PUBLISHED_RESULT' | 'FAILED';

export interface CommsResult { studentId: string; guardianUserId: string | null; status: DeliveryOutcome; failureReason: string | null }
export interface CommsHistoryItem {
  id: string; sentAt: string; category: CommsType; channel: string; studentId: string; studentName: string;
  guardianUserId: string | null; relatedReference: string | null; requestId: string; status: DeliveryOutcome; failureReason: string | null;
}
interface Guardian { studentId: string; guardianUserId: string }

/**
 * Tutor → parent notifications (EDU-TUTOR-DASHBOARD-OPTIMIZATION-001). Delivery, idempotency, preferences and the
 * delivery log all belong to NotificationsService; this class decides WHO may be addressed and WHAT may be said:
 *  - a student must be enrolled on one of the signed-in tutor's own courses;
 *  - a parent must have an ACTIVE relationship, a currently granted consent and the RECEIVE_NOTIFICATIONS permission
 *    (VIEW_RESULTS as well for a report);
 *  - a report carries only a result whose `published_at` is set, for a course the tutor teaches.
 * The history is the sender's own rows of `audit_logs`; no table is added.
 */
@Injectable()
export class TutorCommsService {
  constructor(private readonly prisma: PrismaService, private readonly notifications: NotificationsService) {}

  templates() {
    return {
      feeTemplates: FEE_TEMPLATES,
      limits: { maxStudents: COMMS_MAX_STUDENTS, titleMax: COMMS_TITLE_MAX, messageMax: COMMS_MESSAGE_MAX, dailyLimit: COMMS_DAILY_LIMIT },
      // Stated plainly so the screen never implies an amount or an email that cannot exist.
      fees: { amountsAvailable: false, reason: 'Outstanding fee amounts are not available to tutors; reminders carry no amount.' },
      channels: { inApp: true, push: 'Sent to parents who have a registered device', email: 'NOT_CONFIGURED' },
    };
  }

  private async studentScope(tutorUserId: string) {
    return tutorCourseIds(this.prisma, tutorUserId);
  }

  /** One page of the tutor's students with the parents who may be messaged. Parent contact details are never returned. */
  async recipients(tutorUserId: string, query: TutorCommsRecipientsQueryDto) {
    const courseIds = await this.studentScope(tutorUserId);
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 25;
    if (courseIds.length === 0) return { items: [], total: 0, page, pageSize };
    const q = query.q?.trim() ? `%${query.q.trim().replace(/[\\%_]/g, '\\$&')}%` : null;
    const rows = await this.prisma.$queryRaw<{ student_id: string; name: string | null; guardians: number; total: number }[]>(Prisma.sql`
      with mine as (
        select distinct e.student_id from student_course_enrolments e
         where e.course_id = any(${courseIds}::uuid[]) and e.status = any(${LEARNER_STATUSES}::text[])
      ), named as (
        select m.student_id, nullif(btrim(concat_ws(' ', nullif(p.first_name, ''), nullif(p.last_name, ''))), '') as name
          from mine m left join user_profiles p on p.user_id = m.student_id
      )
      select n.student_id, n.name, count(*) over ()::int as total,
             (select count(*)::int from student_guardian_relationships r where r.student_id = n.student_id and ${eligibleGuardianSql('RECEIVE_NOTIFICATIONS')}) as guardians
        from named n
       where ${q}::text is null or n.name ilike ${q} escape '\\'
       order by n.name nulls last, n.student_id
       limit ${pageSize} offset ${(page - 1) * pageSize}`);
    return {
      items: rows.map((r) => ({ studentId: r.student_id, name: r.name, eligibleParents: r.guardians })),
      total: rows[0]?.total ?? 0, page, pageSize,
    };
  }

  /** Published results of one of the tutor's students on the tutor's courses: what an assessment report may share. */
  async publishedExams(tutorUserId: string, studentId: string) {
    const courseIds = await this.studentScope(tutorUserId);
    await this.assertOwnStudents(courseIds, [studentId]);
    const rows = await this.prisma.$queryRaw<{ id: string; title: string; published_at: Date; marks_obtained: string; total_marks: string; percentage: string }[]>(Prisma.sql`
      select distinct on (x.id) x.id, x.title, r.published_at, r.marks_obtained, r.total_marks, r.percentage
        from examination_results r
        join examination_attempts a on a.id = r.attempt_id
        join examinations x on x.id = a.examination_id
       where r.student_id = ${studentId}::uuid and r.published_at is not null and x.course_id = any(${courseIds}::uuid[])
       order by x.id, r.published_at desc`);
    return rows.map((r) => ({
      examinationId: r.id, title: r.title, publishedAt: r.published_at.toISOString(),
      marksObtained: Number(r.marks_obtained), totalMarks: Number(r.total_marks), percentage: Number(r.percentage),
    }));
  }

  async history(tutorUserId: string, query: TutorCommsHistoryQueryDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const rows = await this.prisma.$queryRaw<{ id: string; created_at: Date; after_state: Record<string, unknown>; total: number }[]>(Prisma.sql`
      select id, created_at, after_state, count(*) over ()::int as total
        from audit_logs
       where actor_user_id = ${tutorUserId}::uuid and entity_type = ${AUDIT_ENTITY}
       order by created_at desc, id
       limit ${pageSize} offset ${(page - 1) * pageSize}`);
    return {
      items: rows.map((r) => ({ id: r.id, sentAt: r.created_at.toISOString(), ...(r.after_state as Omit<CommsHistoryItem, 'id' | 'sentAt'>) })) as CommsHistoryItem[],
      total: rows[0]?.total ?? 0, page, pageSize,
    };
  }

  async send(tutorUserId: string, dto: TutorCommsSendDto) {
    const studentIds = [...new Set(dto.studentIds)];
    if (studentIds.length > 1 && dto.confirmBulk !== true) {
      throw new BadRequestException('Confirm the bulk send before addressing more than one student.');
    }
    const courseIds = await this.studentScope(tutorUserId);
    await this.assertOwnStudents(courseIds, studentIds);
    await this.assertWithinDailyLimit(tutorUserId, studentIds.length);

    const custom = dto.title?.trim();
    const body = dto.message?.trim();
    if (dto.type === 'CUSTOM' && (!custom || !body)) throw new BadRequestException('A custom notification needs a title and a message.');
    if (dto.type === 'FEE_REMINDER' && !body) throw new BadRequestException('A fee reminder needs its message text.');
    if (dto.type === 'ASSESSMENT_REPORT' && !dto.examinationId) throw new BadRequestException('Choose the assessment to report.');
    if (dto.type !== 'ASSESSMENT_REPORT' && dto.examinationId) throw new BadRequestException('An examination applies only to an assessment report.');
    if (dto.type === 'FEE_REMINDER' && /[$€£₹]\s*\d|\d+\s*(usd|inr|eur|gbp|rs\b|rupees)/i.test(`${custom ?? ''} ${body ?? ''}`)) {
      throw new BadRequestException('Fee reminders cannot state an amount: outstanding amounts are not available to tutors.');
    }

    const names = await this.studentNames(studentIds);
    const guardians = await this.eligibleGuardians(studentIds, dto.type === 'ASSESSMENT_REPORT' ? 'VIEW_RESULTS' : null);
    const results: CommsResult[] = [];
    for (const studentId of studentIds) {
      const name = names.get(studentId) ?? 'your child';
      const owners = guardians.filter((g) => g.studentId === studentId);
      if (owners.length === 0) {
        results.push(await this.skip(tutorUserId, dto, studentId, name, 'SKIPPED_NO_ELIGIBLE_PARENT', 'No parent with an active, consented link that allows notifications.'));
        continue;
      }
      let content: { title: string; message: string; related: string | null };
      if (dto.type === 'ASSESSMENT_REPORT') {
        const result = await this.publishedResult(courseIds, studentId, dto.examinationId!);
        if (!result) {
          results.push(await this.skip(tutorUserId, dto, studentId, name, 'SKIPPED_NO_PUBLISHED_RESULT', 'No published result for this assessment.'));
          continue;
        }
        const note = body ? ` ${body}` : '';
        content = {
          title: custom || `Assessment result: ${result.title}`,
          message: `${name} scored ${result.marks} out of ${result.total} (${result.pct}%) in ${result.title}.${note}`.slice(0, COMMS_MESSAGE_MAX + 200),
          related: dto.examinationId!,
        };
      } else if (dto.type === 'FEE_REMINDER') {
        content = { title: custom || FEE_TEMPLATES[0].title, message: body!.replace(/\{student\}/g, name), related: null };
      } else {
        content = { title: custom!, message: body!.replace(/\{student\}/g, name), related: null };
      }
      for (const g of owners) results.push(await this.sendOne(tutorUserId, dto, g, name, content));
    }
    const count = (o: DeliveryOutcome) => results.filter((r) => r.status === o).length;
    return {
      requestId: dto.requestId,
      summary: {
        recipients: results.length, delivered: count('DELIVERED'), alreadySent: count('ALREADY_SENT'),
        suppressed: count('SUPPRESSED_BY_PREFERENCE'), failed: count('FAILED'),
        skipped: count('SKIPPED_NO_ELIGIBLE_PARENT') + count('SKIPPED_NO_PUBLISHED_RESULT'),
      },
      results,
    };
  }

  private async sendOne(tutorUserId: string, dto: TutorCommsSendDto, g: Guardian, studentName: string, content: { title: string; message: string; related: string | null }): Promise<CommsResult> {
    const key = `tutor-comms:${createHash('sha256').update([tutorUserId, dto.requestId, dto.type, g.studentId, g.guardianUserId].join('|')).digest('hex')}`;
    let status: DeliveryOutcome = 'DELIVERED';
    let reason: string | null = null;
    let notificationId: string | null = null;
    try {
      const sent = await this.notifications.dispatchNotification({
        recipientUserId: g.guardianUserId,
        idempotencyKey: key,
        notificationType: `TUTOR_${dto.type}`,
        category: dto.type === 'ASSESSMENT_REPORT' ? 'EXAMINATION' : 'TUTOR',
        title: content.title,
        message: content.message,
        sourceModule: SOURCE_MODULE,
        sourceRecordId: content.related ?? g.studentId,
        priority: 'MEDIUM',
        sendEmail: false,
      });
      notificationId = sent.notification.id;
      if (sent.deduplicated) status = 'ALREADY_SENT';
      else if (sent.notification.archivedAt) { status = 'SUPPRESSED_BY_PREFERENCE'; reason = 'The parent has turned this category off.'; }
    } catch (e) {
      status = 'FAILED';
      reason = (e instanceof Error ? e.message : 'Delivery failed').slice(0, 200);
    }
    // An identical re-send already has its audit row: a second one would make the history say it was sent twice.
    if (status !== 'ALREADY_SENT') await this.audit(tutorUserId, notificationId, { ...baseAudit(dto, g.studentId, studentName, content.related), guardianUserId: g.guardianUserId, status, failureReason: reason });
    return { studentId: g.studentId, guardianUserId: g.guardianUserId, status, failureReason: reason };
  }

  private async skip(tutorUserId: string, dto: TutorCommsSendDto, studentId: string, name: string, status: DeliveryOutcome, reason: string): Promise<CommsResult> {
    await this.audit(tutorUserId, null, { ...baseAudit(dto, studentId, name, dto.examinationId ?? null), guardianUserId: null, status, failureReason: reason });
    return { studentId, guardianUserId: null, status, failureReason: reason };
  }

  private async audit(actor: string, entityId: string | null, state: Record<string, unknown>) {
    await this.prisma.$executeRaw(Prisma.sql`
      insert into audit_logs (actor_user_id, action, entity_type, entity_id, after_state)
      values (${actor}::uuid, 'TUTOR_COMMUNICATION_SENT', ${AUDIT_ENTITY}, ${entityId}::uuid, ${JSON.stringify(state)}::jsonb)`);
  }

  /** The IDOR check: every student must be enrolled on a course this tutor teaches. One mismatch refuses the whole request. */
  private async assertOwnStudents(courseIds: string[], studentIds: string[]) {
    if (courseIds.length === 0) throw new ForbiddenException('These students are not assigned to you.');
    const rows = await this.prisma.$queryRaw<{ n: number }[]>(Prisma.sql`
      select count(distinct student_id)::int as n from student_course_enrolments
       where student_id = any(${studentIds}::uuid[]) and course_id = any(${courseIds}::uuid[]) and status = any(${LEARNER_STATUSES}::text[])`);
    if ((rows[0]?.n ?? 0) !== studentIds.length) throw new ForbiddenException('These students are not assigned to you.');
  }

  private async assertWithinDailyLimit(tutorUserId: string, adding: number) {
    const rows = await this.prisma.$queryRaw<{ n: number }[]>(Prisma.sql`
      select count(*)::int as n from audit_logs
       where actor_user_id = ${tutorUserId}::uuid and entity_type = ${AUDIT_ENTITY} and created_at > now() - interval '24 hours'`);
    if ((rows[0]?.n ?? 0) + adding > COMMS_DAILY_LIMIT) {
      throw new HttpException(`Daily limit of ${COMMS_DAILY_LIMIT} parent messages reached. Try again tomorrow.`, HttpStatus.TOO_MANY_REQUESTS);
    }
  }

  private async studentNames(ids: string[]) {
    const rows = await this.prisma.$queryRaw<{ user_id: string; name: string | null }[]>(Prisma.sql`
      select user_id, nullif(btrim(concat_ws(' ', nullif(first_name, ''), nullif(last_name, ''))), '') as name
        from user_profiles where user_id = any(${ids}::uuid[])`);
    return new Map(rows.map((r) => [r.user_id, r.name]));
  }

  private async eligibleGuardians(studentIds: string[], extra: 'VIEW_RESULTS' | null): Promise<Guardian[]> {
    const rows = await this.prisma.$queryRaw<{ student_id: string; guardian_user_id: string }[]>(Prisma.sql`
      select r.student_id, r.guardian_user_id from student_guardian_relationships r
       where r.student_id = any(${studentIds}::uuid[]) and ${eligibleGuardianSql('RECEIVE_NOTIFICATIONS')}
         and ${extra ? eligibleGuardianSql(extra, true) : Prisma.sql`true`}`);
    return rows.map((r) => ({ studentId: r.student_id, guardianUserId: r.guardian_user_id }));
  }

  private async publishedResult(courseIds: string[], studentId: string, examinationId: string) {
    const rows = await this.prisma.$queryRaw<{ title: string; marks_obtained: string; total_marks: string; percentage: string }[]>(Prisma.sql`
      select x.title, r.marks_obtained, r.total_marks, r.percentage
        from examination_results r
        join examination_attempts a on a.id = r.attempt_id
        join examinations x on x.id = a.examination_id
       where r.student_id = ${studentId}::uuid and x.id = ${examinationId}::uuid and r.published_at is not null
         and x.course_id = any(${courseIds}::uuid[])
       order by r.published_at desc limit 1`);
    const r = rows[0];
    return r ? { title: r.title, marks: Number(r.marks_obtained), total: Number(r.total_marks), pct: Number(r.percentage) } : null;
  }
}

const baseAudit = (dto: TutorCommsSendDto, studentId: string, studentName: string, related: string | null) => ({
  category: dto.type, channel: 'IN_APP', studentId, studentName, relatedReference: related, requestId: dto.requestId,
});

/**
 * "This relationship may be messaged": ACTIVE, latest consent granted, and the permission granted. `r` is the
 * student_guardian_relationships row of the enclosing query. `onlyPermission` emits just the permission clause, for a
 * second permission layered on the first.
 */
function eligibleGuardianSql(permission: string, onlyPermission = false): Prisma.Sql {
  const perm = Prisma.sql`exists (select 1 from guardian_access_permissions p where p.relationship_id = r.id and p.permission_code = ${permission} and p.permission_status = 'GRANTED')`;
  if (onlyPermission) return perm;
  return Prisma.sql`(r.access_status = 'ACTIVE' and ${perm}
    and (select c.consent_status from guardian_consents c where c.student_id = r.student_id and c.guardian_user_id = r.guardian_user_id order by c.created_at desc limit 1) = 'GRANTED')`;
}

export type { CommsType };
