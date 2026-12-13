import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ROLES_KEY } from '../../../common/decorators/auth.decorators';
import { CourseAdminController } from '../course-admin.controller';
import { ReadinessInput, readinessIssues } from '../course-readiness';
import { CreateAdminCourseDto, UpdateAdminCourseDto } from '../dto/course-admin.dto';

const ready: ReadinessInput = {
  title: 'Algebra foundations',
  description: 'Linear equations from first principles.',
  subjectId: 's',
  educationLevelId: 'l',
  modules: [{ title: 'Start', lessons: [{ title: 'Intro', contentBlocks: [{}], resourceLinks: [] }] }],
};

describe('publish readiness', () => {
  it('accepts a complete course', () => expect(readinessIssues(ready)).toEqual([]));

  it.each<[string, Partial<ReadinessInput>, RegExp]>([
    ['no modules', { modules: [] }, /at least one module/],
    ['an empty module', { modules: [{ title: 'Empty', lessons: [] }] }, /no lessons/],
    [
      'a lesson without content',
      { modules: [{ title: 'M', lessons: [{ title: 'Blank', contentBlocks: [], resourceLinks: [] }] }] },
      /no content/,
    ],
    [
      'an unscanned resource',
      {
        modules: [
          {
            title: 'M',
            lessons: [
              {
                title: 'L',
                contentBlocks: [],
                resourceLinks: [{ resource: { title: 'Notes', scanStatus: 'PENDING' } }],
              },
            ],
          },
        ],
      },
      /security scan/,
    ],
    ['a thin description', { description: 'Too short' }, /description/],
    ['no subject', { subjectId: null }, /subject/],
    ['no level', { educationLevelId: null }, /level/],
  ])('blocks a course with %s', (_name, change, message) => {
    expect(readinessIssues({ ...ready, ...change }).join(' ')).toMatch(message);
  });
});

describe('admin course API contract', () => {
  it('is limited to platform administrators', () => {
    expect(Reflect.getMetadata(ROLES_KEY, CourseAdminController)).toEqual(['SUPER_ADMIN', 'PLATFORM_ADMIN']);
  });

  const errors = async (cls: new () => object, value: object) =>
    (await validate(plainToInstance(cls, value) as object, { whitelist: true, forbidNonWhitelisted: true })).map(
      (e) => e.property,
    );

  const ids = {
    subjectId: '8f0f1f8e-2c56-4d55-9a34-3b7c2c0f2a11',
    educationLevelId: '8f0f1f8e-2c56-4d55-9a34-3b7c2c0f2a12',
  };

  it('requires a title, subject and level to create a course', async () => {
    expect(await errors(CreateAdminCourseDto, {})).toEqual(
      expect.arrayContaining(['title', 'subjectId', 'educationLevelId']),
    );
    expect(await errors(CreateAdminCourseDto, { title: '   ', ...ids })).toEqual(['title']);
    expect(await errors(CreateAdminCourseDto, { title: 'Algebra', ...ids })).toEqual([]);
  });

  it('does not let a client set the publication status or null a required field', async () => {
    expect(await errors(UpdateAdminCourseDto, { status: 'PUBLISHED' })).toEqual(['status']);
    expect(await errors(UpdateAdminCourseDto, { title: null })).toEqual(['title']);
    expect(await errors(UpdateAdminCourseDto, { tutorId: null })).toEqual([]);
  });
});
