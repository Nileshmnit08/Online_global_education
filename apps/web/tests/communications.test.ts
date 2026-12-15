import { describe, expect, it } from 'vitest';
import { announcementState, inTab, onwardHref, TABS } from '@/lib/communications';

const ID = '11111111-2222-3333-4444-555555555555';
const link = (deepLinkType: string, deepLinkReference: string) => ({ deepLinkType, deepLinkReference });

describe('notification tabs', () => {
  it('puts each category in one tab besides All', () => {
    for (const [category, tab] of [['TUTOR', 'Messages'], ['INSTITUTION', 'System Updates'], ['ASSIGNMENT', 'Assignments'], ['SECURITY', 'System Updates'], ['LIVE_CLASS', 'Classes'], ['ACADEMIC', 'Courses']] as const) {
      expect(TABS.filter((t) => inTab({ category }, t))).toEqual(['All', tab]);
    }
  });

  it('keeps an unknown category visible under System Updates', () => {
    expect(inTab({ category: 'SOMETHING_NEW' }, 'System Updates')).toBe(true);
    expect(inTab({ category: 'INSTITUTION', deepLinkType: 'COURSE' }, 'Courses')).toBe(true);
  });
});

describe('onward links', () => {
  it('leads to the page of the signed-in portal', () => {
    expect(onwardHref('student', link('CONVERSATION', ID))).toBe(`/student/messages?c=${ID}`);
    expect(onwardHref('tutor', link('CONVERSATION', ID))).toBe(`/tutor/messages?c=${ID}`);
    expect(onwardHref('student', link('RESULT', ID))).toBe(`/student/examinations/results/${ID}`);
  });

  it('makes no link from an unsafe reference or an unknown kind', () => {
    expect(onwardHref('student', link('COURSE', '../../admin'))).toBeNull();
    expect(onwardHref('student', link('COURSE', 'https://example.test'))).toBeNull();
    expect(onwardHref('student', link('SOMETHING_NEW', ID))).toBeNull();
  });
});

describe('announcement state', () => {
  const now = new Date('2026-06-15T12:00:00Z');
  const state = (publicationStatus: string, publishAt: string | null = null, expiresAt: string | null = null) =>
    announcementState({ publicationStatus, publishAt, expiresAt }, now);

  it('names drafts, cancellations, schedules and expiry', () => {
    expect(state('DRAFT')).toBe('Draft');
    expect(state('CANCELLED')).toBe('Cancelled');
    expect(state('PUBLISHED', '2026-06-16T00:00:00Z')).toBe('Scheduled');
    expect(state('PUBLISHED', '2026-06-14T00:00:00Z')).toBe('Published');
    expect(state('PUBLISHED', '2026-06-01T00:00:00Z', '2026-06-15T12:00:00Z')).toBe('Expired');
  });
});
