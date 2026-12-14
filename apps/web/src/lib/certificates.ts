// Shapes returned by the certificate API. Eligibility is decided there; the screens only show it.

export interface Certificate {
  id: string;
  certificateNumber: string;
  recipientName: string;
  courseTitle: string;
  issuerName: string;
  completedAt: string;
  issuedAt: string;
  status: 'ISSUED' | 'REVOKED';
  revokedAt: string | null;
  revocationReason: string | null;
}

export interface CourseRequirements {
  courseId: string;
  courseTitle: string;
  eligible: boolean;
  requirements: { kind: string; label: string; met: boolean }[];
}

export interface CertificateOverview {
  certificates: Certificate[];
  courses: CourseRequirements[];
}

export interface Achievements {
  certificatesEarned: number;
  lessonsCompleted: number;
  coursesCompleted: { courseId: string; title: string; completedAt: string | null }[];
  examinationsPassed: { attemptId: string; title: string; marksObtained: number; totalMarks: number; percentage: number; publishedAt: string }[];
}

export interface Verification extends Pick<Certificate, 'certificateNumber' | 'recipientName' | 'courseTitle' | 'issuerName' | 'completedAt' | 'issuedAt'> {
  status: 'VALID' | 'REVOKED';
}

export interface CertificateDetail extends Certificate {
  events: { eventType: 'ISSUED' | 'REVOKED'; reason: string | null; createdAt: string; actorName: string | null }[];
}

export interface CertificateRule {
  courseId: string;
  title: string;
  courseStatus: string;
  isEnabled: boolean;
  requiredExaminationIds: string[];
  requiredAssignmentIds: string[];
  examinations: { id: string; title: string }[];
  assignments: { id: string; title: string }[];
}

/** The same date the PDF prints, whatever the reader's time zone. */
export const certificateDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

export const verifyPath = (certificateNumber: string) => `/verify-certificate/${encodeURIComponent(certificateNumber)}`;
