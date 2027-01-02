import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NotificationType, TelegramDeliveryStatus } from 'dtos';
import type {
  CreateOrFindNotificationResult,
  NotificationRepository,
} from '../data/notification.repository';
import type { TelegramConnectionRepository } from '../data/telegram-connection.repository';
import { NotificationDomain } from '../domain/notification.domain';
import { NotificationRecipientNotFoundError } from '../domain/notification.errors';
import { TelegramConnectionDomain } from '../domain/telegram-connection.domain';
import { NOTIFICATION_EVENT_TYPES } from '../events/notification-event.constants';
import type { NotificationDomainEvent } from '../events/notification-event.types';
import { NotificationEventProcessor } from './notification-event.processor';
import type { NotificationRecipientResolver } from './notification-recipient.resolver';
import type { NotificationTemplateBuilder } from './notification-template.builder';

describe('NotificationEventProcessor', () => {
  const now = new Date('2026-12-26T10:00:00.000Z');

  function createHarness() {
    const resolveRecipientUserIds = jest.fn<
      Promise<number[]>,
      [NotificationDomainEvent]
    >();
    const buildTemplate = jest.fn();
    const createOrFindByUserIdAndEventKey = jest.fn<
      Promise<CreateOrFindNotificationResult>,
      [NotificationDomain]
    >();
    const updateTelegramDeliveryStatus = jest.fn();
    const findEnabledByUserIds = jest.fn<
      Promise<TelegramConnectionDomain[]>,
      [number[]]
    >();

    const processor = new NotificationEventProcessor(
      {
        resolveRecipientUserIds,
      } as unknown as NotificationRecipientResolver,
      {
        build: buildTemplate,
      } as unknown as NotificationTemplateBuilder,
      {
        createOrFindByUserIdAndEventKey,
        updateTelegramDeliveryStatus,
      } as unknown as NotificationRepository,
      {
        findEnabledByUserIds,
      } as unknown as TelegramConnectionRepository,
    );

    return {
      processor,
      resolveRecipientUserIds,
      buildTemplate,
      createOrFindByUserIdAndEventKey,
      updateTelegramDeliveryStatus,
      findEnabledByUserIds,
    };
  }

  function makeEvent(): NotificationDomainEvent<
    typeof NOTIFICATION_EVENT_TYPES.EXAM_UPDATED
  > {
    return {
      eventId: 'evt-123',
      eventType: NOTIFICATION_EVENT_TYPES.EXAM_UPDATED,
      occurredAt: now.toISOString(),
      payload: {
        examId: 5,
        examTitle: 'Midterm Math',
        examDate: now.toISOString(),
        curriculumId: 3,
        minScore: 0,
        maxScore: 100,
        changedFields: ['date'],
        actorUserId: 1,
      },
    };
  }

  function makeSavedNotification(
    id: number,
    userId: number,
    telegramStatus: TelegramDeliveryStatus,
  ): NotificationDomain {
    return NotificationDomain.fromPersistence({
      id,
      userId,
      type: NotificationType.EXAM_UPDATED,
      title: 'Exam updated',
      message: 'Exam "Midterm Math" has been updated (date).',
      eventKey: 'exam.updated:evt-123',
      metadata: { examId: 5 },
      isRead: false,
      readAt: null,
      telegramStatus,
      telegramSentAt:
        telegramStatus === TelegramDeliveryStatus.SENT ? now : null,
      telegramError: null,
      createdBy: 1,
      createdAt: now,
    });
  }

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('returns early with zero work when no recipients are resolved', async () => {
    const {
      processor,
      resolveRecipientUserIds,
      buildTemplate,
      findEnabledByUserIds,
    } = createHarness();
    resolveRecipientUserIds.mockResolvedValue([]);

    const result = await processor.process(makeEvent());

    expect(result).toEqual({
      eventId: 'evt-123',
      eventType: NOTIFICATION_EVENT_TYPES.EXAM_UPDATED,
      eventKey: 'exam.updated:evt-123',
      recipientCount: 0,
      createdCount: 0,
      duplicateCount: 0,
      outstandingTelegramJobs: [],
    });
    expect(buildTemplate).not.toHaveBeenCalled();
    expect(findEnabledByUserIds).not.toHaveBeenCalled();
  });

  it('stores notifications with PENDING for Telegram-eligible users and SKIPPED for others', async () => {
    const {
      processor,
      resolveRecipientUserIds,
      buildTemplate,
      findEnabledByUserIds,
      createOrFindByUserIdAndEventKey,
    } = createHarness();

    resolveRecipientUserIds.mockResolvedValue([10, 20]);
    buildTemplate.mockResolvedValue({
      type: NotificationType.EXAM_UPDATED,
      title: 'Exam updated',
      message: 'Exam "Midterm Math" has been updated (date).',
      metadata: { examId: 5 },
    });
    findEnabledByUserIds.mockResolvedValue([
      TelegramConnectionDomain.fromPersistence({
        id: 1,
        userId: 10,
        telegramUserId: 'tg-10',
        telegramChatId: 'chat-10',
        telegramUsername: 'student10',
        telegramFirstName: 'Ali',
        isEnabled: true,
        createdBy: 10,
        createdAt: now,
      }),
    ]);

    createOrFindByUserIdAndEventKey
      .mockResolvedValueOnce({
        notification: makeSavedNotification(
          100,
          10,
          TelegramDeliveryStatus.PENDING,
        ),
        created: true,
      })
      .mockResolvedValueOnce({
        notification: makeSavedNotification(
          101,
          20,
          TelegramDeliveryStatus.SKIPPED,
        ),
        created: true,
      });

    const result = await processor.process(makeEvent());

    expect(result.recipientCount).toBe(2);
    expect(result.createdCount).toBe(2);
    expect(result.duplicateCount).toBe(0);
    expect(result.outstandingTelegramJobs).toEqual([
      {
        notificationId: 100,
        userId: 10,
        telegramChatId: 'chat-10',
        type: NotificationType.EXAM_UPDATED,
        title: 'Exam updated',
        message: 'Exam "Midterm Math" has been updated (date).',
        eventId: 'evt-123',
        eventType: NOTIFICATION_EVENT_TYPES.EXAM_UPDATED,
        eventKey: 'exam.updated:evt-123',
      },
    ]);

    const firstCallArg = createOrFindByUserIdAndEventKey.mock.calls[0][0];
    const secondCallArg = createOrFindByUserIdAndEventKey.mock.calls[1][0];
    expect(firstCallArg.telegramStatus).toBe(TelegramDeliveryStatus.PENDING);
    expect(secondCallArg.telegramStatus).toBe(TelegramDeliveryStatus.SKIPPED);
  });

  it('preserves outstanding PENDING Telegram jobs during event reprocessing without re-queuing SENT ones', async () => {
    const {
      processor,
      resolveRecipientUserIds,
      buildTemplate,
      findEnabledByUserIds,
      createOrFindByUserIdAndEventKey,
    } = createHarness();

    resolveRecipientUserIds.mockResolvedValue([10, 20]);
    buildTemplate.mockResolvedValue({
      type: NotificationType.EXAM_UPDATED,
      title: 'Exam updated',
      message: 'Exam "Midterm Math" has been updated (date).',
      metadata: { examId: 5 },
    });
    findEnabledByUserIds.mockResolvedValue([
      TelegramConnectionDomain.fromPersistence({
        id: 1,
        userId: 10,
        telegramUserId: 'tg-10',
        telegramChatId: 'chat-10',
        telegramUsername: null,
        telegramFirstName: null,
        isEnabled: true,
        createdBy: 10,
        createdAt: now,
      }),
      TelegramConnectionDomain.fromPersistence({
        id: 2,
        userId: 20,
        telegramUserId: 'tg-20',
        telegramChatId: 'chat-20',
        telegramUsername: null,
        telegramFirstName: null,
        isEnabled: true,
        createdBy: 20,
        createdAt: now,
      }),
    ]);

    // User 10 already received Telegram (SENT); User 20 was persisted but job was not yet sent (PENDING)
    createOrFindByUserIdAndEventKey
      .mockResolvedValueOnce({
        notification: makeSavedNotification(
          100,
          10,
          TelegramDeliveryStatus.SENT,
        ),
        created: false,
      })
      .mockResolvedValueOnce({
        notification: makeSavedNotification(
          101,
          20,
          TelegramDeliveryStatus.PENDING,
        ),
        created: false,
      });

    const result = await processor.process(makeEvent());

    expect(result.createdCount).toBe(0);
    expect(result.duplicateCount).toBe(2);
    expect(result.outstandingTelegramJobs).toHaveLength(1);
    expect(result.outstandingTelegramJobs[0].notificationId).toBe(101);
    expect(result.outstandingTelegramJobs[0].telegramChatId).toBe('chat-20');
  });

  it('marks previously PENDING duplicate notification as SKIPPED if user disabled Telegram before reprocessing', async () => {
    const {
      processor,
      resolveRecipientUserIds,
      buildTemplate,
      findEnabledByUserIds,
      createOrFindByUserIdAndEventKey,
      updateTelegramDeliveryStatus,
    } = createHarness();

    resolveRecipientUserIds.mockResolvedValue([10]);
    buildTemplate.mockResolvedValue({
      type: NotificationType.EXAM_UPDATED,
      title: 'Exam updated',
      message: 'Exam "Midterm Math" has been updated (date).',
      metadata: { examId: 5 },
    });
    findEnabledByUserIds.mockResolvedValue([]);
    createOrFindByUserIdAndEventKey.mockResolvedValue({
      notification: makeSavedNotification(
        100,
        10,
        TelegramDeliveryStatus.PENDING,
      ),
      created: false,
    });

    const result = await processor.process(makeEvent());

    expect(result.outstandingTelegramJobs).toEqual([]);
    expect(updateTelegramDeliveryStatus).toHaveBeenCalledWith(
      100,
      TelegramDeliveryStatus.SKIPPED,
      1,
      { error: 'Telegram delivery disabled or disconnected' },
    );
  });

  it('skips a recipient that disappeared mid-flight without failing remaining recipients', async () => {
    const warnSpy = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const {
      processor,
      resolveRecipientUserIds,
      buildTemplate,
      findEnabledByUserIds,
      createOrFindByUserIdAndEventKey,
    } = createHarness();

    resolveRecipientUserIds.mockResolvedValue([10, 20]);
    buildTemplate.mockResolvedValue({
      type: NotificationType.EXAM_UPDATED,
      title: 'Exam updated',
      message: 'Exam "Midterm Math" has been updated (date).',
      metadata: { examId: 5 },
    });
    findEnabledByUserIds.mockResolvedValue([]);
    createOrFindByUserIdAndEventKey
      .mockRejectedValueOnce(new NotificationRecipientNotFoundError(10))
      .mockResolvedValueOnce({
        notification: makeSavedNotification(
          101,
          20,
          TelegramDeliveryStatus.SKIPPED,
        ),
        created: true,
      });

    const result = await processor.process(makeEvent());

    expect(result.createdCount).toBe(1);
    expect(warnSpy).toHaveBeenCalledWith(
      expect.stringContaining(
        'Skipping notification for unavailable recipient',
      ),
    );
  });
});
