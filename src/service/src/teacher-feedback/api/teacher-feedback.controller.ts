import {
  Body,
  Controller,
  Get,
  Post,
  Req,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import { CreateTeacherFeedbackDto, TeacherFeedbackDto } from 'dtos';
import type { AuthenticatedRequest } from '../../auth/api/types/authenticated-request.type';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { TeacherFeedbackDomainExceptionFilter } from '../filters/teacher-feedback-domain-exception.filter';
import { TeacherFeedbackService } from '../services/teacher-feedback.service';

@UseGuards(JwtAuthGuard)
@UseFilters(TeacherFeedbackDomainExceptionFilter)
@Controller('api/teacher-feedback')
export class TeacherFeedbackController {
  constructor(
    private readonly teacherFeedbackService: TeacherFeedbackService,
  ) {}

  @Get()
  findAll(): Promise<TeacherFeedbackDto[]> {
    return this.teacherFeedbackService.findAll();
  }

  @Post()
  create(
    @Body() dto: CreateTeacherFeedbackDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<TeacherFeedbackDto> {
    return this.teacherFeedbackService.create(dto, req.user.id);
  }
}
