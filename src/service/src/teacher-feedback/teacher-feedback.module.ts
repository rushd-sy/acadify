import { Module } from '@nestjs/common';
import { TeacherFeedbackController } from './api/teacher-feedback.controller';
import { TeacherFeedbackService } from './services/teacher-feedback.service';
import { TeacherFeedbackRepository } from './data/teacher-feedback.repository';
import { TeacherFeedbackMapper } from './mappers/teacher-feedback.mapper';

@Module({
  controllers: [TeacherFeedbackController],
  providers: [
    TeacherFeedbackService,
    TeacherFeedbackRepository,
    TeacherFeedbackMapper,
  ],
})
export class TeacherFeedbackModule {}
