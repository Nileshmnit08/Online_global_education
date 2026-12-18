import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { canAccess } from '@/lib/access';
import { NAV } from '@/lib/nav';

describe('Tutor Learn Mode Navigation & Dual-Role Access (EDU-TUTOR-LEARN-MODE-001)', () => {
  it('separates TEACH and LEARN entries in NAV.tutor without duplicates', () => {
    const learnEntries = NAV.tutor.filter((e) => e.group === 'learn');
    expect(learnEntries.map((e) => e.slug)).toEqual([
      'learn/explore',
      'learn/courses',
      'learn/classes',
      'learn/assignments',
      'learn/exams',
      'learn/progress',
    ]);
    const teachSlugs = NAV.tutor.filter((e) => e.group !== 'learn').map((e) => e.slug);
    expect(teachSlugs).toContain('dashboard');
    expect(teachSlugs).toContain('courses');
    expect(teachSlugs).toContain('students');
  });

  it('allows an authenticated TUTOR to access /tutor/learn without switching accounts', () => {
    expect(canAccess('tutor', ['TUTOR'])).toBe(true);
    const shell = readFileSync(resolve(__dirname, '../src/components/portal-shell.tsx'), 'utf8');
    expect(shell).toContain('TEACH');
    expect(shell).toContain('LEARN');
  });

  it('enables dual-role learner access on backend enrolment and student classes controllers', () => {
    const enrolmentCtrl = readFileSync(
      resolve(__dirname, '../../../services/api/src/modules/enrolments/enrolment.controller.ts'),
      'utf8',
    );
    const classesCtrl = readFileSync(
      resolve(__dirname, '../../../services/api/src/modules/classes/classes.controller.ts'),
      'utf8',
    );
    expect(enrolmentCtrl).toContain("'TUTOR'");
    expect(classesCtrl).toContain("@Roles('STUDENT', 'TUTOR', 'TEACHER')");
  });

  it('mounts AnalyticsProvider in /tutor/learn/progress and isolates /tutor/learn/certificates', () => {
    const progressPage = readFileSync(
      resolve(__dirname, '../src/app/tutor/learn/progress/page.tsx'),
      'utf8',
    );
    const certPage = readFileSync(
      resolve(__dirname, '../src/app/tutor/learn/certificates/page.tsx'),
      'utf8',
    );
    expect(progressPage).toContain('AnalyticsProvider');
    expect(progressPage).toContain('<AnalyticsProvider>');
    expect(progressPage).toContain('CertificatesPage');
    expect(certPage).toContain('CertificatesPage');
    expect(certPage).not.toContain('useAnalytics');
  });
});
