import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { ReminderKind } from '../domain/reminder.constants';
import { ReminderDomain } from '../domain/reminder.domain';
import { ReminderMapper } from '../mappers/reminder.mapper';

export interface ReminderFindManyFilter {
  type?: string;
  kind?: ReminderKind;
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
        scheduledAt: reminder.scheduledAt,
        payload: this.mapper.toPrismaPayload(reminder.payload),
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
    };

    const records = await this.prisma.reminder.findMany({
      where,
      orderBy: [{ scheduledAt: 'asc' }, { id: 'asc' }],
    });

    return records.map((record) => this.mapper.toDomain(record));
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
