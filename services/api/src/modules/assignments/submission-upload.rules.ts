/**
 * Rules for a student's assignment attachments (EDU-ASSIGNMENT-UPLOAD-URL-FIX-001). One place, so the upload,
 * completion and clean-up paths agree on where files live and how long an upload may take.
 */

/** The kinds of file the submission form offers (PDF, Word, JPG, PNG); see apps/web/src/lib/assignment.ts. */
export const SUBMISSION_RESOURCE_TYPES = ['PDF', 'WORKSHEET', 'IMAGE'] as const;

export const SUBMISSION_ALLOWED_MIME = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/jpeg',
  'image/png',
]);

/** The largest file the bucket accepts (the per-type limits in the storage adapter are lower for images). */
export const SUBMISSION_MAX_BYTES = 50 * 1024 * 1024;

/** How long a student has to send the file after asking for an address. Enforced when the upload is completed. */
export const UPLOAD_WINDOW_MS = 15 * 60 * 1000;
/** Allowance for a slow network finishing right at the end of the window. */
export const COMPLETE_GRACE_MS = 2 * 60 * 1000;
/** Pending uploads older than this are removed by the clean-up command. */
export const ABANDONED_AFTER_MS = 24 * 60 * 60 * 1000;

export const SUBMISSION_KEY_ROOT = 'submissions/';

/** `submissions/{assignmentId}/{studentId}/` — the path itself records whose file it is. */
export const submissionKeyPrefix = (assignmentId: string, studentId: string): string =>
  `${SUBMISSION_KEY_ROOT}${assignmentId}/${studentId}/`;

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const KEY = new RegExp(`^submissions/(${UUID})/(${UUID})/[0-9a-f-]{36}-[A-Za-z0-9._-]{1,120}$`, 'i');

export const isSubmissionKey = (key: string): boolean => KEY.test(key);

/** Signed download links are good for five minutes. */
export const SUBMISSION_DOWNLOAD_TTL_SECONDS = 300;
