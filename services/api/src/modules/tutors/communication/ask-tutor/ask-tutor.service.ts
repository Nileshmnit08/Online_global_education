import { randomUUID } from 'crypto';
import {
  BadRequestException, ConflictException, ForbiddenException, HttpException, HttpStatus, Injectable, Logger, NotFoundException, ServiceUnavailableException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../database/prisma.service';
import { tutorCourseIds } from '../../../learning-content/tutor-course-access';
import { NotificationsService } from '../../../notifications/notifications.service';
import {
  ATTACHMENT_MAX_BYTES, ATTACHMENT_MIME, DAILY_QUESTION_LIMIT, type AttachmentRefDto, type CreateQuestionDto, type InitiateAttachmentDto,
  type QueryStatus, type QuestionListQueryDto, type ReplyDto, type TutorQueryListQueryDto,
} from './ask-tutor.dto';
import { QueryObjectStorage, signatureMatches } from './query-object-storage';
import { StudentTutorAccess } from './student-tutor-access';

const CATEGORY = 'LEARNING_QUESTION';
const SOURCE = 'ASK_MY_TUTOR';
const ATTACHMENT_TTL_SECONDS = 300;
/** A repeated identical reply inside this window is the same click arriving twice. */
const DUPLICATE_REPLY_WINDOW_SECONDS = 30;

type Actor = 'STUDENT' | 'TUTOR';

/**
 * The status a person sees, derived from the enquiry state and who has acted, so no existing status value changes:
 *  RESOLVED  resolved or closed;
 *  RESPONDED the tutor has replied and the student has not answered since;
 *  IN_PROGRESS the tutor has opened it or the student has followed up after a reply;
 *  NEW       nobody on the tutor's side has opened or answered it yet.
 */
const STATUS_SQL = Prisma.sql`case
  when e.enquiry_status in ('RESOLVED', 'CLOSED') then 'RESOLVED'
  when e.enquiry_status = 'AWAITING_STUDENT' and x.tutor_replies > 0 then 'RESPONDED'
  when x.tutor_replies > 0 or x.tutor_read_at is not null then 'IN_PROGRESS'
  else 'NEW' end`;

const BASE_FROM = Prisma.sql`
  from tutor_enquiries e
  join tutor_profiles tpf on tpf.id = e.tutor_id
  join tutor_conversations c on c.enquiry_id = e.id
  left join lateral (
    select (select count(*) from tutor_messages m where m.conversation_id = c.id and m.sender_user_id = tpf.user_id and m.deleted_at is null)::int as tutor_replies,
           (select p.last_read_at from tutor_conversation_participants p where p.conversation_id = c.id and p.user_id = tpf.user_id) as tutor_read_at,
           (select p.last_read_at from tutor_conversation_participants p where p.conversation_id = c.id and p.user_id = e.student_id) as student_read_at,
           (select max(m.sent_at) from tutor_messages m where m.conversation_id = c.id and m.sender_user_id = tpf.user_id and m.deleted_at is null) as last_tutor_at,
           (select max(m.sent_at) from tutor_messages m where m.conversation_id = c.id and m.sender_user_id = e.student_id and m.deleted_at is null) as last_student_at,
           (select count(*) from tutor_messages m where m.conversation_id = c.id and m.deleted_at is null)::int as message_count
  ) x on true
  left join courses co on co.id = e.course_id
  left join subjects sj on sj.id = e.subject_id
  left join course_modules md on md.id = e.module_id
  left join course_lessons ls on ls.id = e.lesson_id
  left join user_profiles tup on tup.user_id = tpf.user_id
  left join user_profiles sup on sup.user_id = e.student_id`;

const SELECT = Prisma.sql`
  select e.id, ${STATUS_SQL} as status, e.initial_message, e.input_method, e.input_language, e.created_at, e.last_message_at,
         e.subject_id, sj.name as subject_name, e.course_id, co.title as course_title, e.module_id, md.title as module_title,
         e.lesson_id, ls.title as lesson_title, e.tutor_id, tpf.user_id as tutor_user_id,
         coalesce(tup.display_name, nullif(btrim(concat_ws(' ', tup.first_name, tup.last_name)), ''), 'Your tutor') as tutor_name,
         e.student_id, coalesce(sup.display_name, nullif(btrim(concat_ws(' ', sup.first_name, sup.last_name)), ''), 'Student') as student_name,
         x.message_count, x.tutor_replies, x.student_read_at, x.tutor_read_at, x.last_tutor_at, x.last_student_at`;

interface Row {
  id: string; status: QueryStatus; initial_message: string; input_method: string; input_language: string | null; created_at: Date; last_message_at: Date;
  subject_id: string | null; subject_name: string | null; course_id: string | null; course_title: string | null; module_id: string | null; module_title: string | null;
  lesson_id: string | null; lesson_title: string | null; tutor_id: string; tutor_user_id: string; tutor_name: string; student_id: string; student_name: string;
  message_count: number; tutor_replies: number; student_read_at: Date | null; tutor_read_at: Date | null; last_tutor_at: Date | null; last_student_at: Date | null;
  total?: number;
}

const iso = (d: Date | null) => (d ? d.toISOString() : null);

function shape(r: Row, viewer: Actor) {
  const unread = viewer === 'STUDENT'
    ? !!r.last_tutor_at && (!r.student_read_at || r.last_tutor_at > r.student_read_at)
    : !!r.last_student_at && (!r.tutor_read_at || r.last_student_at > r.tutor_read_at) || (!r.tutor_read_at && r.tutor_replies === 0);
  return {
    id: r.id, status: r.status, question: r.initial_message, preview: r.initial_message.length > 140 ? `${r.initial_message.slice(0, 137)}…` : r.initial_message,
    inputMethod: r.input_method, inputLanguage: r.input_language,
    subject: r.subject_id ? { id: r.subject_id, name: r.subject_name } : null,
    course: r.course_id ? { id: r.course_id, title: r.course_title } : null,
    chapter: r.module_id ? { id: r.module_id, title: r.module_title } : null,
    topic: r.lesson_id ? { id: r.lesson_id, title: r.lesson_title } : null,
    tutor: { id: r.tutor_id, name: r.tutor_name }, student: { id: r.student_id, name: r.student_name },
    createdAt: r.created_at.toISOString(), lastMessageAt: r.last_message_at.toISOString(), replyCount: Math.max(0, r.message_count - 1), hasUnread: unread,
  };
}

/**
 * "Ask My Tutor". It uses the platform's tutor enquiry tables (`tutor_enquiries`, conversations, messages, attachments)
 * and notification service, and adds what a learning question needs on top: who may be asked (the student's own
 * tutors, checked every time), the chapter it was asked from, how it was entered, and a status the student and tutor
 * both understand.
 */
@Injectable()
export class AskTutorService {
  private readonly logger = new Logger(AskTutorService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly access: StudentTutorAccess,
    private readonly notifications: NotificationsService,
    private readonly objects: QueryObjectStorage,
  ) {}

  // ---- student: choosing subject, tutor and chapter ---------------------------------------------------------------

  async options(studentUserId: string) {
    const pairs = await this.access.authorizedPairs(studentUserId);
    const subjects = new Map<string, { subjectId: string | null; subjectName: string; courses: Map<string, { courseId: string; courseTitle: string; tutors: { tutorId: string; name: string; headline: string | null }[] }> }>();
    for (const p of pairs) {
      const key = p.subjectId ?? `course:${p.courseId}`;
      const subject = subjects.get(key) ?? { subjectId: p.subjectId, subjectName: p.subjectName ?? p.courseTitle, courses: new Map() };
      const course = subject.courses.get(p.courseId) ?? { courseId: p.courseId, courseTitle: p.courseTitle, tutors: [] };
      course.tutors.push({ tutorId: p.tutorProfileId, name: p.tutorName, headline: p.headline });
      subject.courses.set(p.courseId, course);
      subjects.set(key, subject);
    }
    return {
      subjects: [...subjects.values()].map((s) => ({ subjectId: s.subjectId, subjectName: s.subjectName, courses: [...s.courses.values()] })),
      attachments: { enabled: this.objects.isConfigured(), maxBytes: ATTACHMENT_MAX_BYTES, mimeTypes: ATTACHMENT_MIME, maxFiles: 3 },
    };
  }

  /** Published chapters and topics of a course the student is studying now. */
  async chapters(studentUserId: string, courseId: string) {
    if ((await this.access.authorizedPairs(studentUserId, { courseId })).length === 0) {
      throw new ForbiddenException('You are not studying this course.');
    }
    const rows = await this.prisma.$queryRaw<{ module_id: string; module_title: string; lesson_id: string | null; lesson_title: string | null }[]>(Prisma.sql`
      select m.id as module_id, m.title as module_title, l.id as lesson_id, l.title as lesson_title
        from course_versions v
        join course_modules m on m.course_version_id = v.id and m.status = 'PUBLISHED'
        left join course_lessons l on l.module_id = m.id and l.status = 'PUBLISHED'
       where v.course_id = ${courseId}::uuid and v.status = 'PUBLISHED'
       order by coalesce(m.sequence_number, m.sequence_order), m.id, l.sequence_number`);
    const byModule = new Map<string, { id: string; title: string; topics: { id: string; title: string }[] }>();
    for (const r of rows) {
      const m = byModule.get(r.module_id) ?? { id: r.module_id, title: r.module_title, topics: [] };
      if (r.lesson_id) m.topics.push({ id: r.lesson_id, title: r.lesson_title ?? '' });
      byModule.set(r.module_id, m);
    }
    return { chapters: [...byModule.values()] };
  }

  // ---- attachments ------------------------------------------------------------------------------------------------

  async initiateAttachment(userId: string, dto: InitiateAttachmentDto) {
    if (!this.objects.isConfigured()) throw new ServiceUnavailableException('Attachments are not available right now.');
    const safe = dto.fileName.trim().replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 100);
    const storageReference = `ask-tutor/${userId}/${randomUUID()}-${safe}`;
    const { uploadUrl } = await this.objects.createSignedUpload(storageReference);
    return { storageReference, upload: { uploadUrl, method: 'PUT' as const, requiredHeaders: { 'Content-Type': dto.mimeType } } };
  }

  /**
   * Every reference must sit under the sender's own folder, exist in private storage, have the declared size and type,
   * and begin with the bytes of that type. Anything else is refused, so a reference cannot be borrowed from someone else.
   */
  private async verifiedAttachments(userId: string, refs: AttachmentRefDto[] | undefined) {
    if (!refs?.length) return [];
    if (!this.objects.isConfigured()) throw new ServiceUnavailableException('Attachments are not available right now.');
    const out: AttachmentRefDto[] = [];
    for (const a of refs) {
      if (!a.storageReference.startsWith(`ask-tutor/${userId}/`) || a.storageReference.includes('..')) throw new BadRequestException('An attachment is not valid.');
      const seen = await this.objects.inspectObject(a.storageReference);
      if (!seen) throw new BadRequestException('An attachment was not uploaded. Please attach it again.');
      if (seen.sizeBytes !== a.fileSize || seen.sizeBytes > ATTACHMENT_MAX_BYTES) {
        await this.objects.deleteObject(a.storageReference).catch(() => undefined);
        throw new BadRequestException('An attachment is not the size it was declared to be.');
      }
      if (!signatureMatches(seen.head, a.mimeType)) {
        await this.objects.deleteObject(a.storageReference).catch(() => undefined);
        throw new BadRequestException('An attachment’s contents do not match its type.');
      }
      out.push(a);
    }
    return out;
  }

  /** A short-lived signed link, for a participant of the conversation the file belongs to. */
  async attachmentDownload(userId: string, actor: Actor, attachmentId: string) {
    const rows = await this.prisma.$queryRaw<{ storage_reference: string; file_name: string; scan_status: string; student_id: string; tutor_user_id: string; course_id: string | null; participant: boolean }[]>(Prisma.sql`
      select a.storage_reference, a.file_name, a.scan_status, e.student_id, tpf.user_id as tutor_user_id, e.course_id,
             exists (select 1 from tutor_conversation_participants p where p.conversation_id = c.id and p.user_id = ${userId}::uuid and p.participant_status = 'ACTIVE') as participant
        from tutor_message_attachments a
        join tutor_messages m on m.id = a.message_id
        join tutor_conversations c on c.id = m.conversation_id
        join tutor_enquiries e on e.id = c.enquiry_id
        join tutor_profiles tpf on tpf.id = e.tutor_id
       where a.id = ${attachmentId}::uuid and e.enquiry_category = ${CATEGORY}`);
    const a = rows[0];
    // Someone else's attachment looks the same as a missing one.
    if (!a || !a.participant || a.scan_status !== 'CLEAN' || !a.storage_reference.startsWith('ask-tutor/')) throw new NotFoundException('Attachment not found.');
    if (actor === 'TUTOR' && !(await this.access.tutorServesStudent(userId, a.student_id, a.course_id))) throw new NotFoundException('Attachment not found.');
    if (!this.objects.isConfigured()) throw new ServiceUnavailableException('Attachments are not available right now.');
    return this.objects.createSignedDownload(a.storage_reference, a.file_name, ATTACHMENT_TTL_SECONDS);
  }

  // ---- student: asking, listing, reading --------------------------------------------------------------------------

  async createQuestion(studentUserId: string, dto: CreateQuestionDto) {
    const question = dto.question.trim();
    const repeated = await this.byRequestId(studentUserId, dto.requestId);
    if (repeated) return { ...repeated, deduplicated: true };

    const pair = await this.access.assertMayAsk(studentUserId, dto.tutorId, dto.courseId);
    await this.assertWithinDailyLimit(studentUserId);
    if (dto.lessonId && !dto.moduleId) throw new BadRequestException('Choose the chapter as well as the topic.');
    if (dto.moduleId) await this.assertChapterBelongs(dto.courseId, dto.moduleId, dto.lessonId ?? null);
    const attachments = await this.verifiedAttachments(studentUserId, dto.attachments);

    let enquiryId: string;
    try {
      enquiryId = await this.prisma.$transaction(async (tx) => {
        const enq = await tx.tutorEnquiry.create({
          data: {
            tutorId: pair.tutorProfileId, studentId: studentUserId, initiatedByUserId: studentUserId, subjectId: pair.subjectId, courseId: pair.courseId,
            moduleId: dto.moduleId ?? null, lessonId: dto.lessonId ?? null, enquiryCategory: CATEGORY, initialMessage: question,
            preferredLanguage: (dto.inputLanguage ?? 'en').slice(0, 16), inputMethod: dto.inputMethod, inputLanguage: dto.inputLanguage ?? null,
            clientRequestId: dto.requestId, enquiryStatus: 'OPEN',
          },
        });
        const conv = await tx.tutorConversation.create({ data: { enquiryId: enq.id, conversationStatus: 'ACTIVE' } });
        await tx.tutorConversationParticipant.createMany({
          data: [
            { conversationId: conv.id, userId: studentUserId, participantRole: 'STUDENT', participantStatus: 'ACTIVE' },
            { conversationId: conv.id, userId: pair.tutorUserId, participantRole: 'TUTOR', participantStatus: 'ACTIVE' },
          ],
        });
        const msg = await tx.tutorMessage.create({
          data: { conversationId: conv.id, senderUserId: studentUserId, messageType: attachments.length ? 'ATTACHMENT' : 'TEXT', messageText: question, messageStatus: 'SENT' },
        });
        for (const a of attachments) {
          await tx.tutorMessageAttachment.create({
            data: { messageId: msg.id, storageReference: a.storageReference, fileName: a.fileName, mimeType: a.mimeType, fileSize: a.fileSize, scanStatus: 'CLEAN' },
          });
        }
        await tx.tutorConversation.update({ where: { id: conv.id }, data: { lastMessageId: msg.id, lastActivityAt: msg.sentAt } });
        return enq.id;
      });
    } catch (e) {
      // Two submissions of the same request arriving together: the second finds the first.
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        const again = await this.byRequestId(studentUserId, dto.requestId);
        if (again) return { ...again, deduplicated: true };
      }
      throw e;
    }

    await this.audit(studentUserId, 'STUDENT_QUESTION_CREATED', enquiryId, { tutorId: pair.tutorProfileId, courseId: pair.courseId, inputMethod: dto.inputMethod, attachments: attachments.length });
    const row = await this.one(enquiryId);
    const where = [pair.subjectName ?? pair.courseTitle, row?.module_title].filter(Boolean).join(', ');
    await this.notify(pair.tutorUserId, `ask-tutor:new:${enquiryId}`, 'NEW_STUDENT_QUESTION', 'New student question', `${row?.student_name ?? 'A student'} asked a question about ${where}.`, enquiryId);
    return { question: shape(row!, 'STUDENT'), deduplicated: false };
  }

  async listForStudent(studentUserId: string, q: QuestionListQueryDto) {
    return this.list(Prisma.sql`e.student_id = ${studentUserId}::uuid`, 'STUDENT', q);
  }

  async getForStudent(studentUserId: string, id: string) {
    const row = await this.one(id);
    if (!row || row.student_id !== studentUserId) throw new NotFoundException('Question not found.');
    return this.detail(row, 'STUDENT', studentUserId);
  }

  // ---- tutor: the inbox -------------------------------------------------------------------------------------------

  async listForTutor(tutorUserId: string, q: TutorQueryListQueryDto) {
    const courses = await this.tutorScope(tutorUserId);
    const scope = Prisma.sql`tpf.user_id = ${tutorUserId}::uuid and e.course_id = any(${courses}::uuid[])
      and exists (select 1 from student_course_enrolments se where se.student_id = e.student_id and se.course_id = e.course_id and se.status = any(${['ACTIVE', 'IN_PROGRESS', 'ENROLLED']}::text[]))
      ${q.subjectId ? Prisma.sql`and e.subject_id = ${q.subjectId}::uuid` : Prisma.empty}
      ${q.studentId ? Prisma.sql`and e.student_id = ${q.studentId}::uuid` : Prisma.empty}`;
    const page = await this.list(scope, 'TUTOR', q);
    const counts = await this.prisma.$queryRaw<{ status: QueryStatus; n: number }[]>(Prisma.sql`
      select ${STATUS_SQL} as status, count(*)::int as n ${BASE_FROM}
       where e.enquiry_category = ${CATEGORY} and ${scope} group by 1`);
    // What the filters can offer: only subjects and students this tutor actually has questions from.
    const base = Prisma.sql`tpf.user_id = ${tutorUserId}::uuid and e.course_id = any(${courses}::uuid[])`;
    const facetRows = await this.prisma.$queryRaw<{ kind: string; id: string; name: string | null }[]>(Prisma.sql`select distinct 'subject' as kind, e.subject_id::text as id, sj.name as name ${BASE_FROM} where e.enquiry_category = ${CATEGORY} and ${base} and e.subject_id is not null
       union all select distinct 'student', e.student_id::text, coalesce(sup.display_name, nullif(btrim(concat_ws(' ', sup.first_name, sup.last_name)), ''), 'Student') ${BASE_FROM} where e.enquiry_category = ${CATEGORY} and ${base}`);
    const facets = { subjects: facetRows.filter((r) => r.kind === 'subject').map((r) => ({ id: r.id, name: r.name ?? 'Subject' })), students: facetRows.filter((r) => r.kind === 'student').map((r) => ({ id: r.id, name: r.name ?? 'Student' })) };
    return { ...page, facets, counts: Object.fromEntries(['NEW', 'IN_PROGRESS', 'RESPONDED', 'RESOLVED'].map((s) => [s, counts.find((c) => c.status === s)?.n ?? 0])) };
  }

  async getForTutor(tutorUserId: string, id: string) {
    const row = await this.tutorRow(tutorUserId, id);
    return this.detail(row, 'TUTOR', tutorUserId);
  }

  // ---- both: replying and changing status -------------------------------------------------------------------------

  async reply(userId: string, actor: Actor, id: string, dto: ReplyDto) {
    const row = actor === 'STUDENT' ? await this.studentRow(userId, id) : await this.tutorRow(userId, id);
    const [conv] = await this.prisma.$queryRaw<{ id: string; conversation_status: string }[]>(Prisma.sql`select id, conversation_status from tutor_conversations where enquiry_id = ${id}::uuid`);
    if (!conv || conv.conversation_status !== 'ACTIVE') throw new ForbiddenException('This conversation is closed.');
    const closed = await this.prisma.$queryRaw<{ enquiry_status: string }[]>(Prisma.sql`select enquiry_status from tutor_enquiries where id = ${id}::uuid`);
    if (closed[0]?.enquiry_status === 'CLOSED') throw new ForbiddenException('This conversation is closed.');
    // The relationship is checked again: a withdrawn enrolment or a removed tutor ends new messages.
    const stillAllowed = actor === 'STUDENT'
      ? (await this.access.authorizedPairs(userId, { tutorProfileId: row.tutor_id, courseId: row.course_id ?? undefined })).length > 0
      : await this.access.tutorServesStudent(userId, row.student_id, row.course_id);
    if (!stillAllowed) throw new ForbiddenException(actor === 'STUDENT' ? 'This tutor no longer teaches you this subject.' : 'You no longer teach this student.');

    const text = dto.message.trim();
    const duplicate = await this.prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
      select id from tutor_messages where conversation_id = ${conv.id}::uuid and sender_user_id = ${userId}::uuid and message_text = ${text}
         and sent_at > now() - (${DUPLICATE_REPLY_WINDOW_SECONDS} * interval '1 second') and deleted_at is null limit 1`);
    if (duplicate[0]) return { messageId: duplicate[0].id, deduplicated: true };

    const attachments = await this.verifiedAttachments(userId, dto.attachments);
    const nextStatus = actor === 'TUTOR' ? 'AWAITING_STUDENT' : 'AWAITING_TUTOR';
    const messageId = await this.prisma.$transaction(async (tx) => {
      const msg = await tx.tutorMessage.create({ data: { conversationId: conv.id, senderUserId: userId, messageType: attachments.length ? 'ATTACHMENT' : 'TEXT', messageText: text, messageStatus: 'SENT' } });
      for (const a of attachments) {
        await tx.tutorMessageAttachment.create({ data: { messageId: msg.id, storageReference: a.storageReference, fileName: a.fileName, mimeType: a.mimeType, fileSize: a.fileSize, scanStatus: 'CLEAN' } });
      }
      // A reply to a resolved question reopens it.
      await tx.tutorEnquiry.update({ where: { id }, data: { enquiryStatus: nextStatus, lastMessageAt: msg.sentAt, resolvedAt: null } });
      await tx.tutorConversation.update({ where: { id: conv.id }, data: { lastMessageId: msg.id, lastActivityAt: msg.sentAt } });
      await tx.tutorConversationParticipant.updateMany({ where: { conversationId: conv.id, userId }, data: { lastReadAt: msg.sentAt } });
      return msg.id;
    });
    await this.audit(userId, actor === 'TUTOR' ? 'TUTOR_REPLY_CREATED' : 'STUDENT_FOLLOWUP_CREATED', id, { messageId, attachments: attachments.length });
    const other = actor === 'TUTOR' ? row.student_id : row.tutor_user_id;
    await this.notify(other, `ask-tutor:msg:${messageId}`, actor === 'TUTOR' ? 'TUTOR_REPLIED' : 'STUDENT_FOLLOWED_UP',
      actor === 'TUTOR' ? 'Your tutor replied' : 'Student follow-up',
      actor === 'TUTOR' ? `${row.tutor_name} replied to your question.` : `${row.student_name} sent a follow-up to a question.`, id);
    return { messageId, deduplicated: false };
  }

  async resolve(userId: string, actor: Actor, id: string) {
    const row = actor === 'STUDENT' ? await this.studentRow(userId, id) : await this.tutorRow(userId, id);
    if (row.status === 'RESOLVED') return { status: 'RESOLVED' as const };
    await this.prisma.tutorEnquiry.update({ where: { id }, data: { enquiryStatus: 'RESOLVED', resolvedAt: new Date() } });
    await this.audit(userId, 'QUESTION_RESOLVED', id, { by: actor });
    if (actor === 'TUTOR') {
      await this.notify(row.student_id, `ask-tutor:resolved:${id}:${Date.now().toString(36)}`, 'QUESTION_RESOLVED', 'Question resolved', `${row.tutor_name} marked your question as resolved.`, id);
    }
    return { status: 'RESOLVED' as const };
  }

  async reopen(tutorUserId: string, id: string) {
    const row = await this.tutorRow(tutorUserId, id);
    if (row.status !== 'RESOLVED') throw new ConflictException('This question is not resolved.');
    const [e] = await this.prisma.$queryRaw<{ enquiry_status: string }[]>(Prisma.sql`select enquiry_status from tutor_enquiries where id = ${id}::uuid`);
    if (e?.enquiry_status === 'CLOSED') throw new ConflictException('A closed conversation cannot be reopened.');
    await this.prisma.tutorEnquiry.update({ where: { id }, data: { enquiryStatus: 'AWAITING_TUTOR', resolvedAt: null } });
    await this.audit(tutorUserId, 'QUESTION_REOPENED', id, {});
    return { status: 'IN_PROGRESS' as const };
  }

  // ---- internals --------------------------------------------------------------------------------------------------

  private async list(scope: Prisma.Sql, viewer: Actor, q: QuestionListQueryDto) {
    const page = q.page ?? 1;
    const pageSize = q.pageSize ?? 20;
    const rows = await this.prisma.$queryRaw<Row[]>(Prisma.sql`
      select * from (${SELECT} ${BASE_FROM} where e.enquiry_category = ${CATEGORY} and ${scope}) s
       where ${q.status ? Prisma.sql`s.status = ${q.status}` : Prisma.sql`true`}
       order by s.last_message_at desc, s.id limit ${pageSize} offset ${(page - 1) * pageSize}`);
    const total = await this.prisma.$queryRaw<{ n: number }[]>(Prisma.sql`
      select count(*)::int as n from (select ${STATUS_SQL} as status ${BASE_FROM} where e.enquiry_category = ${CATEGORY} and ${scope}) s
       where ${q.status ? Prisma.sql`s.status = ${q.status}` : Prisma.sql`true`}`);
    return { items: rows.map((r) => shape(r, viewer)), total: total[0]?.n ?? 0, page, pageSize };
  }

  private async one(id: string): Promise<Row | null> {
    const rows = await this.prisma.$queryRaw<Row[]>(Prisma.sql`${SELECT} ${BASE_FROM} where e.id = ${id}::uuid and e.enquiry_category = ${CATEGORY}`);
    return rows[0] ?? null;
  }

  private async byRequestId(studentUserId: string, requestId: string) {
    const rows = await this.prisma.$queryRaw<{ id: string }[]>(Prisma.sql`select id from tutor_enquiries where student_id = ${studentUserId}::uuid and client_request_id = ${requestId}::uuid`);
    const row = rows[0] ? await this.one(rows[0].id) : null;
    return row ? { question: shape(row, 'STUDENT') } : null;
  }

  private async studentRow(studentUserId: string, id: string) {
    const row = await this.one(id);
    if (!row || row.student_id !== studentUserId) throw new NotFoundException('Question not found.');
    return row;
  }

  /** A tutor sees a question only if it is addressed to them AND they still teach that course to a student still studying it. */
  private async tutorRow(tutorUserId: string, id: string) {
    const row = await this.one(id);
    if (!row || row.tutor_user_id !== tutorUserId || !(await this.access.tutorServesStudent(tutorUserId, row.student_id, row.course_id))) {
      throw new NotFoundException('Question not found.');
    }
    return row;
  }

  private async tutorScope(tutorUserId: string) {
    const ids = await tutorCourseIds(this.prisma, tutorUserId);
    return ids.length ? ids : ['00000000-0000-0000-0000-000000000000'];
  }

  private async detail(row: Row, viewer: Actor, userId: string) {
    const messages = await this.prisma.$queryRaw<{ id: string; sender_user_id: string; message_text: string; sent_at: Date }[]>(Prisma.sql`
      select m.id, m.sender_user_id, m.message_text, m.sent_at
        from tutor_messages m join tutor_conversations c on c.id = m.conversation_id
       where c.enquiry_id = ${row.id}::uuid and m.deleted_at is null order by m.sent_at, m.id limit 300`);
    const files = messages.length ? await this.prisma.$queryRaw<{ id: string; message_id: string; file_name: string; mime_type: string; file_size: number }[]>(Prisma.sql`
      select a.id, a.message_id, a.file_name, a.mime_type, a.file_size from tutor_message_attachments a
       where a.message_id = any(${messages.map((m) => m.id)}::uuid[]) and a.scan_status = 'CLEAN' order by a.uploaded_at`) : [];
    // Opening it counts as reading it, and the status shown is the one after that (a tutor opening a NEW question makes it IN_PROGRESS).
    await this.prisma.tutorConversationParticipant.updateMany({ where: { conversation: { enquiryId: row.id }, userId }, data: { lastReadAt: new Date() } });
    const current = (await this.one(row.id)) ?? row;
    return {
      question: shape(current, viewer),
      messages: messages.map((m) => ({
        id: m.id, from: m.sender_user_id === row.student_id ? 'STUDENT' : 'TUTOR', senderName: m.sender_user_id === row.student_id ? row.student_name : row.tutor_name,
        text: m.message_text, sentAt: m.sent_at.toISOString(),
        // File name, type and size only: the storage path is never sent. A download is a separate, short-lived link.
        attachments: files.filter((f) => f.message_id === m.id).map((f) => ({ id: f.id, fileName: f.file_name, mimeType: f.mime_type, fileSize: f.file_size })),
      })),
    };
  }

  private async assertChapterBelongs(courseId: string, moduleId: string, lessonId: string | null) {
    const rows = await this.prisma.$queryRaw<{ n: number }[]>(Prisma.sql`
      select count(*)::int as n from course_modules m join course_versions v on v.id = m.course_version_id
       where m.id = ${moduleId}::uuid and v.course_id = ${courseId}::uuid
         and (${lessonId}::uuid is null or exists (select 1 from course_lessons l where l.id = ${lessonId}::uuid and l.module_id = m.id))`);
    if ((rows[0]?.n ?? 0) === 0) throw new BadRequestException('That chapter or topic does not belong to this course.');
  }

  private async assertWithinDailyLimit(studentUserId: string) {
    const rows = await this.prisma.$queryRaw<{ n: number }[]>(Prisma.sql`
      select count(*)::int as n from tutor_enquiries where student_id = ${studentUserId}::uuid and enquiry_category = ${CATEGORY} and created_at > now() - interval '24 hours'`);
    if ((rows[0]?.n ?? 0) >= DAILY_QUESTION_LIMIT) throw new HttpException('You have reached today’s limit for questions. Please try again tomorrow.', HttpStatus.TOO_MANY_REQUESTS);
  }

  private async audit(actor: string, action: string, enquiryId: string, state: Record<string, unknown>) {
    await this.prisma.$executeRaw(Prisma.sql`
      insert into audit_logs (actor_user_id, action, entity_type, entity_id, after_state)
      values (${actor}::uuid, ${action}, 'TUTOR_ENQUIRY', ${enquiryId}::uuid, ${JSON.stringify(state)}::jsonb)`);
  }

  /** Delivery problems never fail the question; the idempotency key means a retry cannot notify twice. */
  private async notify(recipient: string, key: string, type: string, title: string, message: string, enquiryId: string) {
    try {
      await this.notifications.dispatchNotification({
        recipientUserId: recipient, idempotencyKey: key, notificationType: type, category: 'TUTOR', title, message,
        sourceModule: SOURCE, sourceRecordId: enquiryId, deepLinkType: 'CONVERSATION', deepLinkReference: enquiryId,
      });
    } catch (e) {
      this.logger.warn(`Notification ${type} not delivered: ${e instanceof Error ? e.message : 'unknown error'}`);
    }
  }
}
