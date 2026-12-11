import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  AUTHORIZATION_REPOSITORY,
  IAuthorizationRepository,
} from '../../authorization/interfaces/authorization.interfaces';
import {
  CALENDAR_REPOSITORY,
  ICalendarRepository,
} from './calendar.interfaces';
import {
  CalendarQueryDto,
  CreateAcademicYearDto,
  CreateCalendarDto,
  CreateEventDto,
  CreateHolidayDto,
  CreateTermDto,
  PublishCalendarDto,
  UpdateAcademicYearDto,
  UpdateEventDto,
} from './dto/calendar.dto';

@Injectable()
export class CalendarService {
  constructor(
    @Inject(CALENDAR_REPOSITORY) private readonly repo: ICalendarRepository,
    @Inject(AUTHORIZATION_REPOSITORY)
    private readonly authzRepo: IAuthorizationRepository,
  ) {}

  private validateTimezone(tz: string): void {
    try {
      Intl.DateTimeFormat(undefined, { timeZone: tz });
    } catch {
      throw new BadRequestException(`Invalid IANA timezone: ${tz}`);
    }
  }

  private assertInstitutionAccess(
    calendarInstitutionId: string | null,
    actorInstitutionId?: string | null,
    isPlatformAdmin = false,
  ) {
    if (isPlatformAdmin) return;
    if (calendarInstitutionId && calendarInstitutionId !== actorInstitutionId) {
      throw new ForbiddenException('Cross-institution calendar modification is prohibited');
    }
  }

  private async audit(
    actorUserId: string,
    action: string,
    resourceType: string,
    resourceId: string,
    newValue: unknown,
  ) {
    await this.authzRepo.recordAuditLog({
      actorUserId,
      targetUserId: null,
      action,
      resourceType,
      resourceId,
      oldValue: null,
      newValue,
    });
  }

  private toFilter(query: CalendarQueryDto, includePrivate = false) {
    return {
      page: query.page,
      limit: query.limit,
      countryId: query.countryId,
      institutionId: query.institutionId,
      calendarId: query.calendarId,
      eventType: query.eventType,
      from: query.from ? new Date(query.from) : undefined,
      to: query.to ? new Date(query.to) : undefined,
      includePrivate,
    };
  }

  listCalendars(query: CalendarQueryDto) {
    return this.repo.listCalendars(this.toFilter(query));
  }

  async getCalendarDetails(id: string) {
    const calendar = await this.repo.findCalendarById(id);
    if (!calendar) throw new NotFoundException('Academic calendar not found');
    const years = await this.repo.listYearsByCalendar(id);
    const versions = await this.repo.listVersions(id);
    return { ...calendar, years, versions };
  }

  async createCalendar(actorId: string, dto: CreateCalendarDto) {
    this.validateTimezone(dto.timezone);
    const created = await this.repo.createCalendar({
      calendarCode: dto.calendarCode.toUpperCase(),
      calendarName: dto.calendarName,
      countryId: dto.countryId ?? null,
      institutionId: dto.institutionId ?? null,
      educationSystemId: dto.educationSystemId ?? null,
      timezone: dto.timezone,
      calendarType: dto.calendarType,
      allowOverlappingCohorts: dto.allowOverlappingCohorts ?? false,
      status: 'DRAFT',
    });
    await this.audit(actorId, 'CALENDAR_CREATED', 'ACADEMIC_CALENDAR', created.id, created);
    return created;
  }

  async createAcademicYear(
    actorId: string,
    calendarId: string,
    dto: CreateAcademicYearDto,
    actorInstitutionId?: string | null,
    isPlatformAdmin = false,
  ) {
    const cal = await this.repo.findCalendarById(calendarId);
    if (!cal) throw new NotFoundException('Academic calendar not found');
    this.assertInstitutionAccess(cal.institutionId, actorInstitutionId, isPlatformAdmin);

    const startDate = new Date(dto.startDate);
    const endDate = new Date(dto.endDate);
    if (startDate >= endDate) {
      throw new BadRequestException('Academic year startDate must be before endDate');
    }

    if (dto.isCurrent && !cal.allowOverlappingCohorts) {
      await this.repo.clearCurrentYear(calendarId);
    }

    const created = await this.repo.createYear({
      calendarId,
      yearName: dto.yearName,
      startDate,
      endDate,
      status: dto.isCurrent ? 'ACTIVE' : 'UPCOMING',
      isCurrent: dto.isCurrent ?? false,
    });
    await this.audit(actorId, 'ACADEMIC_YEAR_CREATED', 'ACADEMIC_YEAR', created.id, created);
    return created;
  }

  async updateAcademicYear(
    actorId: string,
    yearId: string,
    dto: UpdateAcademicYearDto,
  ) {
    const existing = await this.repo.findYearById(yearId);
    if (!existing) throw new NotFoundException('Academic year not found');

    if (dto.isCurrent) {
      const cal = await this.repo.findCalendarById(existing.calendarId);
      if (cal && !cal.allowOverlappingCohorts) {
        await this.repo.clearCurrentYear(existing.calendarId);
      }
    }

    const updated = await this.repo.updateYear(yearId, dto);
    await this.audit(actorId, 'ACADEMIC_YEAR_UPDATED', 'ACADEMIC_YEAR', yearId, dto);
    return updated;
  }

  async createTerm(actorId: string, yearId: string, dto: CreateTermDto) {
    const year = await this.repo.findYearById(yearId);
    if (!year) throw new NotFoundException('Academic year not found');

    const startDate = new Date(dto.startDate);
    const endDate = new Date(dto.endDate);
    if (startDate >= endDate) {
      throw new BadRequestException('Term startDate must be before endDate');
    }

    if (startDate < year.startDate || endDate > year.endDate) {
      throw new BadRequestException('Term dates must fall within the academic year boundaries');
    }

    const existingTerms = await this.repo.listTermsByYear(yearId);
    const overlaps = existingTerms.some(
      (t) => startDate <= t.endDate && endDate >= t.startDate,
    );
    if (overlaps) {
      throw new BadRequestException('Term dates overlap with an existing term in this academic year');
    }

    const created = await this.repo.createTerm({
      academicYearId: yearId,
      termName: dto.termName,
      termType: dto.termType,
      sequenceOrder: dto.sequenceOrder ?? existingTerms.length + 1,
      startDate,
      endDate,
      status: 'DRAFT',
    });
    await this.audit(actorId, 'ACADEMIC_TERM_CREATED', 'ACADEMIC_TERM', created.id, created);
    return created;
  }

  listTerms(yearId: string) {
    return this.repo.listTermsByYear(yearId);
  }

  async createEvent(
    actorId: string,
    dto: CreateEventDto,
    actorInstitutionId?: string | null,
    isPlatformAdmin = false,
  ) {
    const cal = await this.repo.findCalendarById(dto.calendarId);
    if (!cal) throw new NotFoundException('Academic calendar not found');
    this.assertInstitutionAccess(cal.institutionId, actorInstitutionId, isPlatformAdmin);

    const start = new Date(dto.startDatetime);
    const end = new Date(dto.endDatetime);
    if (start > end) {
      throw new BadRequestException('Event startDatetime must be before or equal to endDatetime');
    }

    const created = await this.repo.createEvent({
      calendarId: dto.calendarId,
      academicYearId: dto.academicYearId ?? null,
      termId: dto.termId ?? null,
      eventName: dto.eventName,
      eventType: dto.eventType,
      startDatetime: start,
      endDatetime: end,
      isAllDay: dto.isAllDay ?? false,
      description: dto.description ?? null,
      visibility: dto.visibility ?? 'PUBLIC',
      status: 'PUBLISHED',
    });
    await this.audit(actorId, 'CALENDAR_EVENT_CREATED', 'CALENDAR_EVENT', created.id, created);
    return created;
  }

  async updateEvent(actorId: string, eventId: string, dto: UpdateEventDto) {
    const existing = await this.repo.findEventById(eventId);
    if (!existing) throw new NotFoundException('Calendar event not found');

    const start = dto.startDatetime ? new Date(dto.startDatetime) : existing.startDatetime;
    const end = dto.endDatetime ? new Date(dto.endDatetime) : existing.endDatetime;
    if (start > end) {
      throw new BadRequestException('Event startDatetime must be before or equal to endDatetime');
    }

    const updated = await this.repo.updateEvent(eventId, {
      ...(dto.eventName !== undefined ? { eventName: dto.eventName } : {}),
      ...(dto.status !== undefined ? { status: dto.status } : {}),
      startDatetime: start,
      endDatetime: end,
    });
    await this.audit(actorId, 'CALENDAR_EVENT_UPDATED', 'CALENDAR_EVENT', eventId, dto);
    return updated;
  }

  listEvents(query: CalendarQueryDto, includePrivate = false) {
    return this.repo.listEvents(this.toFilter(query, includePrivate));
  }

  listHolidays(query: CalendarQueryDto) {
    return this.repo.listHolidays(this.toFilter(query));
  }

  async createHoliday(actorId: string, dto: CreateHolidayDto) {
    const created = await this.repo.createHoliday({
      countryId: dto.countryId,
      regionCode: dto.regionCode ?? null,
      holidayName: dto.holidayName,
      holidayDate: new Date(dto.holidayDate),
      holidayType: dto.holidayType,
      source: dto.source ?? 'MANUAL',
      isActive: true,
    });
    await this.audit(actorId, 'HOLIDAY_CREATED', 'HOLIDAY', created.id, created);
    return created;
  }

  async publishCalendar(
    actorId: string,
    calendarId: string,
    dto: PublishCalendarDto,
    actorInstitutionId?: string | null,
    isPlatformAdmin = false,
  ) {
    const cal = await this.repo.findCalendarById(calendarId);
    if (!cal) throw new NotFoundException('Academic calendar not found');
    this.assertInstitutionAccess(cal.institutionId, actorInstitutionId, isPlatformAdmin);

    const versions = await this.repo.listVersions(calendarId);
    const nextVersion = (versions[0]?.versionNumber ?? 0) + 1;

    await this.repo.updateCalendarStatus(calendarId, 'PUBLISHED');
    const ver = await this.repo.createVersion({
      calendarId,
      versionNumber: nextVersion,
      changeSummary: dto.changeSummary ?? `Published version ${nextVersion}`,
      status: 'PUBLISHED',
      publishedAt: new Date(),
      publishedBy: actorId,
    });
    await this.audit(actorId, 'CALENDAR_PUBLISHED', 'ACADEMIC_CALENDAR', calendarId, ver);
    return ver;
  }

  async getOverview(query: CalendarQueryDto) {
    const filter = this.toFilter(query, false);
    const calendars = await this.repo.listCalendars({ ...filter, page: 1, limit: 10 });
    const events = await this.repo.listEvents({ ...filter, page: 1, limit: 10 });
    const holidays = await this.repo.listHolidays({ ...filter, page: 1, limit: 10 });
    return {
      calendars: calendars.items,
      upcomingEvents: events.items,
      upcomingHolidays: holidays.items,
    };
  }
}
