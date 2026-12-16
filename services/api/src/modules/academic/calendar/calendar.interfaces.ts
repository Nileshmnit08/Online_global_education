export interface CalendarQueryFilter {
  page?: number;
  limit?: number;
  countryId?: string;
  institutionId?: string;
  calendarId?: string;
  from?: Date;
  to?: Date;
  eventType?: string;
  includePrivate?: boolean;
  /** For a caller that shows only the items: skips the count query, and 	otal then equals the items returned. */
  withoutTotal?: boolean;
}

export interface AcademicCalendarRecord {
  id: string;
  calendarCode: string;
  calendarName: string;
  countryId: string | null;
  institutionId: string | null;
  educationSystemId: string | null;
  timezone: string;
  calendarType: 'SCHOOL' | 'PROFESSIONAL' | 'INSTITUTION';
  allowOverlappingCohorts: boolean;
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
}

export interface AcademicYearRecord {
  id: string;
  calendarId: string;
  yearName: string;
  startDate: Date;
  endDate: Date;
  status: 'UPCOMING' | 'ACTIVE' | 'COMPLETED';
  isCurrent: boolean;
}

export interface AcademicTermRecord {
  id: string;
  academicYearId: string;
  termName: string;
  termType: 'SEMESTER' | 'TRIMESTER' | 'QUARTER' | 'TERM';
  sequenceOrder: number;
  startDate: Date;
  endDate: Date;
  status: string;
}

export interface CalendarEventRecord {
  id: string;
  calendarId: string;
  academicYearId: string | null;
  termId: string | null;
  eventName: string;
  eventType: 'HOLIDAY' | 'EXAM' | 'CLASS' | 'EVENT' | 'DEADLINE';
  startDatetime: Date;
  endDatetime: Date;
  isAllDay: boolean;
  description: string | null;
  visibility: 'PRIVATE' | 'INSTITUTION' | 'PUBLIC';
  status: 'DRAFT' | 'PUBLISHED' | 'CANCELLED';
}

export interface HolidayRecord {
  id: string;
  countryId: string;
  regionCode: string | null;
  holidayName: string;
  holidayDate: Date;
  holidayType: 'PUBLIC' | 'REGIONAL' | 'OPTIONAL';
  source: string;
  isActive: boolean;
}

export interface CalendarVersionRecord {
  id: string;
  calendarId: string;
  versionNumber: number;
  changeSummary: string | null;
  status: string;
  publishedAt: Date | null;
  publishedBy: string | null;
}

export const CALENDAR_REPOSITORY = Symbol('CALENDAR_REPOSITORY');

export interface ICalendarRepository {
  listCalendars(filter: CalendarQueryFilter): Promise<{ items: AcademicCalendarRecord[]; total: number }>;
  findCalendarById(id: string): Promise<AcademicCalendarRecord | null>;
  createCalendar(input: Omit<AcademicCalendarRecord, 'id'>): Promise<AcademicCalendarRecord>;
  updateCalendarStatus(id: string, status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED'): Promise<AcademicCalendarRecord>;

  listYearsByCalendar(calendarId: string): Promise<AcademicYearRecord[]>;
  findYearById(id: string): Promise<AcademicYearRecord | null>;
  clearCurrentYear(calendarId: string): Promise<void>;
  createYear(input: Omit<AcademicYearRecord, 'id'>): Promise<AcademicYearRecord>;
  updateYear(id: string, input: Partial<Omit<AcademicYearRecord, 'id' | 'calendarId'>>): Promise<AcademicYearRecord>;

  listTermsByYear(academicYearId: string): Promise<AcademicTermRecord[]>;
  createTerm(input: Omit<AcademicTermRecord, 'id'>): Promise<AcademicTermRecord>;

  listEvents(filter: CalendarQueryFilter): Promise<{ items: CalendarEventRecord[]; total: number }>;
  findEventById(id: string): Promise<CalendarEventRecord | null>;
  createEvent(input: Omit<CalendarEventRecord, 'id'>): Promise<CalendarEventRecord>;
  updateEvent(id: string, input: Partial<Omit<CalendarEventRecord, 'id' | 'calendarId'>>): Promise<CalendarEventRecord>;

  listHolidays(filter: CalendarQueryFilter): Promise<{ items: HolidayRecord[]; total: number }>;
  createHoliday(input: Omit<HolidayRecord, 'id'>): Promise<HolidayRecord>;

  listVersions(calendarId: string): Promise<CalendarVersionRecord[]>;
  createVersion(input: Omit<CalendarVersionRecord, 'id'>): Promise<CalendarVersionRecord>;
}
