import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { TeacherFeedbackMapper } from '../mappers/teacher-feedback.mapper';

@Injectable()
export class TeacherFeedbackRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mapper: TeacherFeedbackMapper,
  ) {}
}
