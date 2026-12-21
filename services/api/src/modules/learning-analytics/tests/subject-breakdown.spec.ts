/**
 * EDU-TUTOR-E2E-004: the subject rows of a report card come from the subject of each course. Before this, every
 * student's subject breakdown was an empty list, so the report card's subject table was always empty.
 */
import { subjectBreakdownOf, SubjectLookup } from '../learning-analytics.repository';

const lookup = (): SubjectLookup => ({
  courseSubject: new Map([['c-alg', 'math'], ['c-geo', 'math'], ['c-mech', 'phys']]),
  lessonCourse: new Map([['l-alg', 'c-alg'], ['l-geo', 'c-geo'], ['l-mech', 'c-mech'], ['l-free', 'c-free']]),
  subjectName: new Map([['math', 'Mathematics'], ['phys', 'Physics'], ['chem', 'Chemistry']]),
});

describe('subjectBreakdownOf', () => {
  it('adds the courses of one subject together, lessons and minutes alike', () => {
    const r = subjectBreakdownOf(
      {
        courseProgress: [
          { courseId: 'c-alg', totalRequiredLessons: 4, completedLessons: 3 },
          { courseId: 'c-geo', totalRequiredLessons: 6, completedLessons: 1 },
          { courseId: 'c-mech', totalRequiredLessons: 5, completedLessons: 5 },
        ],
        lessonProgress: [
          { lessonId: 'l-alg', watchedSeconds: 600 },
          { lessonId: 'l-geo', watchedSeconds: 330 },
          { lessonId: 'l-mech', watchedSeconds: 1200 },
        ],
      },
      { subjectIds: [] },
      lookup(),
    );
    expect(r).toEqual({
      subjectBreakdown: [
        { subjectId: 'math', subjectName: 'Mathematics', completedLessons: 4, totalRequiredLessons: 10, learningMinutes: 16 },
        { subjectId: 'phys', subjectName: 'Physics', completedLessons: 5, totalRequiredLessons: 5, learningMinutes: 20 },
      ],
      coursesWithoutSubject: 0,
    });
  });

  it('does not spread a course with no subject over the others: it is counted apart', () => {
    const r = subjectBreakdownOf(
      {
        courseProgress: [
          { courseId: 'c-alg', totalRequiredLessons: 4, completedLessons: 2 },
          { courseId: 'c-free', totalRequiredLessons: 9, completedLessons: 9 },
        ],
        lessonProgress: [{ lessonId: 'l-free', watchedSeconds: 6000 }],
      },
      { subjectIds: [null] },
      lookup(),
    );
    expect(r.subjectBreakdown).toEqual([
      { subjectId: 'math', subjectName: 'Mathematics', completedLessons: 2, totalRequiredLessons: 4, learningMinutes: 0 },
    ]);
    expect(r.coursesWithoutSubject).toBe(1);
  });

  it('lists a subject the student has only results in, with no lessons counted', () => {
    const r = subjectBreakdownOf({ courseProgress: [], lessonProgress: [] }, { subjectIds: ['chem', 'chem'] }, lookup());
    expect(r.subjectBreakdown).toEqual([
      { subjectId: 'chem', subjectName: 'Chemistry', completedLessons: 0, totalRequiredLessons: 0, learningMinutes: 0 },
    ]);
  });

  it('lists nothing for a student with nothing, rather than inventing rows', () => {
    expect(subjectBreakdownOf({ courseProgress: [], lessonProgress: [] }, { subjectIds: [] }, lookup()))
      .toEqual({ subjectBreakdown: [], coursesWithoutSubject: 0 });
  });

  it('leaves out a subject whose name could not be read rather than showing a blank row', () => {
    const r = subjectBreakdownOf({ courseProgress: [], lessonProgress: [] }, { subjectIds: ['gone'] }, lookup());
    expect(r.subjectBreakdown).toEqual([]);
  });
});
