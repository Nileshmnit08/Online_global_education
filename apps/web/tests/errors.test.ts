import { describe, expect, it } from 'vitest';
import { ApiError } from '@/lib/api';
import { classifyError, isRetryableError, retryDelayMs } from '@/lib/errors';

describe('error classification and retry policy', () => {
  it('classifies offline state calmly and marks it retryable', () => {
    const res = classifyError(new ApiError('fail', 0, 'NETWORK'), false);
    expect(res.kind).toBe('offline');
    expect(res.messageKey).toBe('errors.offline');
    expect(res.retryable).toBe(true);
    expect(res.tone).toBe('calm');
  });

  it('classifies timeout as calm and retryable', () => {
    const err = new ApiError('timeout', 0, 'TIMEOUT');
    const res = classifyError(err, true);
    expect(res.kind).toBe('timeout');
    expect(res.messageKey).toBe('errors.loadingLonger');
    expect(res.retryable).toBe(true);
    expect(isRetryableError(err)).toBe(true);
  });

  it('classifies 500 and DATABASE_UNAVAILABLE as calm service issue without technical detail', () => {
    for (const err of [
      new ApiError('Internal', 500, 'INTERNAL_SERVER_ERROR'),
      new ApiError('DB down', 503, 'DATABASE_UNAVAILABLE'),
    ]) {
      const res = classifyError(err, true);
      expect(res.kind).toBe('service');
      expect(res.messageKey).toBe('errors.serviceIssue');
      expect(res.retryable).toBe(true);
      expect(res.tone).toBe('calm');
    }
  });

  it('never retries 401 session expired or 403 forbidden', () => {
    const unauth = new ApiError('Unauthorized', 401, 'UNAUTHORIZED');
    const forbidden = new ApiError('Forbidden', 403, 'FORBIDDEN');
    expect(isRetryableError(unauth)).toBe(false);
    expect(isRetryableError(forbidden)).toBe(false);
    expect(classifyError(unauth, true).kind).toBe('session_expired');
    expect(classifyError(forbidden, true).kind).toBe('forbidden');
  });

  it('respects Retry-After and bounds exponential backoff', () => {
    const rateLimited = new ApiError('Too many', 429, 'TOO_MANY_REQUESTS', 4500);
    expect(isRetryableError(rateLimited)).toBe(true);
    expect(retryDelayMs(0, rateLimited)).toBe(4500);
    const delay0 = retryDelayMs(0, new ApiError('err', 500, 'ERR'));
    const delay1 = retryDelayMs(1, new ApiError('err', 500, 'ERR'));
    expect(delay0).toBeGreaterThanOrEqual(1000);
    expect(delay0).toBeLessThan(1500);
    expect(delay1).toBeGreaterThanOrEqual(2000);
    expect(delay1).toBeLessThan(2500);
  });
});
