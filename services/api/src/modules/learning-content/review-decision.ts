/**
 * A review waiting for a decision is `PENDING` to the application, but the table only accepts
 * `IN_REVIEW`, `APPROVED` or `REJECTED` (check constraint from migration 0024). Use these at the database boundary.
 */
export const PENDING_IN_DATABASE = 'IN_REVIEW';

export const toStoredDecision = (decision: string) => (decision === 'PENDING' ? PENDING_IN_DATABASE : decision);

export const fromStoredDecision = (decision: string) => (decision === PENDING_IN_DATABASE ? 'PENDING' : decision);
