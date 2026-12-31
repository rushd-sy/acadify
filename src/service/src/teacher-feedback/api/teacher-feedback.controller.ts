import {
  Body,
  Controller,
  Delete,
  Get,
  ParseIntPipe,
  Put,
  Post,
  Param,
  Req,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import {
  CreateTeacherFeedbackDto,
  TeacherFeedbackDto,
  UpdateFeedbackDto,
} from 'dtos';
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

  @Get(':id')
  findOne(@Param('id', ParseIntPipe) id: number): Promise<TeacherFeedbackDto> {
    return this.teacherFeedbackService.findOne(id);
  }

  @Post()
  create(
    @Body() dto: CreateTeacherFeedbackDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<TeacherFeedbackDto> {
    return this.teacherFeedbackService.create(dto, req.user.id);
  }

  @Put(':id')
  update(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateFeedbackDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<TeacherFeedbackDto> {
    return this.teacherFeedbackService.update(id, dto, req.user.id);
  }

  @Delete(':id')
  delete(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: AuthenticatedRequest,
  ): Promise<void> {
    return this.teacherFeedbackService.delete(id, req.user.id);
  }
}
