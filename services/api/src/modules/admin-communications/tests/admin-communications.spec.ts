import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ROLES_KEY } from '../../../common/decorators/auth.decorators';
import { REQUIRED_PERMISSIONS_KEY } from '../../authorization/decorators/authorization.decorators';
import { AdminCommunicationsController } from '../admin-communications.controller';
import { AdminCommunicationsService } from '../admin-communications.service';

function makePrismaMock() {
  return {
    notification: {
      count: jest.fn().mockResolvedValue(0),
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
      groupBy: jest.fn().mockResolvedValue([]),
    },
    announcement: {
      count: jest.fn().mockResolvedValue(0),
      findMany: jest.fn().mockResolvedValue([]),
    },
  };
}

function makeMonitorMock() {
  return {
    stats: jest.fn().mockResolvedValue({
      days: 30,
      total: 10,
      read: 4,
      emailAvailable: false,
      delivery: [
        { channel: 'IN_APP', status: 'DELIVERED', count: 8 },
        { channel: 'EMAIL', status: 'FAILED', count: 2 },
      ],
      types: [],
    }),
    failures: jest.fn().mockResolvedValue({ days: 30, failedDeliveries: [], pendingClassNotices: [] }),
    retryEmail: jest.fn().mockResolvedValue(0),
  };
}

describe('AdminCommunicationsService & Controller', () => {
  it('enforces RBAC roles and communication.manage permission', () => {
    const roles = Reflect.getMetadata(ROLES_KEY, AdminCommunicationsController);
    const perms = Reflect.getMetadata(REQUIRED_PERMISSIONS_KEY, AdminCommunicationsController);
    expect(roles).toEqual(['SUPER_ADMIN', 'OPERATIONS_ADMIN', 'PLATFORM_ADMIN']);
    expect(perms).toEqual(['communication.manage']);
  });

  it('getSummary returns real counts and honest channel availability', async () => {
    const prisma = makePrismaMock();
    prisma.notification.count.mockResolvedValue(6);
    prisma.announcement.count.mockResolvedValueOnce(3).mockResolvedValueOnce(2);

    const service = new AdminCommunicationsService(prisma as never, makeMonitorMock() as never);
    const summary = await service.getSummary();

    expect(summary).toEqual({
      totalMessagesSent: 10,
      deliveredMessages: 8,
      failedMessages: 2,
      pendingMessages: 0,
      unreadNotifications: 6,
      activeAnnouncements: 3,
      scheduledMessages: 2,
      channelsAvailable: {
        inApp: true,
        email: false,
        sms: false,
        whatsapp: false,
      },
    });
  });

  it('validateTemplate rejects missing placeholders and strips HTML injection', () => {
    const service = new AdminCommunicationsService(makePrismaMock() as never, makeMonitorMock() as never);

    expect(() =>
      service.validateTemplate({
        templateKey: 'WELCOME',
        variables: { recipientName: 'Alice' },
      }),
    ).toThrow(BadRequestException);

    const rendered = service.validateTemplate({
      templateKey: 'WELCOME',
      variables: { recipientName: '<script>alert(1)</script>Alice', role: 'Student' },
    });
    expect(rendered.valid).toBe(true);
    expect(rendered.renderedSubject).toBe('Welcome to Online Global Education, alert(1)Alice');
    expect(rendered.renderedSubject).not.toContain('<script>');
  });

  it('getNotificationDetail throws NotFoundException when missing', async () => {
    const prisma = makePrismaMock();
    const service = new AdminCommunicationsService(prisma as never, makeMonitorMock() as never);
    await expect(service.getNotificationDetail('missing-id')).rejects.toThrow(NotFoundException);
  });

  it('retryFailedDeliveries delegates to NotificationMonitorService', async () => {
    const monitor = makeMonitorMock();
    monitor.retryEmail.mockResolvedValue(2);
    const service = new AdminCommunicationsService(makePrismaMock() as never, monitor as never);
    const res = await service.retryFailedDeliveries();
    expect(res).toEqual({ retried: 2 });
  });
});
