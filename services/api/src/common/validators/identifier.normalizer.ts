export function normalizeEmail(email?: string | null): string | null {
  if (!email) return null;
  const trimmed = email.trim().toLowerCase();
  return trimmed.length > 0 ? trimmed : null;
}

export function normalizeMobile(mobile?: string | null): string | null {
  if (!mobile) return null;
  const cleaned = mobile.trim().replace(/[^0-9+]/g, '');
  return cleaned.length >= 7 ? cleaned : null;
}
