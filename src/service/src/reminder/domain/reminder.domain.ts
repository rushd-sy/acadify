import { TraceableDomain } from '../../utils/traceable.domain';
import {
  REMINDER_SCHEDULER_LIMITS,
  ReminderKind,
  ReminderStatus,
} from './reminder.constants';
import { InvalidReminderDataError } from './reminder.errors';

export interface ReminderProps {
  id: number;
  type: string;
  kind: ReminderKind;
  status: ReminderStatus;
  scheduledAt: Date;
  payload: Record<string, unknown> | null;
  attemptCount: number;
  processingStartedAt: Date | null;
  executedAt: Date | null;
  error: string | null;
  createdBy: number;
  createdAt: Date;
  updatedBy?: number;
  updatedAt?: Date;
  archivedAt?: Date;
}

export interface CreateReminderProps {
  type: string;
  kind?: ReminderKind;
  scheduledAt: Date;
  payload?: Record<string, unknown> | null;
}

export type CreateOneTimeReminderProps = Omit<CreateReminderProps, 'kind'>;

export class ReminderDomain extends TraceableDomain {
  id: number;
  type: string;
  kind: ReminderKind;
  status: ReminderStatus;
  scheduledAt: Date;
  payload: Record<string, unknown> | null;
  attemptCount: number;
  processingStartedAt: Date | null;
  executedAt: Date | null;
  error: string | null;

  private constructor(input: ReminderProps) {
    super(input);
    this.id = input.id;
    this.type = input.type;
    this.kind = input.kind;
    this.status = input.status;
    this.scheduledAt = new Date(input.scheduledAt.getTime());
    this.payload = input.payload;
    this.attemptCount = input.attemptCount;
    this.processingStartedAt = input.processingStartedAt
      ? new Date(input.processingStartedAt.getTime())
      : null;
    this.executedAt = input.executedAt
      ? new Date(input.executedAt.getTime())
      : null;
    this.error = input.error;
  }

  static create(input: CreateReminderProps, createdBy: number): ReminderDomain {
    if (!Number.isInteger(createdBy) || createdBy <= 0) {
      throw new InvalidReminderDataError(
        'Creator userId (createdBy) must be a positive integer.',
      );
    }

    const type = ReminderDomain.normalizeType(input.type);
    const kind = input.kind ?? ReminderKind.ONE_TIME;

    if (!Object.values(ReminderKind).includes(kind)) {
      throw new InvalidReminderDataError(
        `Invalid reminder kind: ${String(kind)}.`,
      );
    }

    if (
      !(input.scheduledAt instanceof Date) ||
      Number.isNaN(input.scheduledAt.getTime())
    ) {
      throw new InvalidReminderDataError(
        'scheduledAt must be a valid Date instance.',
      );
    }

    const payload = ReminderDomain.normalizePayload(input.payload);

    return new ReminderDomain({
      id: -1,
      type,
      kind,
      status: ReminderStatus.PENDING,
      scheduledAt: input.scheduledAt,
      payload,
      attemptCount: 0,
      processingStartedAt: null,
      executedAt: null,
      error: null,
      createdBy,
      createdAt: new Date(),
    });
  }

  static createOneTime(
    input: CreateOneTimeReminderProps,
    createdBy: number,
  ): ReminderDomain {
    return ReminderDomain.create(
      {
        ...input,
        kind: ReminderKind.ONE_TIME,
      },
      createdBy,
    );
  }

  static fromPersistence(input: ReminderProps): ReminderDomain {
    if (!Object.values(ReminderStatus).includes(input.status)) {
      throw new InvalidReminderDataError(
        `Invalid reminder status: ${String(input.status)}.`,
      );
    }
    if (!Number.isSafeInteger(input.attemptCount) || input.attemptCount < 0) {
      throw new InvalidReminderDataError(
        `Invalid reminder attemptCount: ${String(input.attemptCount)}.`,
      );
    }
    return new ReminderDomain(input);
  }

  isOneTime(): boolean {
    return this.kind === ReminderKind.ONE_TIME;
  }

  isPending(): boolean {
    return this.status === ReminderStatus.PENDING;
  }

  isDue(asOf: Date = new Date()): boolean {
    return (
      !this.archivedAt &&
      this.status === ReminderStatus.PENDING &&
      this.scheduledAt.getTime() <= asOf.getTime()
    );
  }

  static normalizeError(message: string): string {
    const trimmed = typeof message === 'string' ? message.trim() : '';
    const normalized = trimmed || 'Unknown reminder execution error.';
    if (normalized.length <= REMINDER_SCHEDULER_LIMITS.MAX_ERROR_LENGTH) {
      return normalized;
    }
    return normalized.slice(0, REMINDER_SCHEDULER_LIMITS.MAX_ERROR_LENGTH);
  }

  static normalizeType(value: string): string {
    if (typeof value !== 'string') {
      throw new InvalidReminderDataError('Reminder type must be a string.');
    }
    const trimmed = value.trim();
    if (!trimmed) {
      throw new InvalidReminderDataError(
        'Reminder type cannot be empty or whitespace.',
      );
    }
    return trimmed;
  }

  private static normalizePayload(
    value: Record<string, unknown> | null | undefined,
  ): Record<string, unknown> | null {
    if (value === null || value === undefined) {
      return null;
    }
    if (typeof value !== 'object' || Array.isArray(value)) {
      throw new InvalidReminderDataError(
        'Reminder payload must be a plain object or null.',
      );
    }
    return value;
  }
}
