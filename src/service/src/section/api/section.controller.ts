import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Put,
  UseGuards,
  Req,
} from '@nestjs/common';

import { SectionService } from '../services/section.service';
import {
  AddStudentToSectionDto,
  AddTeacherToSectionDto,
  CreateSectionDto,
  SectionDto,
  UpdateSectionDto,
} from 'dtos';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import type { AuthenticatedRequest } from '../../auth/api/types/authenticated-request.type';

@UseGuards(JwtAuthGuard)
@Controller('api/sections')
export class SectionController {
  constructor(private readonly sectionService: SectionService) {}

  @Get()
  getAllSections(): Promise<SectionDto[]> {
    return this.sectionService.getAllSections();
  }

  @Get(':id')
  getSectionById(@Param('id', ParseIntPipe) id: number): Promise<SectionDto> {
    return this.sectionService.findById(id);
  }

  @Post()
  createSection(
    @Body() createSectionDto: CreateSectionDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<SectionDto> {
    return this.sectionService.createSection(createSectionDto, req.user.id);
  }

  @Put(':id')
  updateSectionById(
    @Param('id', ParseIntPipe) id: number,
    @Body() updateSection: UpdateSectionDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<SectionDto> {
    return this.sectionService.updateSectionById(
      id,
      updateSection,
      req.user.id,
    );
  }

  @Post(':id/students')
  addStudentToSection(
    @Param('id', ParseIntPipe) sectionId: number,
    @Body() data: AddStudentToSectionDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<void> {
    return this.sectionService.addStudentToSection(
      sectionId,
      data,
      req.user.id,
    );
  }

  @Delete(':id/students/:studentId')
  removeStudentFromSection(
    @Param('id', ParseIntPipe) sectionId: number,
    @Param('studentId', ParseIntPipe) studentId: number,
    @Req() req: AuthenticatedRequest,
  ): Promise<void> {
    return this.sectionService.removeStudentFromSection(
      sectionId,
      studentId,
      req.user.id,
    );
  }

  @Post(':id/teachers')
  addTeacherToSection(
    @Param('id', ParseIntPipe) sectionId: number,
    @Body() data: AddTeacherToSectionDto,
    @Req() req: AuthenticatedRequest,
  ): Promise<void> {
    return this.sectionService.addTeacherToSection(
      sectionId,
      data,
      req.user.id,
    );
  }

  @Delete(':id/teachers/:teacherId/:curriculumId')
  removeTeacherFromSection(
    @Param('id', ParseIntPipe) sectionId: number,
    @Param('teacherId', ParseIntPipe) teacherId: number,
    @Param('curriculumId', ParseIntPipe) curriculumId: number,
    @Req() req: AuthenticatedRequest,
  ): Promise<void> {
    return this.sectionService.removeTeacherFromSection(
      sectionId,
      teacherId,
      curriculumId,
      req.user.id,
    );
  }

  @Delete(':id')
  deleteSection(
    @Param('id', ParseIntPipe) id: number,
    @Req() req: AuthenticatedRequest,
  ): Promise<void> {
    return this.sectionService.deleteSection(id, req.user.id);
  }
}
