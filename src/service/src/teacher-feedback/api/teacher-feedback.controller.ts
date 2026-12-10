import { Controller, Get, UseGuards } from '@nestjs/common';
import { TeacherFeedbackDto } from 'dtos';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { TeacherFeedbackService } from '../services/teacher-feedback.service';

@UseGuards(JwtAuthGuard)
@Controller('api/teacher-feedback')
export class TeacherFeedbackController {
  constructor(
    private readonly teacherFeedbackService: TeacherFeedbackService,
  ) {}

  @Get()
  findAll(): Promise<TeacherFeedbackDto[]> {
    return this.teacherFeedbackService.findAll();
  }
}
