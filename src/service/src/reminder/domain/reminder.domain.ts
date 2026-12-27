import { TraceableDomain } from '../../utils/traceable.domain';
import { ReminderKind } from './reminder.constants';
import { InvalidReminderDataError } from './reminder.errors';

export interface ReminderProps {
  id: number;
  type: string;
  kind: ReminderKind;
  scheduledAt: Date;
  payload: Record<string, unknown> | null;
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
  scheduledAt: Date;
  payload: Record<string, unknown> | null;

  private constructor(input: ReminderProps) {
    super(input);
    this.id = input.id;
    this.type = input.type;
    this.kind = input.kind;
    this.scheduledAt = new Date(input.scheduledAt.getTime());
    this.payload = input.payload;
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
      scheduledAt: input.scheduledAt,
      payload,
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
    return new ReminderDomain(input);
  }

  isOneTime(): boolean {
    return this.kind === ReminderKind.ONE_TIME;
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
