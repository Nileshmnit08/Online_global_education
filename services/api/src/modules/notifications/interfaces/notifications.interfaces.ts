export const NOTIFICATIONS_REPOSITORY = Symbol('NOTIFICATIONS_REPOSITORY');
export const PUSH_NOTIFICATION_PROVIDER = Symbol('PUSH_NOTIFICATION_PROVIDER');
export const EMAIL_NOTIFICATION_PROVIDER = Symbol('EMAIL_NOTIFICATION_PROVIDER');

export const NOTIFICATION_CATEGORIES = [
  'ACADEMIC',
  'ASSIGNMENT',
  'EXAMINATION',
  'LIVE_CLASS',
  // A preference only: reminders are filed under LIVE_CLASS but can be switched off on their own.
  'CLASS_REMINDER',
  'TUTOR',
  'STUDY_PLANNER',
  'INSTITUTION',
  'PLATFORM',
  'SECURITY',
] as const;

export type NotificationCategory = (typeof NOTIFICATION_CATEGORIES)[number];

export const NOTIFICATION_CHANNELS = ['IN_APP', 'PUSH', 'EMAIL'] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];

export const NOTIFICATION_PRIORITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
export type NotificationPriority = (typeof NOTIFICATION_PRIORITIES)[number];

export interface NotificationRecord {
  id: string;
  recipientUserId: string;
  idempotencyKey: string | null;
  notificationType: string;
  category: NotificationCategory;
  title: string;
  message: string;
  sourceModule: string;
  sourceRecordId: string | null;
  priority: NotificationPriority;
  deepLinkType: string | null;
  deepLinkReference: string | null;
  readAt: Date | null;
  archivedAt: Date | null;
  expiresAt: Date | null;
  createdAt: Date;
}

export interface NotificationDeliveryAttemptRecord {
  id: string;
  notificationId: string;
  deliveryChannel: NotificationChannel;
  providerName: string;
  deliveryStatus: 'QUEUED' | 'SENT' | 'DELIVERED' | 'FAILED' | 'DEAD_LETTER';
  providerMessageId: string | null;
  attemptNumber: number;
  attemptedAt: Date;
  deliveredAt: Date | null;
  failureReason: string | null;
}

export interface UserDeviceTokenRecord {
  id: string;
  userId: string;
  deviceId: string;
  platform: 'ANDROID' | 'IOS' | 'WEB';
  pushProvider: string;
  deviceToken: string;
  tokenStatus: 'ACTIVE' | 'EXPIRED' | 'INVALID' | 'REVOKED';
  lastUsedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface NotificationPreferenceRecord {
  id: string;
  userId: string;
  notificationCategory: NotificationCategory;
  channel: NotificationChannel;
  enabled: boolean;
  quietHoursStart: string | null;
  quietHoursEnd: string | null;
  timezone: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface AnnouncementRecord {
  id: string;
  title: string;
  message: string;
  category: string;
  priority: NotificationPriority;
  createdBy: string;
  targetType: 'ALL_STUDENTS' | 'ALL_TUTORS' | 'ALL_USERS' | 'INSTITUTION' | 'COURSE' | 'ACADEMIC_GROUP' | 'ACADEMIC_CONTEXT';
  academicContextId: string | null;
  courseId: string | null;
  academicGroupId: string | null;
  publishAt: Date | null;
  expiresAt: Date | null;
  publicationStatus: 'DRAFT' | 'PUBLISHED' | 'CANCELLED' | 'EXPIRED';
  createdAt: Date;
  updatedAt: Date;
}

export interface PushNotificationProviderInterface {
  readonly providerName: string;
  /** False when no service is configured, so nothing is attempted or claimed. */
  readonly available?: boolean;
  sendPush(input: {
    deviceToken: string;
    platform: 'ANDROID' | 'IOS' | 'WEB';
    title: string;
    previewBody: string;
    deepLinkType?: string | null;
    deepLinkReference?: string | null;
  }): Promise<{
    success: boolean;
    providerMessageId?: string;
    invalidToken?: boolean;
    error?: string;
  }>;
}

export interface EmailNotificationProviderInterface {
  readonly providerName: string;
  readonly available?: boolean;
  sendEmail(input: {
    toEmail: string;
    subject: string;
    bodyText: string;
  }): Promise<{
    success: boolean;
    providerMessageId?: string;
    error?: string;
  }>;
}

export interface INotificationsRepository {
  findByIdempotencyKey(key: string): Promise<NotificationRecord | null>;
  findNotificationById(id: string): Promise<NotificationRecord | null>;
  listNotificationsForUser(
    userId: string,
    filter?: { category?: NotificationCategory; unreadOnly?: boolean; includeArchived?: boolean; skip?: number; take?: number },
  ): Promise<NotificationRecord[]>;
  countNotifications(userId: string, filter?: { category?: NotificationCategory; unreadOnly?: boolean }): Promise<number>;
  countUnread(userId: string): Promise<number>;
  /** The filtered total and the unread count in one query: the inbox asks for both on every look. */
  inboxSummary(userId: string, filter?: { category?: NotificationCategory; unreadOnly?: boolean }): Promise<{ total: number; unreadCount: number }>;
  updateNotificationsBySource(sourceModule: string, sourceRecordId: string, data: { title?: string; message?: string; archivedAt?: Date; expiresAt?: Date }): Promise<void>;
  createNotification(
    data: Omit<NotificationRecord, 'id' | 'readAt' | 'archivedAt' | 'createdAt'>,
  ): Promise<NotificationRecord>;
  updateNotification(
    id: string,
    data: Partial<Pick<NotificationRecord, 'readAt' | 'archivedAt'>>,
  ): Promise<NotificationRecord>;
  markAllAsRead(userId: string): Promise<number>;

  createDeliveryAttempt(
    data: Omit<NotificationDeliveryAttemptRecord, 'id' | 'attemptedAt'>,
  ): Promise<NotificationDeliveryAttemptRecord>;
  listDeliveryAttempts(notificationId: string): Promise<NotificationDeliveryAttemptRecord[]>;

  upsertDeviceToken(data: {
    userId: string;
    deviceId: string;
    platform: 'ANDROID' | 'IOS' | 'WEB';
    pushProvider: string;
    deviceToken: string;
  }): Promise<UserDeviceTokenRecord>;
  listActiveDeviceTokens(userId: string): Promise<UserDeviceTokenRecord[]>;
  findDeviceTokenById(id: string): Promise<UserDeviceTokenRecord | null>;
  updateDeviceTokenStatus(
    id: string,
    status: UserDeviceTokenRecord['tokenStatus'],
  ): Promise<void>;
  deleteDeviceToken(id: string): Promise<void>;

  listPreferences(userId: string): Promise<NotificationPreferenceRecord[]>;
  upsertPreferences(
    userId: string,
    items: Array<{
      notificationCategory: NotificationCategory;
      channel: NotificationChannel;
      enabled: boolean;
      quietHoursStart?: string | null;
      quietHoursEnd?: string | null;
      timezone: string;
    }>,
  ): Promise<NotificationPreferenceRecord[]>;

  createAnnouncement(
    data: Omit<AnnouncementRecord, 'id' | 'createdAt' | 'updatedAt'>,
  ): Promise<AnnouncementRecord>;
  findAnnouncementById(id: string): Promise<AnnouncementRecord | null>;
  listAnnouncements(filter?: {
    status?: AnnouncementRecord['publicationStatus'];
  }): Promise<AnnouncementRecord[]>;
  updateAnnouncement(
    id: string,
    data: Partial<Omit<AnnouncementRecord, 'id' | 'createdBy' | 'createdAt' | 'updatedAt'>>,
  ): Promise<AnnouncementRecord>;
}
