/** Rules and labels for the admin account screens. The server decides; these only shape what is offered. */

export interface AccountRow {
  id: string;
  email: string | null;
  mobileNumber: string | null;
  accountStatus: string;
  roles: string[];
  firstName: string | null;
  lastName: string | null;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface AccountSummary {
  totalUsers: number;
  activeUsers: number;
  pendingUsers: number;
  suspendedUsers: number;
}

export interface Account extends AccountRow {
  activeSessions: number;
  invitationPending: boolean;
  linkExpiresAt: string | null;
  emailVerifiedAt?: string | null;
  mobileVerifiedAt?: string | null;
  relatedSummary?: {
    activeEnrolments: number;
    tutorVerificationStatus: string | null;
    linkedStudents: number;
  };
}

export interface AccountEvent {
  id: string;
  action: string;
  actorEmail: string | null;
  createdAt: string;
}

export type Delivery = 'SENT' | 'FAILED' | 'NOT_CONFIGURED';

export const PAGE_SIZE = 25;

export const GROUPS = [
  ['', 'All users'],
  ['administrators', 'Administrators'],
  ['tutors', 'Tutors'],
  ['students', 'Students'],
  ['parents', 'Parents'],
  ['pending', 'Pending invitations'],
  ['deactivated', 'Deactivated'],
] as const;

export const ROLE_LABELS: Record<string, string> = {
  SUPER_ADMIN: 'Super Admin',
  OPERATIONS_ADMIN: 'Operations Admin',
  ACADEMIC_ADMIN: 'Academic Admin',
  PLATFORM_ADMIN: 'Admin',
  TUTOR: 'Tutor',
  STUDENT: 'Student',
  PARENT: 'Parent',
};

const MEMBER_ROLES = ['STUDENT', 'PARENT', 'TUTOR', 'TEACHER'];

export const roleLabel = (code: string) => ROLE_LABELS[code] ?? code.replace(/_/g, ' ').toLowerCase();

export const fullName = (a: Pick<AccountRow, 'firstName' | 'lastName' | 'email' | 'mobileNumber'>) =>
  [a.firstName, a.lastName].filter(Boolean).join(' ') || a.email || a.mobileNumber || 'Unnamed account';

export const assignableRoles = (actorRoles: string[]) =>
  Object.keys(ROLE_LABELS).filter((role) => actorRoles.includes('SUPER_ADMIN') || MEMBER_ROLES.includes(role));

export const mayManage = (actorRoles: string[], targetRoles: string[]) =>
  actorRoles.includes('SUPER_ADMIN') || targetRoles.every((role) => MEMBER_ROLES.includes(role));

export function deliveryMessage(delivery: Delivery, what: 'invitation' | 'password reset') {
  if (delivery === 'SENT') return { ok: true, text: `The ${what} email has been sent.` };
  if (delivery === 'FAILED') return { ok: false, text: `The ${what} email could not be sent. Try again.` };
  return { ok: false, text: `Email delivery is not set up on this platform, so no ${what} email was sent.` };
}
