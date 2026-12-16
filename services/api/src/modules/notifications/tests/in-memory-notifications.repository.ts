import { randomUUID } from 'crypto';
import {
  AnnouncementRecord,
  INotificationsRepository,
  NotificationCategory,
  NotificationChannel,
  NotificationDeliveryAttemptRecord,
  NotificationPreferenceRecord,
  NotificationRecord,
  UserDeviceTokenRecord,
} from '../interfaces/notifications.interfaces';

export class InMemoryNotificationsRepository implements INotificationsRepository {
  private readonly notifications = new Map<string, NotificationRecord>();
  private readonly deliveries: NotificationDeliveryAttemptRecord[] = [];
  private readonly devices = new Map<string, UserDeviceTokenRecord>();
  private readonly preferences = new Map<string, NotificationPreferenceRecord[]>();
  private readonly announcements = new Map<string, AnnouncementRecord>();

  async findByIdempotencyKey(key: string): Promise<NotificationRecord | null> {
    return (
      Array.from(this.notifications.values()).find((n) => n.idempotencyKey === key) ?? null
    );
  }

  async findNotificationById(id: string): Promise<NotificationRecord | null> {
    return this.notifications.get(id) ?? null;
  }

  async listNotificationsForUser(
    userId: string,
    filter?: { category?: NotificationCategory; unreadOnly?: boolean; includeArchived?: boolean; skip?: number; take?: number },
  ): Promise<NotificationRecord[]> {
    const all = Array.from(this.notifications.values())
      .filter((n) => {
        if (n.recipientUserId !== userId) return false;
        if (filter?.category && n.category !== filter.category) return false;
        if (filter?.unreadOnly && n.readAt !== null) return false;
        if (!filter?.includeArchived && n.archivedAt !== null) return false;
        return true;
      })
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    const skip = filter?.skip ?? 0;
    return filter?.take === undefined ? all.slice(skip) : all.slice(skip, skip + filter.take);
  }

  async countNotifications(userId: string, filter?: { category?: NotificationCategory; unreadOnly?: boolean }): Promise<number> {
    return (await this.listNotificationsForUser(userId, filter)).length;
  }

  async updateNotificationsBySource(sourceModule: string, sourceRecordId: string, data: { title?: string; message?: string; archivedAt?: Date; expiresAt?: Date }): Promise<void> {
    for (const [id, n] of this.notifications) {
      if (n.sourceModule === sourceModule && n.sourceRecordId === sourceRecordId) this.notifications.set(id, { ...n, ...data });
    }
  }

  async inboxSummary(userId: string, filter?: { category?: NotificationCategory; unreadOnly?: boolean }): Promise<{ total: number; unreadCount: number }> {
    return { total: await this.countNotifications(userId, filter), unreadCount: await this.countUnread(userId) };
  }

  async countUnread(userId: string): Promise<number> {
    return Array.from(this.notifications.values()).filter(
      (n) => n.recipientUserId === userId && n.readAt === null && n.archivedAt === null,
    ).length;
  }

  async createNotification(
    data: Omit<NotificationRecord, 'id' | 'readAt' | 'archivedAt' | 'createdAt'>,
  ): Promise<NotificationRecord> {
    const record: NotificationRecord = {
      ...data,
      id: randomUUID(),
      readAt: null,
      archivedAt: null,
      createdAt: new Date(),
    };
    this.notifications.set(record.id, record);
    return record;
  }

  async updateNotification(
    id: string,
    data: Partial<Pick<NotificationRecord, 'readAt' | 'archivedAt'>>,
  ): Promise<NotificationRecord> {
    const existing = this.notifications.get(id)!;
    const updated: NotificationRecord = { ...existing, ...data };
    this.notifications.set(id, updated);
    return updated;
  }

  async markAllAsRead(userId: string): Promise<number> {
    let count = 0;
    const now = new Date();
    for (const n of this.notifications.values()) {
      if (n.recipientUserId === userId && n.readAt === null && n.archivedAt === null) {
        n.readAt = now;
        count++;
      }
    }
    return count;
  }

  async createDeliveryAttempt(
    data: Omit<NotificationDeliveryAttemptRecord, 'id' | 'attemptedAt'>,
  ): Promise<NotificationDeliveryAttemptRecord> {
    const record: NotificationDeliveryAttemptRecord = {
      ...data,
      id: randomUUID(),
      attemptedAt: new Date(),
    };
    this.deliveries.push(record);
    return record;
  }

  async listDeliveryAttempts(notificationId: string): Promise<NotificationDeliveryAttemptRecord[]> {
    return this.deliveries.filter((d) => d.notificationId === notificationId);
  }

  async upsertDeviceToken(data: {
    userId: string;
    deviceId: string;
    platform: 'ANDROID' | 'IOS' | 'WEB';
    pushProvider: string;
    deviceToken: string;
  }): Promise<UserDeviceTokenRecord> {
    const existing = Array.from(this.devices.values()).find(
      (d) => d.userId === data.userId && d.deviceId === data.deviceId,
    );
    const now = new Date();
    const record: UserDeviceTokenRecord = {
      id: existing?.id ?? randomUUID(),
      userId: data.userId,
      deviceId: data.deviceId,
      platform: data.platform,
      pushProvider: data.pushProvider,
      deviceToken: data.deviceToken,
      tokenStatus: 'ACTIVE',
      lastUsedAt: now,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };
    this.devices.set(record.id, record);
    return record;
  }

  async listActiveDeviceTokens(userId: string): Promise<UserDeviceTokenRecord[]> {
    return Array.from(this.devices.values()).filter(
      (d) => d.userId === userId && d.tokenStatus === 'ACTIVE',
    );
  }

  async findDeviceTokenById(id: string): Promise<UserDeviceTokenRecord | null> {
    return this.devices.get(id) ?? null;
  }

  async updateDeviceTokenStatus(
    id: string,
    status: UserDeviceTokenRecord['tokenStatus'],
  ): Promise<void> {
    const existing = this.devices.get(id);
    if (existing) {
      existing.tokenStatus = status;
    }
  }

  async deleteDeviceToken(id: string): Promise<void> {
    this.devices.delete(id);
  }

  async listPreferences(userId: string): Promise<NotificationPreferenceRecord[]> {
    return this.preferences.get(userId) ?? [];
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
    const existing = [...(this.preferences.get(userId) ?? [])];
    const now = new Date();
    for (const item of items) {
      const idx = existing.findIndex(
        (p) =>
          p.notificationCategory === item.notificationCategory && p.channel === item.channel,
      );
      const record: NotificationPreferenceRecord = {
        id: idx >= 0 ? existing[idx].id : randomUUID(),
        userId,
        notificationCategory: item.notificationCategory,
        channel: item.channel,
        enabled: item.enabled,
        quietHoursStart: item.quietHoursStart ?? null,
        quietHoursEnd: item.quietHoursEnd ?? null,
        timezone: item.timezone,
        createdAt: idx >= 0 ? existing[idx].createdAt : now,
        updatedAt: now,
      };
      if (idx >= 0) existing[idx] = record;
      else existing.push(record);
    }
    this.preferences.set(userId, existing);
    return existing;
  }

  async createAnnouncement(
    data: Omit<AnnouncementRecord, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<AnnouncementRecord> {
    const now = new Date();
    const record: AnnouncementRecord = {
      ...data,
      id: randomUUID(),
      createdAt: now,
      updatedAt: now,
    };
    this.announcements.set(record.id, record);
    return record;
  }

  async findAnnouncementById(id: string): Promise<AnnouncementRecord | null> {
    return this.announcements.get(id) ?? null;
  }

  async listAnnouncements(filter?: {
    status?: AnnouncementRecord['publicationStatus'];
  }): Promise<AnnouncementRecord[]> {
    return Array.from(this.announcements.values()).filter(
      (a) => !filter?.status || a.publicationStatus === filter.status,
    );
  }

  async updateAnnouncement(
    id: string,
    data: Partial<Omit<AnnouncementRecord, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>>,
  ): Promise<AnnouncementRecord> {
    const existing = this.announcements.get(id)!;
    const updated: AnnouncementRecord = {
      ...existing,
      ...data,
      updatedAt: new Date(),
    };
    this.announcements.set(id, updated);
    return updated;
  }
}
