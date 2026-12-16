import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import {
  AnnouncementRecord,
  INotificationsRepository,
  NotificationCategory,
  NotificationChannel,
  NotificationDeliveryAttemptRecord,
  NotificationPreferenceRecord,
  NotificationPriority,
  NotificationRecord,
  UserDeviceTokenRecord,
} from './interfaces/notifications.interfaces';

@Injectable()
export class NotificationsRepository implements INotificationsRepository {
  constructor(private readonly prisma: PrismaService) {}

  async findByIdempotencyKey(key: string): Promise<NotificationRecord | null> {
    const row = await this.prisma.notification.findUnique({ where: { idempotencyKey: key } });
    return row ? this.mapNotification(row) : null;
  }

  async findNotificationById(id: string): Promise<NotificationRecord | null> {
    const row = await this.prisma.notification.findUnique({ where: { id } });
    return row ? this.mapNotification(row) : null;
  }

  async listNotificationsForUser(
    userId: string,
    filter?: { category?: NotificationCategory; unreadOnly?: boolean; includeArchived?: boolean; skip?: number; take?: number },
  ): Promise<NotificationRecord[]> {
    const rows = await this.prisma.notification.findMany({
      where: this.inbox(userId, filter),
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: filter?.skip,
      take: filter?.take,
    });
    return rows.map((r) => this.mapNotification(r));
  }

  private inbox(userId: string, filter?: { category?: NotificationCategory; unreadOnly?: boolean; includeArchived?: boolean }) {
    return {
      recipientUserId: userId,
      OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
      ...(filter?.category ? { category: filter.category } : {}),
      ...(filter?.unreadOnly ? { readAt: null } : {}),
      ...(!filter?.includeArchived ? { archivedAt: null } : {}),
    };
  }

  async countNotifications(userId: string, filter?: { category?: NotificationCategory; unreadOnly?: boolean }): Promise<number> {
    return this.prisma.notification.count({ where: this.inbox(userId, filter) });
  }

  /** One scan of the person's inbox rows: the filtered total, and the unread count that no filter narrows. */
  async inboxSummary(userId: string, filter?: { category?: NotificationCategory; unreadOnly?: boolean }): Promise<{ total: number; unreadCount: number }> {
    const matches = Prisma.sql`true ${filter?.category ? Prisma.sql`and category = ${filter.category}` : Prisma.empty} ${filter?.unreadOnly ? Prisma.sql`and read_at is null` : Prisma.empty}`;
    const [row] = await this.prisma.$queryRaw<{ total: number; unread: number }[]>(Prisma.sql`
      select (count(*) filter (where ${matches}))::int as total, (count(*) filter (where read_at is null))::int as unread
        from notifications
       where recipient_user_id = ${userId}::uuid and archived_at is null and (expires_at is null or expires_at > now())`);
    return { total: row?.total ?? 0, unreadCount: row?.unread ?? 0 };
  }

  async countUnread(userId: string): Promise<number> {
    return this.prisma.notification.count({ where: this.inbox(userId, { unreadOnly: true }) });
  }

  async updateNotificationsBySource(sourceModule: string, sourceRecordId: string, data: { title?: string; message?: string; archivedAt?: Date; expiresAt?: Date }): Promise<void> {
    await this.prisma.notification.updateMany({ where: { sourceModule, sourceRecordId }, data });
  }

  async createNotification(
    data: Omit<NotificationRecord, 'id' | 'readAt' | 'archivedAt' | 'createdAt'>,
  ): Promise<NotificationRecord> {
    const row = await this.prisma.notification.create({
      data: {
        recipientUserId: data.recipientUserId,
        idempotencyKey: data.idempotencyKey,
        notificationType: data.notificationType,
        category: data.category,
        title: data.title,
        message: data.message,
        sourceModule: data.sourceModule,
        sourceRecordId: data.sourceRecordId,
        priority: data.priority,
        deepLinkType: data.deepLinkType,
        deepLinkReference: data.deepLinkReference,
        expiresAt: data.expiresAt,
      },
    });
    return this.mapNotification(row);
  }

  async updateNotification(
    id: string,
    data: Partial<Pick<NotificationRecord, 'readAt' | 'archivedAt'>>,
  ): Promise<NotificationRecord> {
    const row = await this.prisma.notification.update({ where: { id }, data });
    return this.mapNotification(row);
  }

  async markAllAsRead(userId: string): Promise<number> {
    const res = await this.prisma.notification.updateMany({
      where: { recipientUserId: userId, readAt: null, archivedAt: null },
      data: { readAt: new Date() },
    });
    return res.count;
  }

  async createDeliveryAttempt(
    data: Omit<NotificationDeliveryAttemptRecord, 'id' | 'attemptedAt'>,
  ): Promise<NotificationDeliveryAttemptRecord> {
    const row = await this.prisma.notificationDeliveryAttempt.create({
      data: {
        notificationId: data.notificationId,
        deliveryChannel: data.deliveryChannel,
        providerName: data.providerName,
        deliveryStatus: data.deliveryStatus,
        providerMessageId: data.providerMessageId,
        attemptNumber: data.attemptNumber,
        deliveredAt: data.deliveredAt,
        failureReason: data.failureReason,
      },
    });
    return {
      ...row,
      deliveryChannel: row.deliveryChannel as NotificationChannel,
      deliveryStatus: row.deliveryStatus as NotificationDeliveryAttemptRecord['deliveryStatus'],
    };
  }

  async listDeliveryAttempts(notificationId: string): Promise<NotificationDeliveryAttemptRecord[]> {
    const rows = await this.prisma.notificationDeliveryAttempt.findMany({
      where: { notificationId },
      orderBy: { attemptedAt: 'asc' },
    });
    return rows.map((r) => ({
      ...r,
      deliveryChannel: r.deliveryChannel as NotificationChannel,
      deliveryStatus: r.deliveryStatus as NotificationDeliveryAttemptRecord['deliveryStatus'],
    }));
  }

  async upsertDeviceToken(data: {
    userId: string;
    deviceId: string;
    platform: 'ANDROID' | 'IOS' | 'WEB';
    pushProvider: string;
    deviceToken: string;
  }): Promise<UserDeviceTokenRecord> {
    const row = await this.prisma.userDeviceToken.upsert({
      where: { userId_deviceId: { userId: data.userId, deviceId: data.deviceId } },
      create: {
        userId: data.userId,
        deviceId: data.deviceId,
        platform: data.platform,
        pushProvider: data.pushProvider,
        deviceToken: data.deviceToken,
        tokenStatus: 'ACTIVE',
        lastUsedAt: new Date(),
      },
      update: {
        platform: data.platform,
        pushProvider: data.pushProvider,
        deviceToken: data.deviceToken,
        tokenStatus: 'ACTIVE',
        lastUsedAt: new Date(),
      },
    });
    return this.mapDeviceToken(row);
  }

  async listActiveDeviceTokens(userId: string): Promise<UserDeviceTokenRecord[]> {
    const rows = await this.prisma.userDeviceToken.findMany({
      where: { userId, tokenStatus: 'ACTIVE' },
    });
    return rows.map((r) => this.mapDeviceToken(r));
  }

  async findDeviceTokenById(id: string): Promise<UserDeviceTokenRecord | null> {
    const row = await this.prisma.userDeviceToken.findUnique({ where: { id } });
    return row ? this.mapDeviceToken(row) : null;
  }

  async updateDeviceTokenStatus(
    id: string,
    status: UserDeviceTokenRecord['tokenStatus'],
  ): Promise<void> {
    await this.prisma.userDeviceToken.update({
      where: { id },
      data: { tokenStatus: status },
    });
  }

  async deleteDeviceToken(id: string): Promise<void> {
    await this.prisma.userDeviceToken.delete({ where: { id } });
  }

  async listPreferences(userId: string): Promise<NotificationPreferenceRecord[]> {
    const rows = await this.prisma.notificationPreference.findMany({ where: { userId } });
    return rows.map((r) => ({
      ...r,
      notificationCategory: r.notificationCategory as NotificationCategory,
      channel: r.channel as NotificationChannel,
    }));
  }

  async upsertPreferences(
    userId: string,
    items: Array<{
      notificationCategory: NotificationCategory;
      channel: NotificationChannel;
      enabled: boolean;
      quietHoursStart?: string | null;
      quietHoursEnd?: string | null;
      timezone: string;
    }>,
  ): Promise<NotificationPreferenceRecord[]> {
    // All the switches are saved or none, in one trip.
    await this.prisma.$transaction(items.map((item) =>
      this.prisma.notificationPreference.upsert({
        where: {
          userId_notificationCategory_channel: {
            userId,
            notificationCategory: item.notificationCategory,
            channel: item.channel,
          },
        },
        create: {
          userId,
          notificationCategory: item.notificationCategory,
          channel: item.channel,
          enabled: item.enabled,
          quietHoursStart: item.quietHoursStart ?? null,
          quietHoursEnd: item.quietHoursEnd ?? null,
          timezone: item.timezone,
        },
        update: {
          enabled: item.enabled,
          quietHoursStart: item.quietHoursStart ?? null,
          quietHoursEnd: item.quietHoursEnd ?? null,
          timezone: item.timezone,
        },
      })));
    return this.listPreferences(userId);
  }

  async createAnnouncement(
    data: Omit<AnnouncementRecord, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<AnnouncementRecord> {
    const row = await this.prisma.announcement.create({ data });
    return this.mapAnnouncement(row);
  }

  async findAnnouncementById(id: string): Promise<AnnouncementRecord | null> {
    const row = await this.prisma.announcement.findUnique({ where: { id } });
    return row ? this.mapAnnouncement(row) : null;
  }

  async listAnnouncements(filter?: {
    status?: AnnouncementRecord['publicationStatus'];
  }): Promise<AnnouncementRecord[]> {
    const rows = await this.prisma.announcement.findMany({
      where: {
        ...(filter?.status ? { publicationStatus: filter.status } : {}),
      },
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((r) => this.mapAnnouncement(r));
  }

  async updateAnnouncement(
    id: string,
    data: Partial<Omit<AnnouncementRecord, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>>,
  ): Promise<AnnouncementRecord> {
    const row = await this.prisma.announcement.update({ where: { id }, data });
    return this.mapAnnouncement(row);
  }

  private mapNotification(row: {
    id: string;
    recipientUserId: string;
    idempotencyKey: string | null;
    notificationType: string;
    category: string;
    title: string;
    message: string;
    sourceModule: string;
    sourceRecordId: string | null;
    priority: string;
    deepLinkType: string | null;
    deepLinkReference: string | null;
    readAt: Date | null;
    archivedAt: Date | null;
    expiresAt: Date | null;
    createdAt: Date;
  }): NotificationRecord {
    return {
      ...row,
      category: row.category as NotificationCategory,
      priority: row.priority as NotificationPriority,
    };
  }

  private mapDeviceToken(row: {
    id: string;
    userId: string;
    deviceId: string;
    platform: string;
    pushProvider: string;
    deviceToken: string;
    tokenStatus: string;
    lastUsedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
  }): UserDeviceTokenRecord {
    return {
      ...row,
      platform: row.platform as 'ANDROID' | 'IOS' | 'WEB',
      tokenStatus: row.tokenStatus as UserDeviceTokenRecord['tokenStatus'],
    };
  }

  private mapAnnouncement(row: {
    id: string;
    title: string;
    message: string;
    category: string;
    priority: string;
    createdBy: string;
    targetType: string;
    academicContextId: string | null;
    courseId: string | null;
    academicGroupId: string | null;
    publishAt: Date | null;
    expiresAt: Date | null;
    publicationStatus: string;
    createdAt: Date;
    updatedAt: Date;
  }): AnnouncementRecord {
    return {
      ...row,
      priority: row.priority as NotificationPriority,
      targetType: row.targetType as AnnouncementRecord['targetType'],
      publicationStatus: row.publicationStatus as AnnouncementRecord['publicationStatus'],
    };
  }
}
