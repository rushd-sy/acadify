import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  REMINDER_SCHEDULER_DEFAULTS,
  ReminderKind,
  ReminderStatus,
} from '../domain/reminder.constants';
import { ReminderDomain } from '../domain/reminder.domain';
import { InvalidReminderDataError } from '../domain/reminder.errors';
import { ReminderMapper } from '../mappers/reminder.mapper';

export interface ReminderFindManyFilter {
  type?: string;
  kind?: ReminderKind;
  status?: ReminderStatus;
}

@Injectable()
export class ReminderRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mapper: ReminderMapper,
  ) {}

  async create(reminder: ReminderDomain): Promise<ReminderDomain> {
    const created = await this.prisma.reminder.create({
      data: {
        type: reminder.type,
        kind: reminder.kind,
        status: reminder.status,
        scheduledAt: reminder.scheduledAt,
        payload: this.mapper.toPrismaPayload(reminder.payload),
        attemptCount: reminder.attemptCount,
        processingStartedAt: reminder.processingStartedAt,
        executedAt: reminder.executedAt,
        error: reminder.error,
        createdBy: reminder.createdBy,
      },
    });

    return this.mapper.toDomain(created);
  }

  async findById(id: number): Promise<ReminderDomain | null> {
    const record = await this.prisma.reminder.findFirst({
      where: {
        id,
        archivedAt: null,
      },
    });

    return record ? this.mapper.toDomain(record) : null;
  }

  async findMany(
    filter: ReminderFindManyFilter = {},
  ): Promise<ReminderDomain[]> {
    const where: Prisma.ReminderWhereInput = {
      archivedAt: null,
      ...(filter.type !== undefined ? { type: filter.type.trim() } : {}),
      ...(filter.kind !== undefined ? { kind: filter.kind } : {}),
      ...(filter.status !== undefined ? { status: filter.status } : {}),
    };

    const records = await this.prisma.reminder.findMany({
      where,
      orderBy: [{ scheduledAt: 'asc' }, { id: 'asc' }],
    });

    return records.map((record) => this.mapper.toDomain(record));
  }

  async claimDueOneTimeReminders(
    asOf: Date,
    limit: number,
    updatedBy: number,
    processingTimeoutMs: number = REMINDER_SCHEDULER_DEFAULTS.PROCESSING_TIMEOUT_MS,
    maxAttempts: number = REMINDER_SCHEDULER_DEFAULTS.MAX_ATTEMPTS,
  ): Promise<ReminderDomain[]> {
    if (!(asOf instanceof Date) || Number.isNaN(asOf.getTime())) {
      throw new InvalidReminderDataError('asOf must be a valid Date instance.');
    }
    if (!Number.isInteger(limit) || limit <= 0) {
      throw new InvalidReminderDataError(
        'Claim limit must be a positive integer.',
      );
    }
    if (
      !Number.isSafeInteger(processingTimeoutMs) ||
      processingTimeoutMs <= 0
    ) {
      throw new InvalidReminderDataError(
        'processingTimeoutMs must be a positive integer.',
      );
    }
    if (!Number.isSafeInteger(maxAttempts) || maxAttempts <= 0) {
      throw new InvalidReminderDataError(
        'maxAttempts must be a positive integer.',
      );
    }

    const staleBefore = new Date(asOf.getTime() - processingTimeoutMs);

    await this.prisma.reminder.updateMany({
      where: {
        archivedAt: null,
        kind: ReminderKind.ONE_TIME,
        status: ReminderStatus.PROCESSING,
        processingStartedAt: { lte: staleBefore },
        attemptCount: { gte: maxAttempts },
      },
      data: {
        status: ReminderStatus.FAILED,
        executedAt: asOf,
        error: 'Reminder execution timed out after maximum attempts.',
        updatedBy,
      },
    });

    const claimableWhere: Prisma.ReminderWhereInput = {
      archivedAt: null,
      kind: ReminderKind.ONE_TIME,
      OR: [
        {
          status: ReminderStatus.PENDING,
          scheduledAt: { lte: asOf },
        },
        {
          status: ReminderStatus.PROCESSING,
          processingStartedAt: { lte: staleBefore },
          attemptCount: { lt: maxAttempts },
        },
      ],
    };

    const candidates = await this.prisma.reminder.findMany({
      where: claimableWhere,
      orderBy: [{ scheduledAt: 'asc' }, { id: 'asc' }],
      take: limit,
    });

    const claimed: ReminderDomain[] = [];

    for (const candidate of candidates) {
      const result = await this.prisma.reminder.updateMany({
        where: {
          id: candidate.id,
          ...claimableWhere,
        },
        data: {
          status: ReminderStatus.PROCESSING,
          processingStartedAt: asOf,
          attemptCount: { increment: 1 },
          updatedBy,
        },
      });

      if (result.count === 0) {
        continue;
      }

      const updatedRecord = await this.prisma.reminder.findFirst({
        where: {
          id: candidate.id,
          archivedAt: null,
        },
      });

      if (updatedRecord) {
        claimed.push(this.mapper.toDomain(updatedRecord));
      }
    }

    return claimed;
  }

  async markForRetry(
    id: number,
    errorMessage: string,
    updatedBy: number,
  ): Promise<ReminderDomain | null> {
    const normalizedError = ReminderDomain.normalizeError(errorMessage);
    return this.transitionProcessingStatus(id, {
      status: ReminderStatus.PENDING,
      processingStartedAt: null,
      executedAt: null,
      error: normalizedError,
      updatedBy,
    });
  }

  async markCompleted(
    id: number,
    updatedBy: number,
    executedAt: Date = new Date(),
  ): Promise<ReminderDomain | null> {
    return this.transitionProcessingStatus(id, {
      status: ReminderStatus.COMPLETED,
      executedAt,
      error: null,
      updatedBy,
    });
  }

  async markFailed(
    id: number,
    errorMessage: string,
    updatedBy: number,
    executedAt: Date = new Date(),
  ): Promise<ReminderDomain | null> {
    const normalizedError = ReminderDomain.normalizeError(errorMessage);
    return this.transitionProcessingStatus(id, {
      status: ReminderStatus.FAILED,
      executedAt,
      error: normalizedError,
      updatedBy,
    });
  }

  private async transitionProcessingStatus(
    id: number,
    data: Prisma.ReminderUpdateManyMutationInput,
  ): Promise<ReminderDomain | null> {
    const result = await this.prisma.reminder.updateMany({
      where: {
        id,
        archivedAt: null,
        status: ReminderStatus.PROCESSING,
      },
      data,
    });

    if (result.count === 0) {
      return null;
    }

    const record = await this.prisma.reminder.findFirst({
      where: {
        id,
        archivedAt: null,
      },
    });

    return record ? this.mapper.toDomain(record) : null;
  }

  async archive(
    id: number,
    updatedBy: number,
    archivedAt: Date = new Date(),
  ): Promise<ReminderDomain | null> {
    const result = await this.prisma.reminder.updateMany({
      where: {
        id,
        archivedAt: null,
      },
      data: {
        archivedAt,
        updatedBy,
      },
    });

    if (result.count === 0) {
      return null;
    }

    const record = await this.prisma.reminder.findUnique({
      where: { id },
    });

    return record ? this.mapper.toDomain(record) : null;
  }
}
