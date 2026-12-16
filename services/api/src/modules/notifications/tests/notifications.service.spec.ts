import { BadRequestException } from '@nestjs/common';
import { InMemoryGroupsRepository } from '../../academic/groups/tests/in-memory-groups.repository';
import { InMemoryEnrolmentRepository } from '../../enrolments/tests/in-memory-enrolment.repository';
import { InMemoryIdentityRepository } from '../../identity/tests/in-memory-identity.repository';
import {
  MockEmailNotificationAdapter,
  MockPushAdapter,
} from '../adapters/mock-notification-providers';
import { NotificationsService } from '../notifications.service';
import { InMemoryNotificationsRepository } from './in-memory-notifications.repository';

describe('EDU-023: NotificationsService Unit & Delivery Tests', () => {
  let service: NotificationsService;
  let repo: InMemoryNotificationsRepository;
  let studentAId: string;
  let studentBId: string;
  let adminId: string;

  beforeEach(async () => {
    repo = new InMemoryNotificationsRepository();
    const identityRepo = new InMemoryIdentityRepository();
    const enrolmentRepo = new InMemoryEnrolmentRepository();
    const groupsRepo = new InMemoryGroupsRepository();

    service = new NotificationsService(
      repo,
      new MockPushAdapter(),
      new MockEmailNotificationAdapter(),
      identityRepo,
      enrolmentRepo,
      groupsRepo,
    );

    const sA = await identityRepo.createUserWithRoles({
      email: 'stuA@example.com',
      normalizedEmail: 'stua@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['STUDENT'],
    });
    const sB = await identityRepo.createUserWithRoles({
      email: 'stuB@example.com',
      normalizedEmail: 'stub@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['STUDENT'],
    });
    const adm = await identityRepo.createUserWithRoles({
      email: 'admin@example.com',
      normalizedEmail: 'admin@example.com',
      mobileNumber: null,
      normalizedMobile: null,
      passwordHash: 'hash',
      roleCodes: ['PLATFORM_ADMIN'],
    });

    studentAId = sA.id;
    studentBId = sB.id;
    adminId = adm.id;
  });

  it('prevents duplicate notifications via idempotencyKey and isolates recipients', async () => {
    const first = await service.dispatchNotification({
      recipientUserId: studentAId,
      idempotencyKey: 'assign-due-101',
      notificationType: 'ASSIGNMENT_DUE',
      category: 'ASSIGNMENT',
      title: 'Algebra Homework Due',
      message: 'Submit before 8 PM',
      sourceModule: 'ASSIGNMENTS',
      sendEmail: true,
    });
    expect(first.deduplicated).toBe(false);

    const duplicate = await service.dispatchNotification({
      recipientUserId: studentAId,
      idempotencyKey: 'assign-due-101',
      notificationType: 'ASSIGNMENT_DUE',
      category: 'ASSIGNMENT',
      title: 'Algebra Homework Due',
      message: 'Submit before 8 PM',
      sourceModule: 'ASSIGNMENTS',
    });
    expect(duplicate.deduplicated).toBe(true);

    // Student B cannot read Student A's notification
    await expect(
      service.getNotificationDetail(studentBId, first.notification.id),
    ).rejects.toThrow('Notification not found');

    // Read/unread/markAll/archive
    expect((await service.getUnreadCount(studentAId)).unreadCount).toBe(1);
    await service.markAsRead(studentAId, first.notification.id);
    expect((await service.getUnreadCount(studentAId)).unreadCount).toBe(0);
    await service.markAsUnread(studentAId, first.notification.id);
    expect((await service.getUnreadCount(studentAId)).unreadCount).toBe(1);
    await service.markAllAsRead(studentAId);
    expect((await service.getUnreadCount(studentAId)).unreadCount).toBe(0);
  });

  it('handles push retry dead-lettering and invalid token deactivation without deleting in-app notification', async () => {
    const invalidDev = await service.registerDevice(studentAId, {
      deviceId: 'dev-invalid',
      platform: 'ANDROID',
      deviceToken: 'INVALID_TOKEN_123',
    });
    expect((invalidDev as { deviceToken?: string }).deviceToken).toBeUndefined();

    await service.registerDevice(studentAId, {
      deviceId: 'dev-timeout',
      platform: 'IOS',
      deviceToken: 'TIMEOUT_TOKEN_456',
    });

    const res = await service.dispatchNotification({
      recipientUserId: studentAId,
      notificationType: 'STUDY_REMINDER',
      category: 'STUDY_PLANNER',
      title: 'Study Session Starting',
      message: 'Time to revise',
      sourceModule: 'STUDY_PLANNER',
      sendPush: true,
    });

    // In-app notification remains intact
    const detail = await service.getNotificationDetail(studentAId, res.notification.id);
    expect(detail.notification.id).toBe(res.notification.id);
    // Invalid token marked INVALID
    const tokenRow = await repo.findDeviceTokenById(invalidDev.id);
    expect(tokenRow?.tokenStatus).toBe('INVALID');
    // Dead-letter recorded for exhausted retries
    expect(detail.deliveries.some((d) => d.deliveryStatus === 'DEAD_LETTER')).toBe(true);
  });

  it('prevents disabling SECURITY preferences and filters expired/targeted announcements', async () => {
    await expect(
      service.updatePreferences(studentAId, {
        preferences: [
          {
            notificationCategory: 'SECURITY',
            channel: 'EMAIL',
            enabled: false,
            timezone: 'UTC',
          },
        ],
      }),
    ).rejects.toThrow(BadRequestException);

    const activeAnn = await service.createAnnouncement(adminId, {
      title: 'Platform Upgrade',
      message: 'Scheduled Sunday',
      targetType: 'ALL_STUDENTS',
    });
    await service.publishAnnouncement(activeAnn.id);

    const expiredAnn = await service.createAnnouncement(adminId, {
      title: 'Old Notice',
      message: 'Expired',
      targetType: 'ALL_STUDENTS',
      expiresAt: '2020-01-01T00:00:00Z',
    });
    await service.publishAnnouncement(expiredAnn.id);

    const feed = await service.listStudentAnnouncements(studentAId);
    expect(feed.announcements).toHaveLength(1);
    expect(feed.announcements[0].id).toBe(activeAnn.id);
  });

  it('pages the inbox at 30 by default with one total and one unread count, for the caller only', async () => {
    const send = (recipientUserId: string, n: number) =>
      service.dispatchNotification({
        recipientUserId,
        idempotencyKey: `perf-${recipientUserId}-${n}`,
        notificationType: 'ASSIGNMENT_DUE',
        category: n % 2 ? 'ASSIGNMENT' : 'ACADEMIC',
        title: `Notice ${n}`,
        message: 'x',
        sourceModule: 'ASSIGNMENTS',
      });
    for (let n = 0; n < 45; n++) await send(studentAId, n);
    for (let n = 0; n < 3; n++) await send(studentBId, n);

    const first = await service.listInbox(studentAId, {});
    expect(first.limit).toBe(30);
    expect(first.notifications).toHaveLength(30);
    expect(first.total).toBe(45);
    expect(first.unreadCount).toBe(45);
    expect(first.notifications.every((n) => n.recipientUserId === studentAId)).toBe(true);

    const second = await service.listInbox(studentAId, { page: 2 });
    expect(second.notifications).toHaveLength(15);
    expect(new Set([...first.notifications, ...second.notifications].map((n) => n.id)).size).toBe(45);

    await service.markAsRead(studentAId, first.notifications[0].id);
    const odd = await service.listInbox(studentAId, { category: 'ASSIGNMENT' });
    expect(odd.total).toBe(22);
    // The unread count stays the whole inbox's unread count, not the filtered page's.
    expect(odd.unreadCount).toBe(44);
    expect((await service.listInbox(studentAId, { unreadOnly: true })).total).toBe(44);

    // Another student sees only their own.
    const other = await service.listInbox(studentBId, {});
    expect(other.total).toBe(3);
    expect(other.notifications.every((n) => n.recipientUserId === studentBId)).toBe(true);
  });
});