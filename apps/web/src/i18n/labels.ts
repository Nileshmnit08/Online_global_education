import { words } from '@/lib/discovery';
import type { MessageKey, T } from './translate';

// Names for the API's fixed values. A value the dictionary does not know yet is shown as readable words,
// never as a raw code or a message key.
const label = (t: T, group: string, value: string | null | undefined) => {
  if (!value) return '';
  const key = `${group}.${value}`;
  return t.has(key) ? t(key as MessageKey) : words(value);
};

export const difficultyLabel = (t: T, v?: string | null) => label(t, 'catalogue.difficulty', v);
export const lessonTypeLabel = (t: T, v?: string | null) => label(t, 'catalogue.lessonType', v);
export const serviceTypeLabel = (t: T, v?: string | null) => label(t, 'tutors.serviceType', v);
export const formatLabel = (t: T, v?: string | null) => label(t, 'tutors.format', v);

/** A language's name in the interface's language ("Hindi", "हिन्दी", "Hindi"…); the code if unknown. */
export function languageLabel(code: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: 'language' }).of(code) ?? code;
  } catch {
    return code;
  }
}
