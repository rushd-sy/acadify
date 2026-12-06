import { Controller, UseGuards } from '@nestjs/common';
import { TeacherFeedbackService } from '../services/teacher-feedback.service';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';

@UseGuards(JwtAuthGuard)
@Controller('api/teacher-feedback')
export class TeacherFeedbackController {
  constructor(
    private readonly teacherFeedbackService: TeacherFeedbackService,
  ) {}
}
