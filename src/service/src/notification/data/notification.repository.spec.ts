import 'reflect-metadata';
import { Prisma } from '@prisma/client';
import { NotificationType, TelegramDeliveryStatus } from 'dtos';
import type { PrismaService } from '../../prisma/prisma.service';
import { NotificationDomain } from '../domain/notification.domain';
import { NotificationRecipientNotFoundError } from '../domain/notification.errors';
import { NotificationMapper } from '../mappers/notification.mapper';
import { NotificationRepository } from './notification.repository';

describe('NotificationRepository.createOrFindByUserIdAndEventKey', () => {
  const now = new Date('2026-12-26T10:00:00.000Z');

  function createHarness() {
    const prismaMocks = {
      user: {
        findFirst: jest.fn(),
      },
      notification: {
        create: jest.fn(),
        findUnique: jest.fn(),
      },
    };

    const mapper = new NotificationMapper();
    const repository = new NotificationRepository(
      prismaMocks as unknown as PrismaService,
      mapper,
    );

    return { prismaMocks, repository };
  }

  function createDomainNotification() {
    return NotificationDomain.create(
      {
        userId: 10,
        type: NotificationType.EXAM_UPDATED,
        title: 'Exam updated',
        message: 'Exam "Midterm" has been updated (date).',
        eventKey: 'exam.updated:evt-1',
        metadata: { examId: 5 },
        telegramStatus: TelegramDeliveryStatus.PENDING,
      },
      1,
    );
  }

  it('creates and returns notification with created=true when no duplicate exists', async () => {
    const { prismaMocks, repository } = createHarness();
    const domain = createDomainNotification();

    prismaMocks.user.findFirst.mockResolvedValue({ id: 10 });
    prismaMocks.notification.create.mockResolvedValue({
      id: 42,
      userId: 10,
      type: NotificationType.EXAM_UPDATED,
      title: domain.title,
      message: domain.message,
      eventKey: domain.eventKey,
      metadata: { examId: 5 },
      isRead: false,
      readAt: null,
      telegramStatus: TelegramDeliveryStatus.PENDING,
      telegramSentAt: null,
      telegramError: null,
      createdBy: 1,
      createdAt: now,
      updatedBy: null,
      updatedAt: null,
      archivedAt: null,
    });

    const result = await repository.createOrFindByUserIdAndEventKey(domain);

    expect(result.created).toBe(true);
    expect(result.notification.id).toBe(42);
    expect(result.notification.telegramStatus).toBe(
      TelegramDeliveryStatus.PENDING,
    );
    expect(prismaMocks.notification.findUnique).not.toHaveBeenCalled();
  });

  it('returns existing notification with created=false when P2002 duplicate constraint fires', async () => {
    const { prismaMocks, repository } = createHarness();
    const domain = createDomainNotification();

    prismaMocks.user.findFirst.mockResolvedValue({ id: 10 });
    prismaMocks.notification.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
        code: 'P2002',
        clientVersion: '6.19.3',
      }),
    );
    prismaMocks.notification.findUnique.mockResolvedValue({
      id: 42,
      userId: 10,
      type: NotificationType.EXAM_UPDATED,
      title: domain.title,
      message: domain.message,
      eventKey: domain.eventKey,
      metadata: { examId: 5 },
      isRead: false,
      readAt: null,
      telegramStatus: TelegramDeliveryStatus.PENDING,
      telegramSentAt: null,
      telegramError: null,
      createdBy: 1,
      createdAt: now,
      updatedBy: null,
      updatedAt: null,
      archivedAt: null,
    });

    const result = await repository.createOrFindByUserIdAndEventKey(domain);

    expect(result.created).toBe(false);
    expect(result.notification.id).toBe(42);
    expect(prismaMocks.notification.findUnique).toHaveBeenCalledWith({
      where: {
        userId_eventKey: {
          userId: 10,
          eventKey: 'exam.updated:evt-1',
        },
      },
    });
  });

  it('propagates NotificationRecipientNotFoundError when recipient user is missing or archived', async () => {
    const { prismaMocks, repository } = createHarness();
    const domain = createDomainNotification();

    prismaMocks.user.findFirst.mockResolvedValue(null);

    await expect(
      repository.createOrFindByUserIdAndEventKey(domain),
    ).rejects.toThrow(NotificationRecipientNotFoundError);
  });
});
