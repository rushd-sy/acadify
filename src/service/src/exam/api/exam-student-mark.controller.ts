import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Req,
  UseFilters,
  UseGuards,
} from '@nestjs/common';
import {
  ExamStudentMarkDto,
  ExamStudentMarksResponseDto,
  SaveExamSectionMarksDto,
} from 'dtos';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import type { AuthenticatedRequest } from '../../auth/api/types/authenticated-request.type';
import { ExamDomainExceptionFilter } from '../filters/exam-domain-exception.filter';
import { ExamStudentMarkService } from '../services/exam-student-mark.service';

// TODO: Add role-based and section-level authorization.
@UseGuards(JwtAuthGuard)
@UseFilters(ExamDomainExceptionFilter)
@Controller('api/exam-sections')
export class ExamStudentMarkController {
  constructor(private readonly service: ExamStudentMarkService) {}

  @Post(':id/marks')
  submitMany(
    @Param('id', ParseIntPipe) examSectionId: number,
    @Body() dto: SaveExamSectionMarksDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<ExamStudentMarkDto[]> {
    return this.service.submitMany(examSectionId, dto, req.user.id);
  }

  @Get(':id/marks')
  findByExamSectionId(
    @Param('id', ParseIntPipe) examSectionId: number,
  ): Promise<ExamStudentMarksResponseDto> {
    return this.service.findByExamSectionId(examSectionId);
  }
}
