import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { canAccess } from '@/lib/access';
import { classBasePath } from '@/lib/classes';
import { learningPaths } from '@/lib/course';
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

  it('routes Student and Tutor Learn Mode through shared LessonPlayer without stats redirects', () => {
    const studentPaths = learningPaths('/student/courses/c1');
    const tutorPaths = learningPaths('/tutor/learn/courses/c1');
    expect(studentPaths.lessonHref('c1', 'l1')).toBe('/student/learning/l1');
    expect(tutorPaths.lessonHref('c1', 'l1')).toBe('/tutor/learn/courses/c1/lessons/l1');
    expect(tutorPaths.coursesBase).toBe('/tutor/learn/courses');
    expect(tutorPaths.progressHref).toBe('/tutor/learn/progress');

    const playerSrc = readFileSync(
      resolve(__dirname, '../src/components/course/LessonPlayer.tsx'),
      'utf8',
    );
    const continueSrc = readFileSync(
      resolve(__dirname, '../src/components/course/ContinueButton.tsx'),
      'utf8',
    );
    expect(playerSrc).toContain('Mark as Complete');
    expect(continueSrc).toContain('You have completed all available lessons in this course.');
    expect(continueSrc).toContain('This course does not have any published lessons available yet. Please check back later.');
  });

  it('routes Tutor Learn Book My Class and class details within /tutor/learn/classes', () => {
    expect(classBasePath('student', '/tutor/learn/classes')).toBe('/tutor/learn/classes');
    expect(classBasePath('student', '/student/classes')).toBe('/student/classes');
    expect(classBasePath('tutor', '/tutor/classes')).toBe('/tutor/classes');

    const bookSrc = readFileSync(
      resolve(__dirname, '../src/components/classes/book.tsx'),
      'utf8',
    );
    const listSrc = readFileSync(
      resolve(__dirname, '../src/components/classes/list.tsx'),
      'utf8',
    );
    expect(bookSrc).toContain('Private One-to-One');
    expect(bookSrc).toContain('Scheduled Group Class');
    expect(bookSrc).toContain('Online');
    expect(bookSrc).toContain('Offline');
    expect(listSrc).toContain('Book My Class');
    expect(listSrc).toContain('classBasePath');
  });
});
