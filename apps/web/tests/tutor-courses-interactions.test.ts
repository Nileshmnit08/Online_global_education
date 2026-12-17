import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

describe('Tutor My Courses Interactions Audit (EDU-TUTOR-COURSES-INTERACTIONS-001)', () => {
  it('wires all My Courses links to existing App Router pages', () => {
    const routes = [
      'src/app/tutor/courses/new/page.tsx',
      'src/app/tutor/availability/page.tsx',
      'src/app/tutor/classes/page.tsx',
      'src/app/tutor/students/page.tsx',
      'src/app/tutor/performance/page.tsx',
      'src/app/tutor/profile/page.tsx',
      'src/app/tutor/courses/[courseId]/page.tsx',
      'src/app/tutor/courses/[courseId]/curriculum/page.tsx',
      'src/app/tutor/courses/[courseId]/materials/page.tsx',
      'src/app/tutor/courses/[courseId]/students/page.tsx',
      'src/app/tutor/courses/[courseId]/preview/page.tsx',
    ];
    for (const rel of routes) {
      expect(existsSync(resolve(process.cwd(), rel))).toBe(true);
    }
  });

  it('contains no hardcoded /api/v1/ prefixes and includes disabled/duplicate guards in TeachingServices', () => {
    for (const rel of [
      'src/app/tutor/courses/page.tsx',
      'src/components/tutor/courses-overview.tsx',
      'src/components/tutor/services.tsx',
      'src/components/tutor/lists.tsx',
    ]) {
      const src = readFileSync(resolve(process.cwd(), rel), 'utf8');
      expect(src).not.toContain('/api/v1/');
    }

    const servicesSrc = readFileSync(resolve(process.cwd(), 'src/components/tutor/services.tsx'), 'utf8');
    expect(servicesSrc).toContain('Complete Profile &amp; Verification');
    expect(servicesSrc).toContain('This subject and pathway is already in your list.');
    expect(servicesSrc).toContain('Cancel');

    const listsSrc = readFileSync(resolve(process.cwd(), 'src/components/tutor/lists.tsx'), 'utf8');
    expect(listsSrc).toContain('Clear Filters');
    expect(listsSrc).toContain('/materials');
    expect(listsSrc).toContain('/students');
  });
});
