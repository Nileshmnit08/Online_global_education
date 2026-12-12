import { describe, expect, it } from 'vitest';
import {
  courseState, fileKind, formatBytes, isPlayableVideo, lessonPosition, lessonStatus, safeUrl, selectCourses, studentResources, watchedDelta,
  type OutlineModule, type Resource, type ResourceLink,
} from '../src/lib/course';
import type { LearningCourse } from '../src/lib/student';

const course = (courseName: string, over: Partial<LearningCourse> = {}): LearningCourse => ({
  courseId: courseName, courseName, shortDescription: null, totalRequiredLessons: 10, completedLessons: 0, progressPercentage: 0, courseStatus: 'NOT_STARTED', lastAccessedAt: null, ...over,
});
const courses = [
  course('Biology', { completedLessons: 2, progressPercentage: 20, courseStatus: 'IN_PROGRESS', lastAccessedAt: '2026-12-01T10:00:00Z' }),
  course('Algebra', { completedLessons: 10, progressPercentage: 100, courseStatus: 'COMPLETED', lastAccessedAt: '2026-12-05T10:00:00Z' }),
  course('Chemistry'),
];
const subjects: Record<string, string> = { Biology: 'Life science', Algebra: 'Mathematics', Chemistry: 'Science' };
const select = (over: Partial<Parameters<typeof selectCourses>[1]> = {}) =>
  selectCourses(courses, { search: '', filter: 'ALL', sort: 'name', subjectOf: (id) => subjects[id], ...over }).map((c) => c.courseName);

describe('course list', () => {
  it('classifies courses, never showing a finished one as in progress', () => {
    expect(courses.map(courseState)).toEqual(['IN_PROGRESS', 'COMPLETED', 'NOT_STARTED']);
    expect(courseState(course('Done', { completedLessons: 10, courseStatus: 'IN_PROGRESS' }))).toBe('COMPLETED');
    // Opened but nothing finished yet.
    expect(courseState(course('Opened', { courseStatus: 'IN_PROGRESS' }))).toBe('IN_PROGRESS');
    // No required lessons: nothing to count as finished.
    expect(courseState(course('Empty', { totalRequiredLessons: 0 }))).toBe('NOT_STARTED');
  });

  it('searches by course name and subject', () => {
    expect(select({ search: ' alg ' })).toEqual(['Algebra']);
    expect(select({ search: 'science' })).toEqual(['Biology', 'Chemistry']);
    expect(select({ search: 'physics' })).toEqual([]);
  });

  it('filters by state', () => {
    expect(select({ filter: 'IN_PROGRESS' })).toEqual(['Biology']);
    expect(select({ filter: 'COMPLETED' })).toEqual(['Algebra']);
    expect(select({ filter: 'NOT_STARTED' })).toEqual(['Chemistry']);
  });

  it('sorts by name, progress and last access, with unopened courses last', () => {
    expect(select()).toEqual(['Algebra', 'Biology', 'Chemistry']);
    expect(select({ sort: 'progress' })).toEqual(['Algebra', 'Biology', 'Chemistry']);
    expect(select({ sort: 'recent' })).toEqual(['Algebra', 'Biology', 'Chemistry']);
  });
});

describe('curriculum navigation', () => {
  const lesson = (id: string, status?: string) => ({ id, title: id, lessonType: 'TEXT', durationMinutes: 5, isMandatory: true, progress: status ? { lessonStatus: status } : null });
  const modules: OutlineModule[] = [
    { id: 'm1', title: 'One', lessons: [lesson('a'), lesson('b')] },
    { id: 'm2', title: 'Two', lessons: [lesson('c')] },
  ];

  it('steps through lessons across modules in the order the API gives', () => {
    expect(lessonPosition(modules, 'a')).toMatchObject({ previous: null, next: { id: 'b' }, module: { id: 'm1' } });
    expect(lessonPosition(modules, 'b').next?.id).toBe('c');
    expect(lessonPosition(modules, 'c')).toMatchObject({ previous: { id: 'b' }, next: null, module: { id: 'm2' } });
    expect(lessonPosition(modules, 'zzz')).toEqual({ module: null, previous: null, next: null });
  });

  it('labels lesson completion from the progress record', () => {
    expect(lessonStatus(lesson('a', 'COMPLETED')).label).toBe('Completed');
    expect(lessonStatus(lesson('a', 'IN_PROGRESS')).label).toBe('In Progress');
    expect(lessonStatus(lesson('a')).label).toBe('Not Started');
  });
});

describe('materials', () => {
  const resource = (over: Partial<Resource>): Resource => ({ resourceType: 'WORKSHEET', title: 't', mimeType: null, fileSizeBytes: null, externalUrl: null, accessLevel: 'ENROLLED', status: 'ACTIVE', ...over });
  const link = (id: string, over: Partial<Resource>): ResourceLink => ({ id, resourceId: id, isDownloadable: false, resource: resource(over) });

  it('keeps staff-only and removed material off the screen', () => {
    const links = [link('ok', {}), link('tutor', { accessLevel: 'TUTOR_ONLY' }), link('admin', { accessLevel: 'ADMIN_ONLY' }), link('gone', { status: 'DELETED' }), { id: 'empty', resourceId: 'x', isDownloadable: false }];
    expect(studentResources(links).map((l) => l.id)).toEqual(['ok']);
    expect(studentResources(undefined)).toEqual([]);
  });

  it('names file types and sizes', () => {
    expect(fileKind(resource({ mimeType: 'application/pdf' }))).toBe('PDF');
    expect(fileKind(resource({ mimeType: 'application/msword' }))).toBe('Word document');
    expect(fileKind(resource({ mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' }))).toBe('Presentation');
    expect(fileKind(resource({ mimeType: 'image/png' }))).toBe('Image');
    expect(fileKind(resource({ resourceType: 'VIDEO', externalUrl: 'https://x/y' }))).toBe('Video');
    expect(fileKind(resource({ resourceType: 'REFERENCE_LINK', externalUrl: 'https://x/y' }))).toBe('Link');
    expect(formatBytes(null)).toBeNull();
    expect(formatBytes(900)).toBe('900 B');
    expect(formatBytes(245760)).toBe('240 KB');
    expect(formatBytes(5 * 1024 * 1024)).toBe('5.0 MB');
  });

  it('opens only web addresses', () => {
    expect(safeUrl('https://example.com/a')).toBe('https://example.com/a');
    for (const bad of ['javascript:alert(1)', 'data:text/html,x', '/relative', null, 5]) expect(safeUrl(bad)).toBeNull();
  });

  it('counts only real playback towards a video lesson', () => {
    expect(watchedDelta(null, 10)).toBe(0);
    expect(watchedDelta(10, 10.25)).toBeCloseTo(0.25);
    expect(watchedDelta(10, 55)).toBe(0); // skipped ahead
    expect(watchedDelta(55, 10)).toBe(0); // rewound
    expect(isPlayableVideo('https://example.com/a.mp4', false)).toBe(true);
    expect(isPlayableVideo('https://video.example.com/watch?v=1', false)).toBe(false);
    expect(isPlayableVideo('https://storage.example.com/signed', true)).toBe(true);
  });
});
