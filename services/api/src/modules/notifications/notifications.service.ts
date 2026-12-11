import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ENROLMENT_REPOSITORY, IEnrolmentRepository } from '../enrolments/interfaces/enrolment.interfaces';
import { GROUPS_REPOSITORY, IGroupsRepository } from '../academic/groups/groups.interfaces';
import { IDENTITY_REPOSITORY, IIdentityRepository } from '../identity/interfaces/identity.interfaces';
import {
  CreateAnnouncementDto,
  NotificationInboxQueryDto,
  RegisterDeviceTokenDto,
  UpdateAnnouncementDto,
  UpdateNotificationPreferencesDto,
} from './dto/notifications.dto';
import {
  EMAIL_NOTIFICATION_PROVIDER,
  EmailNotificationProviderInterface,
  INotificationsRepository,
  NOTIFICATIONS_REPOSITORY,
  NotificationCategory,
  NotificationPriority,
  PUSH_NOTIFICATION_PROVIDER,
  PushNotificationProviderInterface,
} from './interfaces/notifications.interfaces';

@Injectable()
export class NotificationsService {
  constructor(
    @Inject(NOTIFICATIONS_REPOSITORY) private readonly repo: INotificationsRepository,
    @Inject(PUSH_NOTIFICATION_PROVIDER) private readonly pushProvider: PushNotificationProviderInterface,
    @Inject(EMAIL_NOTIFICATION_PROVIDER) private readonly emailProvider: EmailNotificationProviderInterface,
    @Inject(IDENTITY_REPOSITORY) private readonly identityRepo: IIdentityRepository,
    @Inject(ENROLMENT_REPOSITORY) private readonly enrolmentRepo: IEnrolmentRepository,
    @Inject(GROUPS_REPOSITORY) private readonly groupsRepo: IGroupsRepository,
  ) {}

  async listInbox(userId: string, query: NotificationInboxQueryDto) {
    const items = await this.repo.listNotificationsForUser(userId, {
      category: query.category,
      unreadOnly: query.unreadOnly,
    });
    const unreadCount = await this.repo.countUnread(userId);
    return { notifications: items, unreadCount };
  }

  async getUnreadCount(userId: string) {
    const unreadCount = await this.repo.countUnread(userId);
    return { unreadCount };
  }

  async getNotificationDetail(userId: string, notificationId: string) {
    const item = await this.requireOwnedNotification(userId, notificationId);
    const deliveries = await this.repo.listDeliveryAttempts(notificationId);
    return { notification: item, deliveries };
  }

  async markAsRead(userId: string, notificationId: string) {
    const item = await this.requireOwnedNotification(userId, notificationId);
    return this.repo.updateNotification(item.id, { readAt: item.readAt ?? new Date() });
  }

  async markAsUnread(userId: string, notificationId: string) {
    const item = await this.requireOwnedNotification(userId, notificationId);
    return this.repo.updateNotification(item.id, { readAt: null });
  }

  async markAllAsRead(userId: string) {
    const updatedCount = await this.repo.markAllAsRead(userId);
    return { updatedCount, unreadCount: 0 };
  }

  async archiveNotification(userId: string, notificationId: string) {
    const item = await this.requireOwnedNotification(userId, notificationId);
    return this.repo.updateNotification(item.id, { archivedAt: new Date() });
  }

  async getPreferences(userId: string) {
    const preferences = await this.repo.listPreferences(userId);
    return { preferences };
  }

  async updatePreferences(userId: string, dto: UpdateNotificationPreferencesDto) {
    // Critical security notifications cannot be silently disabled
    for (const item of dto.preferences) {
      if (item.notificationCategory === 'SECURITY' && item.enabled === false) {
        throw new BadRequestException(
          'Security notifications are mandatory and cannot be disabled',
        );
      }
    }
    const preferences = await this.repo.upsertPreferences(userId, dto.preferences);
    return { preferences };
  }

  async registerDevice(userId: string, dto: RegisterDeviceTokenDto) {
    const record = await this.repo.upsertDeviceToken({
      userId,
      deviceId: dto.deviceId,
      platform: dto.platform,
      pushProvider: dto.pushProvider ?? 'FCM',
      deviceToken: dto.deviceToken,
    });
    // Never expose raw deviceToken in API responses
    return {
      id: record.id,
      deviceId: record.deviceId,
      platform: record.platform,
      pushProvider: record.pushProvider,
      tokenStatus: record.tokenStatus,
      updatedAt: record.updatedAt,
    };
  }

  async removeDevice(userId: string, deviceRecordId: string) {
    const record = await this.repo.findDeviceTokenById(deviceRecordId);
    if (!record) {
      throw new NotFoundException('Device registration not found');
    }
    if (record.userId !== userId) {
      throw new ForbiddenException('Cannot remove another user’s device');
    }
    await this.repo.deleteDeviceToken(deviceRecordId);
    return { deleted: true };
  }

  /**
   * Shared notification orchestration with idempotency, preference evaluation,
   * retry & dead-letter tracking, and invalid device token deactivation.
   */
  async dispatchNotification(input: {
    recipientUserId: string;
    idempotencyKey?: string;
    notificationType: string;
    category: NotificationCategory;
    title: string;
    message: string;
    sourceModule: string;
    sourceRecordId?: string | null;
    priority?: NotificationPriority;
    deepLinkType?: string | null;
    deepLinkReference?: string | null;
    sendPush?: boolean;
    sendEmail?: boolean;
  }) {
    if (input.idempotencyKey) {
      const existing = await this.repo.findByIdempotencyKey(input.idempotencyKey);
      if (existing) {
        return { notification: existing, deduplicated: true };
      }
    }

    const recipient = await this.identityRepo.findUserById(input.recipientUserId);
    if (!recipient) {
      throw new NotFoundException('Notification recipient not found');
    }

    const notification = await this.repo.createNotification({
      recipientUserId: input.recipientUserId,
      idempotencyKey: input.idempotencyKey ?? null,
      notificationType: input.notificationType,
      category: input.category,
      title: input.title,
      message: input.message,
      sourceModule: input.sourceModule,
      sourceRecordId: input.sourceRecordId ?? null,
      priority: input.priority ?? 'MEDIUM',
      deepLinkType: input.deepLinkType ?? null,
      deepLinkReference: input.deepLinkReference ?? null,
      expiresAt: null,
    });

    await this.repo.createDeliveryAttempt({
      notificationId: notification.id,
      deliveryChannel: 'IN_APP',
      providerName: 'IN_APP_INBOX',
      deliveryStatus: 'DELIVERED',
      providerMessageId: notification.id,
      attemptNumber: 1,
      deliveredAt: new Date(),
      failureReason: null,
    });

    const prefs = await this.repo.listPreferences(input.recipientUserId);
    const isChannelEnabled = (channel: 'PUSH' | 'EMAIL') => {
      if (input.category === 'SECURITY') return true;
      const pref = prefs.find(
        (p) => p.notificationCategory === input.category && p.channel === channel,
      );
      return pref ? pref.enabled : true;
    };

    if (input.sendPush !== false && isChannelEnabled('PUSH')) {
      const tokens = await this.repo.listActiveDeviceTokens(input.recipientUserId);
      // Lock-screen safe generic preview
      const previewBody =
        input.category === 'SECURITY'
          ? 'New security alert on your account. Open the app to review.'
          : input.title;
      for (const token of tokens) {
        await this.deliverPushWithRetry(notification.id, token.id, token.deviceToken, token.platform, input.title, previewBody, input.deepLinkType, input.deepLinkReference);
      }
    }

    if (input.sendEmail && recipient.email && isChannelEnabled('EMAIL')) {
      const emailRes = await this.emailProvider.sendEmail({
        toEmail: recipient.email,
        subject: input.title,
        bodyText: input.message,
      });
      await this.repo.createDeliveryAttempt({
        notificationId: notification.id,
        deliveryChannel: 'EMAIL',
        providerName: this.emailProvider.providerName,
        deliveryStatus: emailRes.success ? 'SENT' : 'FAILED',
        providerMessageId: emailRes.providerMessageId ?? null,
        attemptNumber: 1,
        deliveredAt: emailRes.success ? new Date() : null,
        failureReason: emailRes.error ?? null,
      });
    }

    return { notification, deduplicated: false };
  }

  // --- Announcements ---

  async createAnnouncement(actorUserId: string, dto: CreateAnnouncementDto) {
    return this.repo.createAnnouncement({
      title: dto.title.trim(),
      message: dto.message.trim(),
      category: dto.category ?? 'INSTITUTION',
      priority: dto.priority ?? 'MEDIUM',
      createdBy: actorUserId,
      targetType: dto.targetType,
      academicContextId: dto.academicContextId ?? null,
      courseId: dto.courseId ?? null,
      academicGroupId: dto.academicGroupId ?? null,
      publishAt: null,
      expiresAt: dto.expiresAt ? new Date(dto.expiresAt) : null,
      publicationStatus: 'DRAFT',
    });
  }

  async updateAnnouncement(id: string, dto: UpdateAnnouncementDto) {
    const existing = await this.repo.findAnnouncementById(id);
    if (!existing) throw new NotFoundException('Announcement not found');
    return this.repo.updateAnnouncement(id, {
      ...(dto.title !== undefined ? { title: dto.title.trim() } : {}),
      ...(dto.message !== undefined ? { message: dto.message.trim() } : {}),
      ...(dto.priority !== undefined ? { priority: dto.priority } : {}),
      ...(dto.expiresAt !== undefined ? { expiresAt: new Date(dto.expiresAt) } : {}),
    });
  }

  async publishAnnouncement(id: string) {
    const existing = await this.repo.findAnnouncementById(id);
    if (!existing) throw new NotFoundException('Announcement not found');
    if (existing.publicationStatus === 'CANCELLED') {
      throw new BadRequestException('Cancelled announcements cannot be published');
    }
    return this.repo.updateAnnouncement(id, {
      publicationStatus: 'PUBLISHED',
      publishAt: new Date(),
    });
  }

  async cancelAnnouncement(id: string) {
    const existing = await this.repo.findAnnouncementById(id);
    if (!existing) throw new NotFoundException('Announcement not found');
    return this.repo.updateAnnouncement(id, { publicationStatus: 'CANCELLED' });
  }

  async listAdminAnnouncements() {
    const announcements = await this.repo.listAnnouncements();
    return { announcements };
  }

  async listStudentAnnouncements(studentId: string) {
    const published = await this.repo.listAnnouncements({ status: 'PUBLISHED' });
    const now = Date.now();
    const enrolments = await this.enrolmentRepo.listEnrolmentsByStudent(studentId);
    const courseEnrolments = await this.enrolmentRepo.listCourseEnrolmentsByStudent(studentId);
    const groups = await this.groupsRepo.listGroupsForStudent(studentId);

    const eligible = published.filter((a) => {
      if (a.expiresAt && a.expiresAt.getTime() < now) return false;
      if (a.targetType === 'ALL_STUDENTS') return true;
      if (a.targetType === 'COURSE' && a.courseId) {
        return courseEnrolments.some((c) => c.courseId === a.courseId && c.status === 'ACTIVE');
      }
      if (a.targetType === 'ACADEMIC_GROUP' && a.academicGroupId) {
        return groups.some((g) => g.id === a.academicGroupId);
      }
      if (a.targetType === 'ACADEMIC_CONTEXT' && a.academicContextId) {
        return enrolments.some((e) => e.id === a.academicContextId && e.status === 'ACTIVE');
      }
      if (a.targetType === 'INSTITUTION' && a.academicContextId) {
        return enrolments.some(
          (e) => e.institutionId === a.academicContextId && e.status === 'ACTIVE',
        );
      }
      return false;
    });

    return { announcements: eligible };
  }

  async getStudentAnnouncementDetail(studentId: string, announcementId: string) {
    const { announcements } = await this.listStudentAnnouncements(studentId);
    const match = announcements.find((a) => a.id === announcementId);
    if (!match) {
      throw new ForbiddenException('Announcement is not accessible or has expired');
    }
    return { announcement: match };
  }

  private async deliverPushWithRetry(
    notificationId: string,
    tokenRecordId: string,
    deviceToken: string,
    platform: 'ANDROID' | 'IOS' | 'WEB',
    title: string,
    previewBody: string,
    deepLinkType?: string | null,
    deepLinkReference?: string | null,
  ) {
    const maxAttempts = 3;
    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const res = await this.pushProvider.sendPush({
        deviceToken,
        platform,
        title,
        previewBody,
        deepLinkType,
        deepLinkReference,
      });
      if (res.success) {
        await this.repo.createDeliveryAttempt({
          notificationId,
          deliveryChannel: 'PUSH',
          providerName: this.pushProvider.providerName,
          deliveryStatus: 'SENT',
          providerMessageId: res.providerMessageId ?? null,
          attemptNumber: attempt,
          deliveredAt: new Date(),
          failureReason: null,
        });
        return;
      }
      if (res.invalidToken) {
        await this.repo.updateDeviceTokenStatus(tokenRecordId, 'INVALID');
        await this.repo.createDeliveryAttempt({
          notificationId,
          deliveryChannel: 'PUSH',
          providerName: this.pushProvider.providerName,
          deliveryStatus: 'FAILED',
          providerMessageId: null,
          attemptNumber: attempt,
          deliveredAt: null,
          failureReason: res.error ?? 'Invalid token',
        });
        return;
      }
      const isFinal = attempt === maxAttempts;
      await this.repo.createDeliveryAttempt({
        notificationId,
        deliveryChannel: 'PUSH',
        providerName: this.pushProvider.providerName,
        deliveryStatus: isFinal ? 'DEAD_LETTER' : 'FAILED',
        providerMessageId: null,
        attemptNumber: attempt,
        deliveredAt: null,
        failureReason: res.error ?? 'Delivery failed',
      });
    }
  }

  private async requireOwnedNotification(userId: string, notificationId: string) {
    const item = await this.repo.findNotificationById(notificationId);
    if (!item) {
      throw new NotFoundException('Notification not found');
    }
    if (item.recipientUserId !== userId) {
      throw new ForbiddenException('Cannot access another user’s notification');
    }
    return item;
  }
}
