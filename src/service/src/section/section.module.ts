import { Module } from '@nestjs/common';
import { SectionController } from './api/section.controller';
import { SectionService } from './services/section.service';
import { SectionDomainMapper } from './mappers/section.domain.mapper';
import { SectionDtoMapper } from './mappers/section.dto.mapper';
import { SectionPersistenceMapper } from './mappers/section.persistence.mapper';
import { SectionRepository } from './data/section.repository';
import { StudentModule } from '../student/student.module';
import { NotificationModule } from '../notification/notification.module';

@Module({
  imports: [StudentModule, NotificationModule],
  controllers: [SectionController],
  providers: [
    SectionDomainMapper,
    SectionPersistenceMapper,
    SectionDtoMapper,
    SectionRepository,
    SectionService,
  ],
  exports: [SectionRepository],
})
export class SectionModule {}
