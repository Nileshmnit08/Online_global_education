import { evaluateEligibility, EligibilityFacts } from '../certificate-eligibility';
import { renderCertificate } from '../certificate-pdf';

const day = (n: number) => new Date(Date.UTC(2026, 0, n));
const earned = (): EligibilityFacts => ({
  enrolled: true,
  recipientName: 'Asha Rao',
  courseTitle: 'Algebra Foundations',
  lessons: { total: 2, completed: 2, lastCompletedAt: day(3) },
  examinations: [{ id: 'e1', title: 'Final', available: true, passedAt: day(5) }],
  assignments: [{ id: 'a1', title: 'Project', available: true, passedAt: day(4) }],
});

describe('certificate eligibility', () => {
  it('is met when every requirement is, dated by the last one satisfied', () => {
    const result = evaluateEligibility(earned());
    expect(result.eligible).toBe(true);
    expect(result.completedAt).toEqual(day(5));
  });

  it.each<[string, Partial<EligibilityFacts>]>([
    ['not enrolled', { enrolled: false }],
    ['no name', { recipientName: '  ' }],
    ['a name the PDF cannot print', { recipientName: 'आशा' }],
    ['a lesson unfinished', { lessons: { total: 2, completed: 1, lastCompletedAt: day(3) } }],
    ['a course with no required lessons', { lessons: { total: 0, completed: 0, lastCompletedAt: null } }],
    ['no examination named', { examinations: [] }],
    ['an examination not passed or not released', { examinations: [{ id: 'e1', title: 'Final', available: true, passedAt: null }] }],
    ['a required examination withdrawn', { examinations: [{ id: 'e1', title: '', available: false, passedAt: null }] }],
    ['an assignment not passed or not released', { assignments: [{ id: 'a1', title: 'Project', available: true, passedAt: null }] }],
  ])('is not met with %s', (_, change) => {
    const result = evaluateEligibility({ ...earned(), ...change });
    expect(result.eligible).toBe(false);
    expect(result.completedAt).toBeNull();
  });

  it('needs no assignment when the course names none', () => {
    expect(evaluateEligibility({ ...earned(), assignments: [] }).eligible).toBe(true);
  });
});

describe('certificate PDF', () => {
  // pdfkit writes text as hex strings, split where it kerns.
  const textOf = (pdf: Buffer) =>
    [...pdf.toString('latin1').matchAll(/\[(.*?)\] TJ/g)]
      .map(([, run]) => [...run.matchAll(/<([0-9a-f]+)>/g)].map(([, hex]) => Buffer.from(hex, 'hex').toString('latin1')).join(''))
      .join('\n');

  it('prints the stored details on one page', async () => {
    const pdf = await renderCertificate({
      certificateNumber: 'OGE-0123456789ABCDEF0123456789ABCDEF',
      recipientName: 'Zoë Fernández',
      courseTitle: 'Algebra Foundations',
      issuerName: 'Online Global Education',
      completedAt: day(5),
      issuedAt: day(6),
      verificationUrl: 'https://example.test/verify-certificate/OGE-0123456789ABCDEF0123456789ABCDEF',
    });
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.toString('latin1').match(/\/Type \/Page\b/g)).toHaveLength(1);
    const text = textOf(pdf);
    for (const expected of [
      'Online Global Education',
      'Certificate of Completion',
      'Zoë Fernández',
      'Algebra Foundations',
      'Completed on 5 January 2026',
      'Issued on 6 January 2026',
      'Certificate number: OGE-0123456789ABCDEF0123456789ABCDEF',
    ]) {
      expect(text).toContain(expected);
    }
  });
});
