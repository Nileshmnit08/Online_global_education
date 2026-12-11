import { randomUUID } from 'crypto';
import {
  AcademicCalendarRecord,
  AcademicTermRecord,
  AcademicYearRecord,
  CalendarEventRecord,
  CalendarQueryFilter,
  CalendarVersionRecord,
  HolidayRecord,
  ICalendarRepository,
} from '../calendar.interfaces';

export class InMemoryCalendarRepository implements ICalendarRepository {
  public calendars: AcademicCalendarRecord[] = [];
  public years: AcademicYearRecord[] = [];
  public terms: AcademicTermRecord[] = [];
  public events: CalendarEventRecord[] = [];
  public holidays: HolidayRecord[] = [];
  public versions: CalendarVersionRecord[] = [];

  async listCalendars(filter: CalendarQueryFilter) {
    const items = this.calendars.filter(
      (c) =>
        (!filter.countryId || c.countryId === filter.countryId) &&
        (!filter.institutionId || c.institutionId === filter.institutionId),
    );
    return { items, total: items.length };
  }
  async findCalendarById(id: string) {
    return this.calendars.find((c) => c.id === id) ?? null;
  }
  async createCalendar(input: Omit<AcademicCalendarRecord, 'id'>) {
    const rec = { id: randomUUID(), ...input };
    this.calendars.push(rec);
    return rec;
  }
  async updateCalendarStatus(id: string, status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED') {
    const c = this.calendars.find((x) => x.id === id)!;
    c.status = status;
    return c;
  }

  async listYearsByCalendar(calendarId: string) {
    return this.years.filter((y) => y.calendarId === calendarId);
  }
  async findYearById(id: string) {
    return this.years.find((y) => y.id === id) ?? null;
  }
  async clearCurrentYear(calendarId: string) {
    for (const y of this.years) {
      if (y.calendarId === calendarId) y.isCurrent = false;
    }
  }
  async createYear(input: Omit<AcademicYearRecord, 'id'>) {
    const rec = { id: randomUUID(), ...input };
    this.years.push(rec);
    return rec;
  }
  async updateYear(id: string, input: Partial<Omit<AcademicYearRecord, 'id' | 'calendarId'>>) {
    const y = this.years.find((x) => x.id === id)!;
    Object.assign(y, input);
    return y;
  }

  async listTermsByYear(academicYearId: string) {
    return this.terms
      .filter((t) => t.academicYearId === academicYearId)
      .sort((a, b) => a.sequenceOrder - b.sequenceOrder);
  }
  async createTerm(input: Omit<AcademicTermRecord, 'id'>) {
    const rec = { id: randomUUID(), ...input };
    this.terms.push(rec);
    return rec;
  }

  async listEvents(filter: CalendarQueryFilter) {
    const items = this.events.filter((e) => {
      if (filter.calendarId && e.calendarId !== filter.calendarId) return false;
      if (filter.eventType && e.eventType !== filter.eventType) return false;
      if (!filter.includePrivate && (e.visibility !== 'PUBLIC' || e.status !== 'PUBLISHED')) {
        return false;
      }
      if (filter.from && e.endDatetime < filter.from) return false;
      if (filter.to && e.startDatetime > filter.to) return false;
      return true;
    });
    return { items, total: items.length };
  }
  async findEventById(id: string) {
    return this.events.find((e) => e.id === id) ?? null;
  }
  async createEvent(input: Omit<CalendarEventRecord, 'id'>) {
    const rec = { id: randomUUID(), ...input };
    this.events.push(rec);
    return rec;
  }
  async updateEvent(id: string, input: Partial<Omit<CalendarEventRecord, 'id' | 'calendarId'>>) {
    const e = this.events.find((x) => x.id === id)!;
    Object.assign(e, input);
    return e;
  }

  async listHolidays(filter: CalendarQueryFilter) {
    const items = this.holidays.filter(
      (h) => h.isActive && (!filter.countryId || h.countryId === filter.countryId),
    );
    return { items, total: items.length };
  }
  async createHoliday(input: Omit<HolidayRecord, 'id'>) {
    const rec = { id: randomUUID(), ...input };
    this.holidays.push(rec);
    return rec;
  }

  async listVersions(calendarId: string) {
    return this.versions
      .filter((v) => v.calendarId === calendarId)
      .sort((a, b) => b.versionNumber - a.versionNumber);
  }
  async createVersion(input: Omit<CalendarVersionRecord, 'id'>) {
    const rec = { id: randomUUID(), ...input };
    this.versions.push(rec);
    return rec;
  }
}
