import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import {
  AcademicCalendarRecord,
  AcademicTermRecord,
  AcademicYearRecord,
  CalendarEventRecord,
  CalendarQueryFilter,
  CalendarVersionRecord,
  HolidayRecord,
  ICalendarRepository,
} from './calendar.interfaces';

@Injectable()
export class CalendarRepository implements ICalendarRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listCalendars(filter: CalendarQueryFilter) {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 20;
    const where: Prisma.AcademicCalendarWhereInput = {
      ...(filter.countryId ? { countryId: filter.countryId } : {}),
      ...(filter.institutionId ? { institutionId: filter.institutionId } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.academicCalendar.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.academicCalendar.count({ where }),
    ]);
    return { items: items as AcademicCalendarRecord[], total };
  }

  async findCalendarById(id: string) {
    return (await this.prisma.academicCalendar.findUnique({
      where: { id },
    })) as AcademicCalendarRecord | null;
  }

  async createCalendar(input: Omit<AcademicCalendarRecord, 'id'>) {
    return (await this.prisma.academicCalendar.create({
      data: input,
    })) as AcademicCalendarRecord;
  }

  async updateCalendarStatus(
    id: string,
    status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED',
  ) {
    return (await this.prisma.academicCalendar.update({
      where: { id },
      data: { status },
    })) as AcademicCalendarRecord;
  }

  async listYearsByCalendar(calendarId: string) {
    return (await this.prisma.academicYear.findMany({
      where: { calendarId },
      orderBy: { startDate: 'asc' },
    })) as AcademicYearRecord[];
  }

  async findYearById(id: string) {
    return (await this.prisma.academicYear.findUnique({
      where: { id },
    })) as AcademicYearRecord | null;
  }

  async clearCurrentYear(calendarId: string) {
    await this.prisma.academicYear.updateMany({
      where: { calendarId, isCurrent: true },
      data: { isCurrent: false },
    });
  }

  async createYear(input: Omit<AcademicYearRecord, 'id'>) {
    return (await this.prisma.academicYear.create({
      data: input,
    })) as AcademicYearRecord;
  }

  async updateYear(
    id: string,
    input: Partial<Omit<AcademicYearRecord, 'id' | 'calendarId'>>,
  ) {
    return (await this.prisma.academicYear.update({
      where: { id },
      data: input,
    })) as AcademicYearRecord;
  }

  async listTermsByYear(academicYearId: string) {
    return (await this.prisma.academicTerm.findMany({
      where: { academicYearId },
      orderBy: { sequenceOrder: 'asc' },
    })) as AcademicTermRecord[];
  }

  async createTerm(input: Omit<AcademicTermRecord, 'id'>) {
    return (await this.prisma.academicTerm.create({
      data: input,
    })) as AcademicTermRecord;
  }

  async listEvents(filter: CalendarQueryFilter) {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 50;
    const where: Prisma.AcademicCalendarEventWhereInput = {
      ...(filter.calendarId ? { calendarId: filter.calendarId } : {}),
      ...(filter.eventType ? { eventType: filter.eventType } : {}),
      ...(filter.from ? { endDatetime: { gte: filter.from } } : {}),
      ...(filter.to ? { startDatetime: { lte: filter.to } } : {}),
      ...(!filter.includePrivate ? { visibility: 'PUBLIC', status: 'PUBLISHED' } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.academicCalendarEvent.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { startDatetime: 'asc' },
      }),
      filter.withoutTotal ? Promise.resolve(-1) : this.prisma.academicCalendarEvent.count({ where }),
    ]);
    return { items: items as CalendarEventRecord[], total: filter.withoutTotal ? items.length : total };
  }

  async findEventById(id: string) {
    return (await this.prisma.academicCalendarEvent.findUnique({
      where: { id },
    })) as CalendarEventRecord | null;
  }

  async createEvent(input: Omit<CalendarEventRecord, 'id'>) {
    return (await this.prisma.academicCalendarEvent.create({
      data: input,
    })) as CalendarEventRecord;
  }

  async updateEvent(
    id: string,
    input: Partial<Omit<CalendarEventRecord, 'id' | 'calendarId'>>,
  ) {
    return (await this.prisma.academicCalendarEvent.update({
      where: { id },
      data: input,
    })) as CalendarEventRecord;
  }

  async listHolidays(filter: CalendarQueryFilter) {
    const page = filter.page ?? 1;
    const limit = filter.limit ?? 50;
    const where: Prisma.HolidayCalendarWhereInput = {
      isActive: true,
      ...(filter.countryId ? { countryId: filter.countryId } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.holidayCalendar.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { holidayDate: 'asc' },
      }),
      this.prisma.holidayCalendar.count({ where }),
    ]);
    return { items: items as HolidayRecord[], total };
  }

  async createHoliday(input: Omit<HolidayRecord, 'id'>) {
    return (await this.prisma.holidayCalendar.create({
      data: input,
    })) as HolidayRecord;
  }

  async listVersions(calendarId: string): Promise<CalendarVersionRecord[]> {
    return this.prisma.academicCalendarVersion.findMany({
      where: { calendarId },
      orderBy: { versionNumber: 'desc' },
    });
  }

  async createVersion(input: Omit<CalendarVersionRecord, 'id'>) {
    return this.prisma.academicCalendarVersion.create({ data: input });
  }
}
