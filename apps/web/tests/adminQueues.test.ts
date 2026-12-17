import { describe, expect, it } from 'vitest';
import {
  actionBody, actionsForItem, actionUrl, applicantHeadline, applicantName, applicationsPath, completion, decisionsFor,
  friendlyError, isRetryable, pageCount, parseTab, QUEUES, queueListPath, reasonProblem, statusLabel, statusTone, withDecision, withItemStatus,
  type ApplicationRow, type ApplicationsPage,
} from '@/lib/adminQueues';
import { ApiError } from '@/lib/api';

const row = (id: string, status: ApplicationRow['verificationStatus'], over: Partial<ApplicationRow> = {}): ApplicationRow => ({
  id, userId: `u-${id}`, professionalDisplayName: 'Asha Rao', headline: 'Maths tutor', tutorEmail: 'asha@example.test',
  verificationStatus: status, profileCompletionPercentage: 80, submittedAt: '2026-05-01T10:00:00Z', updatedAt: '2026-05-02T10:00:00Z', ...over,
});
const page = (rows: ApplicationRow[]): ApplicationsPage => ({
  applications: rows, total: rows.length, limit: 25, offset: 0,
  counts: { ALL: 3, SUBMITTED: 2, APPROVED: 1, REJECTED: 0, SUSPENDED: 0 },
});

describe('applicationsPath', () => {
  it('asks the server for one page and leaves out empty filters', () => {
    expect(applicationsPath({ status: '', query: '  ', page: 1, pageSize: 25 })).toBe('/admin/tutors/applications?limit=25&offset=0');
  });
  it('turns the page number into an offset and sends the status and trimmed search', () => {
    expect(applicationsPath({ status: 'SUBMITTED', query: ' asha rao ', page: 3, pageSize: 10 }))
      .toBe('/admin/tutors/applications?limit=10&offset=20&status=SUBMITTED&query=asha+rao');
  });
});

describe('pageCount', () => {
  it('is never below one page', () => {
    expect(pageCount(0, 25)).toBe(1);
    expect(pageCount(25, 25)).toBe(1);
    expect(pageCount(26, 25)).toBe(2);
    expect(pageCount(101, 50)).toBe(3);
  });
});

describe('completion', () => {
  it('rounds and keeps the figure between 0 and 100', () => {
    expect(completion({ profileCompletionPercentage: 66.6 })).toBe(67);
    expect(completion({ profileCompletionPercentage: 140 })).toBe(100);
    expect(completion({ profileCompletionPercentage: -3 })).toBe(0);
    expect(completion({ profileCompletionPercentage: Number.NaN })).toBe(0);
  });
});

describe('fallbacks', () => {
  it('names an applicant by display name, then email, then says nothing was provided', () => {
    expect(applicantName({ professionalDisplayName: 'Asha Rao', tutorEmail: 'a@x.test' })).toBe('Asha Rao');
    expect(applicantName({ professionalDisplayName: '  ', tutorEmail: 'a@x.test' })).toBe('a@x.test');
    expect(applicantName({ professionalDisplayName: null, tutorEmail: null })).toBe('Name not provided yet');
  });
  it('says plainly when there is no headline', () => {
    expect(applicantHeadline({ headline: null })).toBe('No headline written yet');
    expect(applicantHeadline({ headline: ' Physics ' })).toBe('Physics');
  });
  it('reads statuses in plain words', () => {
    expect(statusLabel('UNDER_REVIEW')).toBe('Under review');
    expect(statusLabel('ADDITIONAL_INFORMATION_REQUIRED')).toBe('More information requested');
    expect(statusLabel('SOMETHING_NEW')).toBe('Something new');
    expect(statusLabel(null)).toBe('—');
  });
  it('gives each status a tone', () => {
    expect(statusTone('APPROVED')).toBe('good');
    expect(statusTone('SUSPENDED')).toBe('bad');
    expect(statusTone('SUBMITTED')).toBe('info');
    expect(statusTone('PENDING_APPROVAL')).toBe('info');
    expect(statusTone('DRAFT')).toBe('neutral');
  });
});

describe('decisionsFor', () => {
  it.each([
    ['SUBMITTED', ['approve', 'reject']],
    ['UNDER_REVIEW', ['approve', 'reject']],
    ['ADDITIONAL_INFORMATION_REQUIRED', ['approve', 'reject']],
    ['APPROVED', ['suspend']],
    ['REJECTED', []],
    ['SUSPENDED', []],
    ['DRAFT', []],
  ])('%s offers %j', (status, expected) => {
    expect(decisionsFor(status)).toEqual(expected);
  });
});

describe('reasonProblem', () => {
  it('requires a reason when asked to', () => {
    expect(reasonProblem('', true)).toMatch(/Write the reason/);
    expect(reasonProblem('   ', true)).toMatch(/Write the reason/);
  });
  it('lets an optional note be empty', () => {
    expect(reasonProblem('', false)).toBeNull();
  });
  it('matches the server minimum of five characters', () => {
    expect(reasonProblem('abcd', true)).toMatch(/at least 5/);
    expect(reasonProblem('abcde', true)).toBeNull();
    expect(reasonProblem('  abcd  ', true)).toMatch(/at least 5/);
  });
  it('refuses a reason longer than the server accepts', () => {
    expect(reasonProblem('x'.repeat(1001), true)).toMatch(/under 1000/);
  });
});

describe('withDecision (the optimistic change)', () => {
  const before = page([row('a', 'SUBMITTED'), row('b', 'APPROVED')]);
  it('shows the new status and moves the counts by one', () => {
    const after = withDecision(before, 'a', 'APPROVED');
    expect(after.applications.find((a) => a.id === 'a')!.verificationStatus).toBe('APPROVED');
    expect(after.counts).toMatchObject({ SUBMITTED: 1, APPROVED: 2, ALL: 3 });
  });
  it('leaves the original untouched, so a rollback is just putting it back', () => {
    withDecision(before, 'a', 'REJECTED');
    expect(before.applications[0].verificationStatus).toBe('SUBMITTED');
    expect(before.counts.SUBMITTED).toBe(2);
  });
  it('never takes a count below zero', () => {
    const odd = { ...before, counts: { ...before.counts, SUBMITTED: 0 } };
    expect(withDecision(odd, 'a', 'APPROVED').counts.SUBMITTED).toBe(0);
  });
  it('does nothing for an application that is not on this page or already has that status', () => {
    expect(withDecision(before, 'zzz', 'APPROVED')).toBe(before);
    expect(withDecision(before, 'b', 'APPROVED')).toBe(before);
  });
});

describe('friendlyError', () => {
  it('says so when offline, whatever the error was', () => {
    expect(friendlyError(new ApiError('x', 500, 'X'), false)).toMatch(/offline/i);
  });
  it('explains a refusal of access without technical words', () => {
    expect(friendlyError(new ApiError('Forbidden resource', 403, 'FORBIDDEN'), true)).toMatch(/role does not have access/);
  });
  it('maps timeouts, network faults and server faults', () => {
    expect(friendlyError(new ApiError('t', 0, 'TIMEOUT'), true)).toMatch(/taking too long/);
    expect(friendlyError(new ApiError('t', 0, 'NETWORK'), true)).toMatch(/Cannot reach the server/);
    expect(friendlyError(new ApiError('boom at Object.run (/srv/x.js:1)', 500, 'X'), true)).toBe('Something went wrong on our side. Try again in a moment.');
  });
  it('keeps the server’s own sentence for a conflict, which tells the admin what to do', () => {
    expect(friendlyError(new ApiError('This application is already approved. Refresh the list.', 409, 'CONFLICT'), true)).toMatch(/already approved/);
  });
  it('never shows an endpoint address or a stack trace', () => {
    expect(friendlyError(new ApiError('Cannot POST /api/v1/admin/tutors/1/approve', 400, 'X'), true)).not.toMatch(/api\/v1/);
    expect(friendlyError(new Error('fetch failed https://example.test/api/v1/x'), true)).toBe('Something went wrong. Try again.');
  });
});

describe('isRetryable', () => {
  it('retries a read only for faults that may pass', () => {
    expect(isRetryable(new ApiError('', 0, 'NETWORK'))).toBe(true);
    expect(isRetryable(new ApiError('', 0, 'TIMEOUT'))).toBe(true);
    expect(isRetryable(new ApiError('', 503, 'X'))).toBe(true);
    expect(isRetryable(new ApiError('', 403, 'X'))).toBe(false);
    expect(isRetryable(new ApiError('', 409, 'X'))).toBe(false);
    expect(isRetryable(new Error('x'))).toBe(false);
  });
});

describe('moderation queues', () => {
  it('only filters on a status when the endpoint supports one', () => {
    expect(queueListPath(QUEUES.services, 'APPROVED')).toBe('/admin/tutor-services?status=APPROVED');
    expect(queueListPath(QUEUES.services, '')).toBe('/admin/tutor-services');
    expect(queueListPath(QUEUES.moderation, 'OPEN')).toBe('/admin/tutor-communication/reports');
  });
  it('shows each item only the actions that fit its status', () => {
    expect(actionsForItem(QUEUES.services, 'PENDING_APPROVAL').map((a) => a.label)).toEqual(['Approve', 'Reject']);
    expect(actionsForItem(QUEUES.services, 'APPROVED').map((a) => a.label)).toEqual(['Suspend']);
    expect(actionsForItem(QUEUES.services, 'REJECTED')).toEqual([]);
    expect(actionsForItem(QUEUES.leave, 'PENDING').map((a) => a.label)).toEqual(['Approve', 'Reject']);
    expect(actionsForItem(QUEUES.leave, 'CANCELLED')).toEqual([]);
    expect(actionsForItem(QUEUES.reviews, 'PUBLISHED').map((a) => a.label)).toEqual(['Hide']);
    expect(actionsForItem(QUEUES.moderation, 'RESOLVED')).toEqual([]);
  });
  it('requires a reason to reject or suspend a service or profile, not to approve', () => {
    for (const q of [QUEUES.services, QUEUES.publications]) {
      const byLabel = Object.fromEntries(q.actions.map((a) => [a.label, a]));
      expect(byLabel.Approve.reason).toBeFalsy();
      expect(byLabel.Reject.reason).toBe(true);
      expect(byLabel.Suspend.reason).toBe(true);
    }
  });
  it('sends the note under the key each endpoint reads, and nothing where there is none', () => {
    const reject = QUEUES.services.actions.find((a) => a.label === 'Reject')!;
    expect(actionBody(reject, '  Not enough detail  ')).toBe('{"reviewNotes":"Not enough detail"}');
    expect(actionBody(QUEUES.leave.actions[0], '')).toBe('{}');
    expect(actionBody(QUEUES.moderation.actions[0], 'Spoke to both')).toBe('{"resolutionNotes":"Spoke to both"}');
    expect(actionBody(QUEUES.reviews.actions[0], 'ignored')).toBeUndefined();
  });
  it('builds the address of each action, including restricting a conversation', () => {
    expect(actionUrl(QUEUES.services, QUEUES.services.actions[0], { id: 's1' })).toBe('/admin/tutor-services/s1/approve');
    expect(actionUrl(QUEUES.publications, QUEUES.publications.actions[0], { tutorId: 't1' })).toBe('/admin/tutor-publications/t1/approve');
    const restrict = QUEUES.moderation.actions.find((a) => a.label === 'Restrict conversation')!;
    expect(actionUrl(QUEUES.moderation, restrict, { id: 'r1', conversationId: 'c9' })).toBe('/admin/tutor-communication/conversations/c9/restrict');
  });
  it('shows one item in its new status without touching the others', () => {
    const data = { services: [{ id: 'a', publicationStatus: 'PENDING_APPROVAL' }, { id: 'b', publicationStatus: 'PENDING_APPROVAL' }] };
    const next = withItemStatus(QUEUES.services, data, 'a', 'APPROVED') as typeof data;
    expect(next.services.map((s) => s.publicationStatus)).toEqual(['APPROVED', 'PENDING_APPROVAL']);
    expect(data.services[0].publicationStatus).toBe('PENDING_APPROVAL');
  });
});

describe('parseTab', () => {
  it('falls back to the users tab for anything unknown', () => {
    expect(parseTab(null)).toBe('users');
    expect(parseTab('nonsense')).toBe('users');
    expect(parseTab('verification')).toBe('verification');
    expect(parseTab('moderation')).toBe('moderation');
  });
});
