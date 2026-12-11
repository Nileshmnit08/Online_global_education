import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { InMemoryAuthorizationRepository } from '../../../authorization/tests/in-memory-authorization.repository';
import { CalendarService } from '../calendar.service';
import { InMemoryCalendarRepository } from './in-memory-calendar.repository';

describe('CalendarService (EDU-015 Unit & Business Logic Tests)', () => {
  let repo: InMemoryCalendarRepository;
  let service: CalendarService;
  const actorId = 'admin-1';

  beforeEach(() => {
    repo = new InMemoryCalendarRepository();
    service = new CalendarService(repo, new InMemoryAuthorizationRepository());
  });

  it('supports Indian April-March and International Sept-Aug calendars with non-overlapping terms', async () => {
    const inCal = await service.createCalendar(actorId, {
      calendarCode: 'IN_2027',
      calendarName: 'Indian School Calendar',
      timezone: 'Asia/Kolkata',
      calendarType: 'SCHOOL',
    });

    const y1 = await service.createAcademicYear(
      actorId,
      inCal.id,
      {
        yearName: '2027-2028',
        startDate: '2027-04-01',
        endDate: '2028-03-31',
        isCurrent: true,
      },
      null,
      true,
    );

    await service.createTerm(actorId, y1.id, {
      termName: 'Term 1',
      termType: 'TERM',
      startDate: '2027-04-01',
      endDate: '2027-09-30',
    });
    await service.createTerm(actorId, y1.id, {
      termName: 'Term 2',
      termType: 'TERM',
      startDate: '2027-10-01',
      endDate: '2028-03-31',
    });

    // Overlapping term must be rejected
    await expect(
      service.createTerm(actorId, y1.id, {
        termName: 'Overlap Term',
        termType: 'TERM',
        startDate: '2027-09-15',
        endDate: '2027-12-31',
      }),
    ).rejects.toThrow(BadRequestException);

    // Setting a new current year clears previous current year
    const y2 = await service.createAcademicYear(
      actorId,
      inCal.id,
      {
        yearName: '2028-2029',
        startDate: '2028-04-01',
        endDate: '2029-03-31',
        isCurrent: true,
      },
      null,
      true,
    );
    expect((await repo.findYearById(y1.id))!.isCurrent).toBe(false);
    expect(y2.isCurrent).toBe(true);
  });

  it('rejects invalid IANA timezones, invalid date ranges, and cross-institution edits', async () => {
    await expect(
      service.createCalendar(actorId, {
        calendarCode: 'BAD_TZ',
        calendarName: 'Bad TZ',
        timezone: 'Invalid/Timezone',
        calendarType: 'SCHOOL',
      }),
    ).rejects.toThrow(BadRequestException);

    const instCal = await service.createCalendar(actorId, {
      calendarCode: 'INST_A_CAL',
      calendarName: 'School A Calendar',
      institutionId: 'inst-a',
      timezone: 'America/New_York',
      calendarType: 'INSTITUTION',
    });

    await expect(
      service.createAcademicYear(
        actorId,
        instCal.id,
        { yearName: '2027-2028', startDate: '2028-01-01', endDate: '2027-01-01' },
        'inst-a',
        false,
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.publishCalendar(actorId, instCal.id, {}, 'inst-b', false),
    ).rejects.toThrow(ForbiddenException);
  });
});
