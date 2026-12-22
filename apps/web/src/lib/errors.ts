import type { MessageKey } from '@/i18n/translate';
import { ApiError } from './api';

export type ErrorKind =
  | 'offline'
  | 'timeout'
  | 'session_expired'
  | 'forbidden'
  | 'rate_limited'
  | 'service'
  | 'unknown';

export interface ClassifiedError {
  kind: ErrorKind;
  titleKey: MessageKey;
  messageKey: MessageKey;
  retryable: boolean;
  tone: 'calm' | 'warning' | 'critical';
  detail?: string;
}

/**
 * Returns true only for transient failures that are safe to retry automatically
 * or on network reconnection. Never retries auth, permission, or 4xx validation errors.
 */
export function isRetryableError(error: unknown): boolean {
  if (!(error instanceof ApiError)) return true;
  if (error.code === 'SIGNED_OUT' || error.code === 'ABORTED') return false;
  if (error.status === 401 || error.status === 403) return false;
  if (error.status >= 400 && error.status < 500 && error.status !== 408 && error.status !== 429) return false;
  return true;
}

/**
 * Controlled exponential backoff with jitter, respecting server Retry-After when provided.
 */
export function retryDelayMs(attempt: number, error: unknown): number {
  if (error instanceof ApiError && typeof error.retryAfterMs === 'number' && error.retryAfterMs > 0) {
    return Math.min(30_000, error.retryAfterMs);
  }
  const base = Math.min(16_000, 1_000 * 2 ** attempt);
  const jitter = Math.floor(Math.random() * 400);
  return base + jitter;
}

/**
 * Maps an unknown error + browser online state into a calm, localized UI classification.
 * Never exposes technical database or stack details.
 */
export function classifyError(error: unknown, isOnline = typeof navigator !== 'undefined' ? navigator.onLine : true): ClassifiedError {
  if (!isOnline) {
    return {
      kind: 'offline',
      titleKey: 'errors.offlineTitle',
      messageKey: 'errors.offline',
      retryable: true,
      tone: 'calm',
    };
  }

  if (error instanceof ApiError) {
    if (error.status === 401 || error.code === 'SIGNED_OUT') {
      return {
        kind: 'session_expired',
        titleKey: 'errors.sessionExpiredTitle',
        messageKey: 'errors.sessionExpired',
        retryable: false,
        tone: 'critical',
      };
    }
    if (error.status === 403) {
      return {
        kind: 'forbidden',
        titleKey: 'errors.forbiddenTitle',
        messageKey: 'errors.forbidden',
        retryable: false,
        tone: 'warning',
      };
    }
    if (error.status === 429) {
      return {
        kind: 'rate_limited',
        titleKey: 'errors.rateLimitedTitle',
        messageKey: 'errors.rateLimited',
        retryable: true,
        tone: 'warning',
      };
    }
    if (error.code === 'TIMEOUT' || error.status === 408) {
      return {
        kind: 'timeout',
        titleKey: 'errors.loadingLongerTitle',
        messageKey: 'errors.loadingLonger',
        retryable: true,
        tone: 'calm',
      };
    }
    if (error.code === 'NETWORK') {
      return {
        kind: 'offline',
        titleKey: 'errors.offlineTitle',
        messageKey: 'errors.offline',
        retryable: true,
        tone: 'calm',
      };
    }
    if (error.status >= 500 || error.code === 'DATABASE_UNAVAILABLE') {
      return {
        kind: 'service',
        titleKey: 'errors.serviceIssueTitle',
        messageKey: 'errors.serviceIssue',
        retryable: true,
        tone: 'calm',
      };
    }
    if (error.status >= 400 && error.status < 500) {
      return {
        kind: 'unknown',
        titleKey: 'errors.serviceIssueTitle',
        messageKey: 'errors.serviceIssue',
        retryable: false,
        tone: 'warning',
        detail: error.message,
      };
    }
  }

  return {
    kind: 'service',
    titleKey: 'errors.serviceIssueTitle',
    messageKey: 'errors.serviceIssue',
    retryable: true,
    tone: 'calm',
  };
}
