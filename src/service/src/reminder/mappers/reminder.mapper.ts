import { Injectable } from '@nestjs/common';
import { Prisma, Reminder as PrismaReminder } from '@prisma/client';
import { ReminderKind } from '../domain/reminder.constants';
import { ReminderDomain } from '../domain/reminder.domain';
import { InvalidReminderDataError } from '../domain/reminder.errors';

@Injectable()
export class ReminderMapper {
  toDomain(record: PrismaReminder): ReminderDomain {
    return ReminderDomain.fromPersistence({
      id: record.id,
      type: record.type,
      kind: record.kind as ReminderKind,
      scheduledAt: record.scheduledAt,
      payload: this.toPayloadRecord(record.payload),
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
