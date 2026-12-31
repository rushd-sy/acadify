import { Injectable } from '@nestjs/common';
import { Prisma, Reminder as PrismaReminder } from '@prisma/client';
import { ReminderKind, ReminderStatus } from '../domain/reminder.constants';
import { ReminderDomain } from '../domain/reminder.domain';
import { InvalidReminderDataError } from '../domain/reminder.errors';

@Injectable()
export class ReminderMapper {
  toDomain(record: PrismaReminder): ReminderDomain {
    if (!Object.values(ReminderKind).includes(record.kind as ReminderKind)) {
      throw new InvalidReminderDataError(
        `Persisted reminder kind is invalid: ${String(record.kind)}.`,
      );
    }

    if (
      !Object.values(ReminderStatus).includes(record.status as ReminderStatus)
    ) {
      throw new InvalidReminderDataError(
        `Persisted reminder status is invalid: ${String(record.status)}.`,
      );
    }

    return ReminderDomain.fromPersistence({
      id: record.id,
      type: record.type,
      kind: record.kind as ReminderKind,
      status: record.status as ReminderStatus,
      scheduledAt: record.scheduledAt,
      payload: this.toPayloadRecord(record.payload),
      attemptCount: record.attemptCount,
      processingStartedAt: record.processingStartedAt,
      executedAt: record.executedAt,
      error: record.error,
      createdBy: record.createdBy,
      createdAt: record.createdAt,
      updatedBy: record.updatedBy ?? undefined,
      updatedAt: record.updatedAt ?? undefined,
      archivedAt: record.archivedAt ?? undefined,
    });
  }

  toPrismaPayload(
    payload: Record<string, unknown> | null,
  ): Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput {
    return payload === null
      ? Prisma.DbNull
      : (payload as Prisma.InputJsonValue);
  }

  private toPayloadRecord(
    value: Prisma.JsonValue,
  ): Record<string, unknown> | null {
    if (value === null) {
      return null;
    }
    if (typeof value === 'object' && !Array.isArray(value)) {
      return value;
    }
    throw new InvalidReminderDataError(
      'Persisted reminder payload must be a JSON object or null.',
    );
  }
}
