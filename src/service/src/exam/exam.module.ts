import { Module } from '@nestjs/common';
import { ExamController } from './api/exam.controller';
import { ExamStudentMarkController } from './api/exam-student-mark.controller';
import { ExamService } from './services/exam.service';
import { ExamStudentMarkService } from './services/exam-student-mark.service';
import { ExamRepository } from './data/exam.repository';
import { ExamStudentMarkRepository } from './data/exam-student-mark.repository';
import { ExamMapper } from './mappers/exam.mapper';
import { ExamSectionMapper } from './mappers/exam-section.mapper';
import { ExamStudentMarkMapper } from './mappers/exam-student-mark.mapper';
import { SectionModule } from 'src/section/section.module';
import { NotificationModule } from '../notification/notification.module';

@Module({
  imports: [SectionModule, NotificationModule],
  controllers: [ExamController, ExamStudentMarkController],
  providers: [
    ExamService,
    ExamRepository,
    ExamMapper,
    ExamSectionMapper,
    ExamStudentMarkService,
    ExamStudentMarkRepository,
    ExamStudentMarkMapper,
  ],
})
export class ExamModule {}
