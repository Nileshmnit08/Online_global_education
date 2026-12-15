import { z } from 'zod';
import { en } from '@/i18n/messages/en';
import { MOBILE } from './validation';

// The one official contact channel. Nothing is sent from this site: these links open WhatsApp with a
// message filled in, and the visitor still has to press Send there.
export const WHATSAPP_DISPLAY = '+91 93522 76227';
export const WHATSAPP_NUMBER = '919352276227';
/** The helpline: the same approved number, for a phone call. */
export const HELPLINE_TEL = 'tel:+919352276227';
export const BRAND = 'Global Online Education';

/** The categories as sent (stable values); the form shows each in the visitor's language. */
export const ENQUIRY_CATEGORIES = [
  'Course Enquiry',
  'Admission & Enrolment',
  'Tutor Enquiry',
  'School Partnership',
  'Technical Support',
  'General Enquiry',
] as const;
export type EnquiryCategory = (typeof ENQUIRY_CATEGORIES)[number];
/** Each category's message key in contact.categories. */
export const CATEGORY_KEYS: Record<EnquiryCategory, keyof typeof en.contact.categories> = {
  'Course Enquiry': 'course',
  'Admission & Enrolment': 'admission',
  'Tutor Enquiry': 'tutor',
  'School Partnership': 'school',
  'Technical Support': 'technical',
  'General Enquiry': 'general',
};

export const LIMITS = { name: 100, email: 254, mobile: 20, subject: 150, message: 1500 } as const;

const text = (max: number, required: string, tooLong: string) =>
  z.string().trim().min(1, required).max(max, tooLong);

// The messages are dictionary keys; the form shows them in the visitor's language.
export const enquirySchema = z.object({
  fullName: text(LIMITS.name, 'validation.fullName', 'validation.maxName'),
  email: z
    .string()
    .trim()
    .max(LIMITS.email, 'validation.enquiryEmailLong')
    .refine((v) => v === '' || z.email().safeParse(v).success, 'validation.enquiryEmail'),
  mobile: z
    .string()
    .trim()
    .refine((v) => v === '' || MOBILE.test(v), 'validation.enquiryMobile'),
  category: z.enum(ENQUIRY_CATEGORIES, { message: 'validation.category' }),
  subject: text(LIMITS.subject, 'validation.subject', 'validation.maxSubject'),
  message: text(LIMITS.message, 'validation.message', 'validation.maxMessage'),
});
export type EnquiryValues = z.infer<typeof enquirySchema>;

/** Plain text only: line endings made consistent and invisible control characters removed. */
export function cleanText(value: string) {
  return value
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export type EnquiryLabels = typeof en.whatsapp.enquiry;

/**
 * The message a visitor sends from the enquiry form, in the visitor's language (English by default).
 * Optional details left empty are not listed. `category` is the category as the visitor saw it.
 */
export function enquiryMessage(v: EnquiryValues, labels: EnquiryLabels = en.whatsapp.enquiry, category: string = v.category) {
  const lines = [
    labels.greeting,
    '',
    labels.intro,
    '',
    `${labels.name}: ${cleanText(v.fullName)}`,
    ...(cleanText(v.email) ? [`${labels.email}: ${cleanText(v.email)}`] : []),
    ...(cleanText(v.mobile) ? [`${labels.mobile}: ${cleanText(v.mobile)}`] : []),
    `${labels.category}: ${category}`,
    `${labels.subject}: ${cleanText(v.subject)}`,
    '',
    `${labels.message}:`,
    cleanText(v.message),
    '',
    labels.closing,
  ];
  return lines.join('\n');
}

/** Ready-made openings for the quick contact buttons, in English; pages use the translated ones. */
export const PRESET_MESSAGES = {
  general: en.whatsapp.general,
  course: en.whatsapp.course,
  tutor: en.whatsapp.tutor,
  platform: en.whatsapp.platform,
} as const;

/** WhatsApp's click-to-chat address for the official number, with the text encoded. */
export function whatsappUrl(message?: string) {
  const base = `https://wa.me/${WHATSAPP_NUMBER}`;
  return message ? `${base}?text=${encodeURIComponent(message)}` : base;
}
