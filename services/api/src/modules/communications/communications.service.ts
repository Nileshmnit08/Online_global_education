import { ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { AuthenticatedUser } from '../identity/interfaces/identity.interfaces';

const PAGE = 20;
const MESSAGES = 50;
const ENROLLED = ['ACTIVE', 'IN_PROGRESS', 'ENROLLED', 'COMPLETED'];

/**
 * Read views over the tutor enquiry conversations. Everything starts from the caller's own participant rows, so no
 * request can name someone else's conversation into view. Writing stays with the enquiry endpoints.
 */
@Injectable()
export class CommunicationsService {
  constructor(private readonly prisma: PrismaService) {}

  async conversations(user: AuthenticatedUser, query: { search?: string; page?: number }) {
    const mine = await this.prisma.tutorConversationParticipant.findMany({
      where: { userId: user.userId, participantStatus: 'ACTIVE' },
      include: {
        conversation: {
          include: {
            enquiry: true,
            participants: true,
            messages: { where: { deletedAt: null }, orderBy: { sentAt: 'desc' }, take: 1 },
          },
        },
      },
      orderBy: { conversation: { lastActivityAt: 'desc' } },
    });
    const names = await this.names(mine.flatMap((p) => p.conversation.participants.map((x) => x.userId)));
    const courses = await this.courseTitles(mine.map((p) => p.conversation.enquiry.courseId));

    const all = mine.map((p) => {
      const { conversation } = p;
      const others = conversation.participants.filter((x) => x.userId !== user.userId);
      // A tutor is talking with the student; everyone else is talking with the tutor.
      const other = others.find((x) => x.participantRole === (p.participantRole === 'TUTOR' ? 'STUDENT' : 'TUTOR')) ?? others[0];
      const last = conversation.messages[0];
      return {
        enquiryId: conversation.enquiryId,
        conversationId: conversation.id,
        role: p.participantRole,
        withName: (other && names.get(other.userId)) || (p.participantRole === 'TUTOR' ? 'Student' : 'Tutor'),
        courseId: conversation.enquiry.courseId,
        courseTitle: conversation.enquiry.courseId ? courses.get(conversation.enquiry.courseId) ?? null : null,
        status: conversation.enquiry.enquiryStatus,
        closed: conversation.conversationStatus !== 'ACTIVE' || conversation.enquiry.enquiryStatus === 'CLOSED',
        lastMessage: last?.messageText.slice(0, 140) ?? '',
        lastActivityAt: conversation.lastActivityAt,
        lastReadAt: p.lastReadAt,
      };
    });
    const unread = await this.unreadCounts(user.userId, all);
    const needle = query.search?.trim().toLowerCase();
    const found = needle ? all.filter((c) => [c.withName, c.courseTitle ?? '', c.lastMessage].some((v) => v.toLowerCase().includes(needle))) : all;
    const page = query.page ?? 1;
    return {
      items: found.slice((page - 1) * PAGE, page * PAGE).map(({ lastReadAt: _lastReadAt, ...c }) => ({ ...c, unread: unread.get(c.conversationId) ?? 0 })),
      total: found.length,
      page,
      limit: PAGE,
      unreadTotal: [...unread.values()].reduce((sum, n) => sum + n, 0),
    };
  }

  /** The newest messages (or those before `before`), oldest first, and marks the conversation read. */
  async thread(user: AuthenticatedUser, enquiryId: string, before?: string) {
    const participant = await this.prisma.tutorConversationParticipant.findFirst({
      where: { userId: user.userId, participantStatus: 'ACTIVE', conversation: { enquiryId } },
    });
    // The same answer for "not yours" and "does not exist".
    if (!participant) throw new ForbiddenException('Not an authorised participant in this conversation');

    const rows = await this.prisma.tutorMessage.findMany({
      where: { conversationId: participant.conversationId, deletedAt: null, ...(before ? { sentAt: { lt: new Date(before) } } : {}) },
      orderBy: { sentAt: 'desc' },
      take: MESSAGES + 1,
    });
    const names = await this.names(rows.map((m) => m.senderUserId));
    if (!before) await this.prisma.tutorConversationParticipant.update({ where: { id: participant.id }, data: { lastReadAt: new Date() } });
    return {
      hasEarlier: rows.length > MESSAGES,
      messages: rows.slice(0, MESSAGES).reverse().map((m) => ({
        id: m.id,
        mine: m.senderUserId === user.userId,
        senderName: names.get(m.senderUserId) ?? 'Participant',
        text: m.messageText,
        sentAt: m.sentAt,
      })),
    };
  }

  /** Tutors a student may start a conversation with from here: published, approved tutors of their own courses. */
  async contacts(user: AuthenticatedUser) {
    const enrolments = await this.prisma.studentCourseEnrolment.findMany({
      where: { studentId: user.userId, status: { in: ENROLLED } },
      select: { courseId: true },
    });
    const courseIds = [...new Set(enrolments.map((e) => e.courseId))];
    if (!courseIds.length) return { contacts: [] };
    const expertise = await this.prisma.tutorSubjectExpertise.findMany({
      where: { courseId: { in: courseIds }, tutor: { verificationStatus: 'APPROVED' } },
      select: { courseId: true, tutor: { select: { id: true, userId: true } } },
    });
    const published = new Set(
      (await this.prisma.tutorPublicProfileSetting.findMany({ where: { tutorId: { in: expertise.map((e) => e.tutor.id) }, publicationStatus: 'PUBLISHED' }, select: { tutorId: true } })).map((s) => s.tutorId),
    );
    const names = await this.names(expertise.map((e) => e.tutor.userId));
    const courses = await this.courseTitles(courseIds);
    const contacts = expertise
      .filter((e) => published.has(e.tutor.id) && e.tutor.userId !== user.userId)
      .map((e) => ({ tutorId: e.tutor.id, tutorName: names.get(e.tutor.userId) ?? 'Tutor', courseId: e.courseId!, courseTitle: courses.get(e.courseId!) ?? 'Course' }));
    return { contacts: [...new Map(contacts.map((c) => [`${c.tutorId}:${c.courseId}`, c])).values()] };
  }

  private async unreadCounts(userId: string, list: { conversationId: string; lastReadAt: Date | null }[]) {
    const counts = await Promise.all(
      list.map((c) =>
        this.prisma.tutorMessage.count({
          where: { conversationId: c.conversationId, deletedAt: null, senderUserId: { not: userId }, ...(c.lastReadAt ? { sentAt: { gt: c.lastReadAt } } : {}) },
        }),
      ),
    );
    return new Map(list.map((c, i) => [c.conversationId, counts[i]]));
  }

  private async names(userIds: string[]) {
    const rows = await this.prisma.userProfile.findMany({ where: { userId: { in: [...new Set(userIds)] } }, select: { userId: true, displayName: true, firstName: true, lastName: true } });
    return new Map(rows.map((p) => [p.userId, p.displayName || [p.firstName, p.lastName].filter(Boolean).join(' ')]));
  }

  private async courseTitles(ids: (string | null)[]) {
    const wanted = [...new Set(ids.filter((id): id is string => !!id))];
    const rows = wanted.length ? await this.prisma.course.findMany({ where: { id: { in: wanted } }, select: { id: true, title: true } }) : [];
    return new Map(rows.map((c) => [c.id, c.title]));
  }
}
