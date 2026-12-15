import { describe, expect, it } from 'vitest';
import {
  BRAND, cleanText, ENQUIRY_CATEGORIES, enquiryMessage, enquirySchema, PRESET_MESSAGES, WHATSAPP_DISPLAY, WHATSAPP_NUMBER, whatsappUrl,
  type EnquiryLabels, type EnquiryValues,
} from '@/lib/whatsapp';
import { createT, type MessageKey } from '@/i18n/translate';
import { en } from '@/i18n/messages/en';
import { hi } from '@/i18n/messages/hi';

const valid: EnquiryValues = {
  fullName: 'Asha Rao',
  email: '',
  mobile: '',
  category: 'Course Enquiry',
  subject: 'Grade 7 maths',
  message: 'Which course suits my daughter?',
};
const errorsOf = (v: Record<string, unknown>) => {
  const r = enquirySchema.safeParse(v);
  return r.success ? {} : Object.fromEntries(r.error.issues.map((i) => [i.path.join('.'), i.message]));
};
/** What WhatsApp receives: the decoded `text` parameter of the link. */
const textOf = (url: string) => new URL(url).searchParams.get('text');

describe('enquiry form validation', () => {
  it('accepts a complete enquiry, and one with the optional details left empty', () => {
    expect(errorsOf(valid)).toEqual({});
    expect(errorsOf({ ...valid, email: 'asha@example.com', mobile: '+91 98765 43210' })).toEqual({});
  });

  it('requires name, category, subject and message, and does not accept blanks of only spaces', () => {
    const errors = errorsOf({ ...valid, fullName: '   ', category: '', subject: ' ', message: '\n\n' });
    expect(Object.keys(errors).sort()).toEqual(['category', 'fullName', 'message', 'subject']);
    // Rules return message keys; the form shows them in the visitor's language.
    expect(errors.fullName).toBe('validation.fullName');
    expect(errors.category).toBe('validation.category');
    expect(createT('en', en)(errors.fullName as MessageKey)).toBe('Enter your full name');
    expect(createT('en', en)(errors.category as MessageKey)).toBe('Choose what your enquiry is about');
  });

  it('rejects an email or mobile number that is supplied but malformed', () => {
    for (const email of ['asha', 'asha@', 'a b@example.com', '@example.com']) expect(errorsOf({ ...valid, email })).toHaveProperty('email');
    for (const mobile of ['12', 'call me', '98765-abc', '+'.repeat(3)]) expect(errorsOf({ ...valid, mobile })).toHaveProperty('mobile');
    expect(errorsOf({ ...valid, mobile: '(022) 2345-6789' })).toEqual({});
  });

  it('accepts only the listed categories', () => {
    expect(ENQUIRY_CATEGORIES).toEqual(['Course Enquiry', 'Admission & Enrolment', 'Tutor Enquiry', 'School Partnership', 'Technical Support', 'General Enquiry']);
    expect(errorsOf({ ...valid, category: 'Refund' })).toHaveProperty('category');
  });

  it('limits the length of each field', () => {
    expect(errorsOf({ ...valid, fullName: 'a'.repeat(101) })).toHaveProperty('fullName');
    expect(errorsOf({ ...valid, subject: 'a'.repeat(151) })).toHaveProperty('subject');
    expect(errorsOf({ ...valid, message: 'a'.repeat(1501) })).toHaveProperty('message');
  });
});

describe('WhatsApp message', () => {
  it('uses the official number only', () => {
    expect(WHATSAPP_NUMBER).toBe('919352276227');
    expect(WHATSAPP_DISPLAY).toBe('+91 93522 76227');
    expect(whatsappUrl()).toBe('https://wa.me/919352276227');
    for (const m of Object.values(PRESET_MESSAGES)) expect(new URL(whatsappUrl(m)).pathname).toBe('/919352276227');
  });

  it('lays out the enquiry in the agreed format, leaving out empty optional details', () => {
    expect(enquiryMessage(valid)).toBe(
      [
        'Hello Global Online Education Team,', '','I would like to make an enquiry.', '',
        'Name: Asha Rao', 'Category: Course Enquiry', 'Subject: Grade 7 maths', '',
        'Message:', 'Which course suits my daughter?', '', 'Please guide me further.',
      ].join('\n'),
    );
    const full = enquiryMessage({ ...valid, email: 'asha@example.com', mobile: '+91 98765 43210' });
    expect(full).toContain('Name: Asha Rao\nEmail: asha@example.com\nMobile: +91 98765 43210\nCategory: Course Enquiry');
  });

  it('writes the enquiry in the visitor’s language, with the category shown in that language', () => {
    const t = createT('hi', hi);
    const message = enquiryMessage(valid, hi.whatsapp!.enquiry as EnquiryLabels, t('contact.categories.course'));
    expect(message.startsWith('नमस्ते Global Online Education टीम,')).toBe(true);
    expect(message).toContain('नाम: Asha Rao');
    expect(message).toContain('श्रेणी: कोर्स संबंधी पूछताछ');
  });

  it('names the platform with the official brand in every preset', () => {
    expect(BRAND).toBe('Global Online Education');
    for (const m of Object.values(PRESET_MESSAGES)) {
      expect(m).toContain('Global Online Education');
      expect(m).not.toContain('Online Global Education');
    }
  });

  it('carries special characters and line breaks through the link unchanged', () => {
    const message = 'Fees & timings?\nLine two: 50% off? #maths\nहिंदी \u{1F60A} <b>bold</b> a+b=c / "quotes" \'single\'';
    const values = { ...valid, fullName: 'Ravi & Sons', subject: 'Q&A ?#%', message };
    const url = whatsappUrl(enquiryMessage(values));
    expect(url.startsWith('https://wa.me/919352276227?text=')).toBe(true);
    // Nothing that would end or split the parameter is left raw.
    expect(url.split('?text=')[1]).not.toMatch(/[&#?\s<>"]/);
    expect(textOf(url)).toBe(enquiryMessage(values));
    expect(textOf(url)).toContain('Name: Ravi & Sons\n');
    expect(textOf(url)).toContain('Subject: Q&A ?#%\n');
    expect(textOf(url)).toContain(message);
  });

  it('normalises Windows line endings and removes invisible control characters', () => {
    const hidden = String.fromCharCode(0x200b, 0x202e, 0x0007);
    expect(cleanText(`  one\r\ntwo\rthree${hidden}\n\n\n\nfour  `)).toBe('one\ntwo\nthree\n\nfour');
    expect(enquiryMessage({ ...valid, message: 'a\r\nb' })).toContain('Message:\na\nb\n');
  });
});
