import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { NotificationMonitorService } from '../notifications/notification-monitor.service';
import {
  AdminMessageDirectoryQueryDto,
  AdminNotificationListQueryDto,
  ValidateTemplateDto,
} from './admin-communications.dto';

export interface MessageTemplateDefinition {
  key: string;
  name: string;
  category: string;
  subject: string;
  body: string;
  placeholders: string[];
  version: number;
}

const SYSTEM_TEMPLATES: MessageTemplateDefinition[] = [
  {
    key: 'WELCOME',
    name: 'Welcome',
    category: 'ACCOUNT',
    subject: 'Welcome to Online Global Education, {{recipientName}}',
    body: 'Hello {{recipientName}}, your {{role}} account is ready.',
    placeholders: ['recipientName', 'role'],
    version: 1,
  },
  {
    key: 'REGISTRATION_CONFIRMATION',
    name: 'Registration Confirmation',
    category: 'ACCOUNT',
    subject: 'Registration Confirmed',
    body: 'Hello {{recipientName}}, your registration for {{programName}} is confirmed.',
    placeholders: ['recipientName', 'programName'],
    version: 1,
  },
  {
    key: 'TUTOR_APPROVAL',
    name: 'Tutor Approval',
    category: 'ONBOARDING',
    subject: 'Tutor Application Approved',
    body: 'Congratulations {{tutorName}}, your tutor profile has been approved.',
    placeholders: ['tutorName'],
    version: 1,
  },
  {
    key: 'CLASS_REMINDER',
    name: 'Class Reminder',
    category: 'CLASS',
    subject: 'Upcoming Class: {{classTitle}}',
    body: 'Reminder: {{classTitle}} starts at {{startTime}}.',
    placeholders: ['classTitle', 'startTime'],
    version: 1,
  },
  {
    key: 'ASSIGNMENT_REMINDER',
    name: 'Assignment Reminder',
    category: 'ASSIGNMENT',
    subject: 'Assignment Due Soon: {{assignmentTitle}}',
    body: 'Please submit {{assignmentTitle}} before {{dueAt}}.',
    placeholders: ['assignmentTitle', 'dueAt'],
    version: 1,
  },
  {
    key: 'EXAMINATION_REMINDER',
    name: 'Examination Reminder',
    category: 'EXAMINATION',
    subject: 'Examination Scheduled: {{examTitle}}',
    body: '{{examTitle}} opens at {{startAt}} for {{durationMinutes}} minutes.',
    placeholders: ['examTitle', 'startAt', 'durationMinutes'],
    version: 1,
  },
  {
    key: 'RESULT_PUBLICATION',
    name: 'Result Publication',
    category: 'EXAMINATION',
    subject: 'Results Published: {{examTitle}}',
    body: 'Your results for {{examTitle}} are now available in the portal.',
    placeholders: ['examTitle'],
    version: 1,
  },
  {
    key: 'ATTENDANCE_ALERT',
    name: 'Attendance Alert',
    category: 'ATTENDANCE',
    subject: 'Attendance Notice for {{studentName}}',
    body: 'Attendance status update for {{studentName}} on {{date}}.',
    placeholders: ['studentName', 'date'],
    version: 1,
  },
  {
    key: 'PAYMENT_REMINDER',
    name: 'Payment Reminder',
    category: 'BILLING',
    subject: 'Payment Reminder: {{invoiceNumber}}',
    body: 'Invoice {{invoiceNumber}} is due on {{dueDate}}.',
    placeholders: ['invoiceNumber', 'dueDate'],
    version: 1,
  },
  {
    key: 'GENERAL_ANNOUNCEMENT',
    name: 'General Announcement',
    category: 'INSTITUTION',
    subject: '{{title}}',
    body: '{{message}}',
    placeholders: ['title', 'message'],
    version: 1,
  },
];

function sanitizeText(value: string): string {
  return value.replace(/<[^>]*>/g, '').trim();
}

@Injectable()
export class AdminCommunicationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly monitor: NotificationMonitorService,
  ) {}

  async getSummary() {
    const [
      monitorStats,
      unreadNotifications,
      activeAnnouncements,
      scheduledMessages,
    ] = await Promise.all([
      this.monitor.stats(),
      this.prisma.notification.count({ where: { readAt: null, archivedAt: null } }),
      this.prisma.announcement.count({ where: { publicationStatus: 'PUBLISHED' } }),
      this.prisma.announcement.count({ where: { publicationStatus: 'SCHEDULED' } }),
    ]);

    const delivery = monitorStats.delivery;
    const sumBy = (statuses: string[]) =>
      delivery.filter((d) => statuses.includes(d.status)).reduce((acc, d) => acc + d.count, 0);

    return {
      totalMessagesSent: monitorStats.total,
      deliveredMessages: sumBy(['SENT', 'DELIVERED']),
      failedMessages: sumBy(['FAILED', 'DEAD_LETTER']),
      pendingMessages: sumBy(['QUEUED']),
      unreadNotifications,
      activeAnnouncements,
      scheduledMessages,
      channelsAvailable: {
        inApp: true,
        email: monitorStats.emailAvailable,
        sms: false,
        whatsapp: false,
      },
    };
  }

  async listNotifications(query: AdminNotificationListQueryDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const skip = (page - 1) * pageSize;

    const where: Prisma.NotificationWhereInput = {};
    if (query.q?.trim()) {
      const q = query.q.trim();
      where.OR = [
        { title: { contains: q, mode: 'insensitive' } },
        { message: { contains: q, mode: 'insensitive' } },
      ];
    }
    if (query.category) where.category = query.category;
    if (query.recipientId) where.recipientUserId = query.recipientId;
    if (query.priority) where.priority = query.priority;
    if (query.readStatus === 'READ') where.readAt = { not: null };
    if (query.readStatus === 'UNREAD') where.readAt = null;
    if (query.deliveryStatus) {
      where.deliveryAttempts = { some: { deliveryStatus: query.deliveryStatus } };
    }
    if (query.from || query.to) {
      where.createdAt = {
        ...(query.from ? { gte: new Date(query.from) } : {}),
        ...(query.to ? { lte: new Date(query.to) } : {}),
      };
    }

    const [total, items] = await Promise.all([
      this.prisma.notification.count({ where }),
      this.prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: pageSize,
        include: {
          deliveryAttempts: {
            orderBy: { attemptNumber: 'desc' },
            take: 1,
            select: { deliveryChannel: true, deliveryStatus: true, attemptedAt: true },
          },
        },
      }),
    ]);

    return {
      items: items.map((n) => ({
        id: n.id,
        recipientUserId: n.recipientUserId,
        notificationType: n.notificationType,
        category: n.category,
        title: n.title,
        priority: n.priority,
        readAt: n.readAt,
        createdAt: n.createdAt,
        latestDelivery: n.deliveryAttempts[0] ?? null,
      })),
      total,
      page,
      pageSize,
    };
  }

  async getNotificationDetail(id: string) {
    const n = await this.prisma.notification.findUnique({
      where: { id },
      include: {
        deliveryAttempts: {
          orderBy: { attemptNumber: 'desc' },
          select: {
            id: true,
            deliveryChannel: true,
            providerName: true,
            deliveryStatus: true,
            attemptNumber: true,
            attemptedAt: true,
            deliveredAt: true,
            failureReason: true,
          },
        },
      },
    });
    if (!n) throw new NotFoundException('Notification not found.');
    return {
      id: n.id,
      recipientUserId: n.recipientUserId,
      notificationType: n.notificationType,
      category: n.category,
      title: n.title,
      message: n.message,
      priority: n.priority,
      sourceModule: n.sourceModule,
      readAt: n.readAt,
      createdAt: n.createdAt,
      deliveryAttempts: n.deliveryAttempts,
    };
  }

  async listMessages(query: AdminMessageDirectoryQueryDto) {
    const page = query.page ?? 1;
    const pageSize = query.pageSize ?? 20;
    const skip = (page - 1) * pageSize;

    const where: Prisma.AnnouncementWhereInput = {};
    if (query.q?.trim()) {
      where.OR = [
        { title: { contains: query.q.trim(), mode: 'insensitive' } },
        { message: { contains: query.q.trim(), mode: 'insensitive' } },
      ];
    }
    if (query.status) where.publicationStatus = query.status;

    const [total, items] = await Promise.all([
      this.prisma.announcement.count({ where }),
      this.prisma.announcement.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: pageSize,
        include: {
          creator: {
            select: {
              id: true,
              profile: { select: { firstName: true, lastName: true, displayName: true } },
            },
          },
        },
      }),
    ]);

    const ids = items.map((a) => a.id);
    const notifCounts =
      ids.length > 0
        ? await this.prisma.notification.groupBy({
            by: ['sourceRecordId'],
            where: { sourceModule: 'ANNOUNCEMENTS', sourceRecordId: { in: ids } },
            _count: { _all: true },
          })
        : [];
    const countMap = new Map(notifCounts.map((c) => [c.sourceRecordId, c._count._all]));

    return {
      items: items.map((a) => ({
        id: a.id,
        subject: a.title,
        audience: a.targetType,
        channel: 'IN_APP',
        createdBy:
          a.creator.profile?.displayName ??
          ([a.creator.profile?.firstName, a.creator.profile?.lastName].filter(Boolean).join(' ').trim() ||
            a.createdBy),
        createdAt: a.createdAt,
        publishAt: a.publishAt,
        recipientCount: countMap.get(a.id) ?? 0,
        deliveredCount: countMap.get(a.id) ?? 0,
        failedCount: 0,
        status: a.publicationStatus,
      })),
      total,
      page,
      pageSize,
    };
  }

  listTemplates() {
    return { items: SYSTEM_TEMPLATES };
  }

  validateTemplate(dto: ValidateTemplateDto) {
    const template = SYSTEM_TEMPLATES.find((t) => t.key === dto.templateKey);
    if (!template) throw new NotFoundException('Template not found.');

    const missing = template.placeholders.filter(
      (p) => !dto.variables[p] || !dto.variables[p].trim(),
    );
    if (missing.length > 0) {
      throw new BadRequestException(`Missing required template placeholders: ${missing.join(', ')}`);
    }

    let renderedSubject = template.subject;
    let renderedBody = template.body;
    for (const key of template.placeholders) {
      const safe = sanitizeText(dto.variables[key]);
      renderedSubject = renderedSubject.replace(new RegExp(`\\{\\{${key}\\}\\}`, 'g'), safe);
      renderedBody = renderedBody.replace(new RegExp(`\\{\\{${key}\\}\\}`, 'g'), safe);
    }

    return {
      valid: true,
      templateKey: template.key,
      version: template.version,
      renderedSubject,
      renderedBody,
    };
  }

  async getDeliveryReports() {
    return this.monitor.failures();
  }

  async retryFailedDeliveries() {
    const retried = await this.monitor.retryEmail();
    return { retried };
  }

  async listScheduled() {
    return this.listMessages({ status: 'SCHEDULED', page: 1, pageSize: 50 });
  }

  async listHistory(query: AdminMessageDirectoryQueryDto) {
    return this.listMessages(query);
  }
}
