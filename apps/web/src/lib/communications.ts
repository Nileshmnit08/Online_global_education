// Notification groups, onward links, and the shapes of the conversation and announcement endpoints (EDU-WEB-023).
import type { AppNotification } from '@/lib/account';
import { notificationHref as tutorPathHref } from '@/lib/tutorAccount';

export const TABS = ['All', 'Classes', 'Assignments', 'Courses', 'System Updates', 'Messages'] as const;
export type Tab = (typeof TABS)[number];

const GROUP: Record<string, Tab> = {
  LIVE_CLASS: 'Classes', ASSIGNMENT: 'Assignments', EXAMINATION: 'Assignments', ACADEMIC: 'Courses', STUDY_PLANNER: 'Courses',
  TUTOR: 'Messages', PLATFORM: 'System Updates', SECURITY: 'System Updates',
};
/** An announcement about one course belongs with courses; any other, and anything unknown, is a system update. */
const tabOf = (n: { category: string; deepLinkType?: string | null }): Tab =>
  n.category === 'INSTITUTION' && n.deepLinkType === 'COURSE' ? 'Courses' : GROUP[n.category] ?? 'System Updates';
export const inTab = (n: { category: string; deepLinkType?: string | null }, tab: Tab) => tab === 'All' || tabOf(n) === tab;

const ID = /^[0-9a-f-]{36}$/i;
const STUDENT_LINKS: Record<string, (id: string) => string> = {
  COURSE: (id) => `/student/courses/${id}`,
  ASSIGNMENT: (id) => `/student/assignments/${id}`,
  EXAMINATION: (id) => `/student/examinations/${id}`,
  RESULT: (id) => `/student/examinations/results/${id}`,
  CERTIFICATE: (id) => `/student/certificates/${id}`,
  CONVERSATION: (id) => `/student/messages?c=${id}`,
  CLASS: (id) => `/student/classes/${id}`,
};
const TUTOR_LINKS: Record<string, (id: string) => string> = {
  COURSE: (id) => `/tutor/courses/${id}`,
  CONVERSATION: (id) => `/tutor/messages?c=${id}`,
  CLASS: (id) => `/tutor/classes/${id}`,
};

/** Where a notification leads. Only known kinds with a plain identifier become links. */
export function onwardHref(portal: 'student' | 'tutor', n: Pick<AppNotification, 'deepLinkType' | 'deepLinkReference'>): string | null {
  const make = (portal === 'student' ? STUDENT_LINKS : TUTOR_LINKS)[n.deepLinkType ?? ''];
  if (make && n.deepLinkReference && ID.test(n.deepLinkReference)) return make(n.deepLinkReference);
  return portal === 'tutor' ? tutorPathHref(n) : null;
}

export interface Conversation {
  enquiryId: string; conversationId: string; role: string; withName: string; courseId: string | null; courseTitle: string | null;
  status: string; closed: boolean; lastMessage: string; lastActivityAt: string; unread: number;
}
export interface ConversationList { items: Conversation[]; total: number; page: number; limit: number; unreadTotal: number }
export interface Thread { hasEarlier: boolean; messages: { id: string; mine: boolean; senderName: string; text: string; sentAt: string }[] }
export interface Contact { tutorId: string; tutorName: string; courseId: string; courseTitle: string }

export interface Announcement {
  id: string; title: string; message: string; targetType: string; courseId: string | null; priority: string;
  publicationStatus: string; publishAt: string | null; expiresAt: string | null; createdAt: string; delivered: number; read: number;
}
export const AUDIENCE_LABEL: Record<string, string> = {
  ALL_USERS: 'All users', ALL_STUDENTS: 'All students', ALL_TUTORS: 'All tutors', COURSE: 'One course',
  ACADEMIC_GROUP: 'Academic group', ACADEMIC_CONTEXT: 'Academic context', INSTITUTION: 'Institution',
};

/** A published announcement with a future time is scheduled; one past its expiry has ended. */
export function announcementState(a: Pick<Announcement, 'publicationStatus' | 'publishAt' | 'expiresAt'>, now = new Date()) {
  if (a.publicationStatus !== 'PUBLISHED') return a.publicationStatus === 'DRAFT' ? 'Draft' : a.publicationStatus === 'CANCELLED' ? 'Cancelled' : 'Expired';
  if (a.expiresAt && new Date(a.expiresAt) <= now) return 'Expired';
  return a.publishAt && new Date(a.publishAt) > now ? 'Scheduled' : 'Published';
}
