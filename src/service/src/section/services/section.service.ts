import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { SectionRepository } from '../data/section.repository';
import { SectionDtoMapper } from '../mappers/section.dto.mapper';
import { SectionDomainMapper } from '../mappers/section.domain.mapper';
import {
  AddStudentToSectionDto,
  AddTeacherToSectionDto,
  CreateSectionDto,
  SectionCurriculumTeacherDto,
  SectionDto,
  SectionStudentDto,
  UpdateSectionDto,
} from 'dtos';
import {
  AssignmentNotFoundError,
  DuplicateAssignmentError,
} from '../domain/section.errors';
import {
  NOTIFICATION_EVENT_TYPES,
  NotificationEventPublisher,
} from '../../notification/events';

@Injectable()
export class SectionService {
  constructor(
    private readonly repository: SectionRepository,
    private readonly dtoMapper: SectionDtoMapper,
    private readonly domainMapper: SectionDomainMapper,
    private readonly notificationEventPublisher: NotificationEventPublisher,
  ) {}

  async getAllSections(): Promise<SectionDto[]> {
    const sections = await this.repository.findAll();
    const assembledData = sections.map((section) => ({
      section,
      teachers: [],
      students: [],
    }));

    return this.dtoMapper.toDtoList(assembledData);
  }

  async findById(id: number): Promise<SectionDto> {
    const sectionDomain = await this.repository.findById(id);

    if (!sectionDomain) {
      throw new NotFoundException(`Section with ID ${id} not found`);
    }

    const rawTeachersList = await this.repository.getTeachersBySectionId(id);
    const rawStudentRecords = await this.repository.getStudentsBySectionId(id);

    const teachersList: SectionCurriculumTeacherDto[] = rawTeachersList.map(
      (teacherData) =>
        this.dtoMapper.toSectionCurriculumTeacherDto(teacherData),
    );

    const studentsList: SectionStudentDto[] = rawStudentRecords.map(
      (studentData) => this.dtoMapper.toSectionStudentDto(studentData),
    );

    return this.dtoMapper.toDto({
      section: sectionDomain,
      teachers: teachersList,
      students: studentsList,
    });
  }

  async createSection(
    createSection: CreateSectionDto,
    actionById: number,
  ): Promise<SectionDto> {
    const existingSection = await this.repository.existsByName(
      createSection.name,
    );

    if (existingSection) {
      throw new ConflictException(
        `Section with name ${createSection.name} already exists`,
      );
    }

    const sectionDomain = this.domainMapper.toDomainFromCreateDto(
      createSection,
      actionById,
    );

    const createdSection = await this.repository.save(
      sectionDomain,
      actionById,
    );

    return this.dtoMapper.toDto({
      section: createdSection,
      teachers: [],
      students: [],
    });
  }

  async updateSectionById(
    id: number,
    data: UpdateSectionDto,
    actionById: number,
  ): Promise<SectionDto> {
    const sectionDomain = await this.repository.findById(id);

    if (!sectionDomain) {
      throw new NotFoundException(`Section with ID ${id} not found`);
    }

    if (data.name) {
      const isNameTaken = await this.repository.existsByName(data.name, id);

      if (isNameTaken) {
        throw new ConflictException(
          `Section with name "${data.name}" already exists`,
        );
      }

      sectionDomain.rename(data.name);
    }

    if (data.academicYear) {
      sectionDomain.changeAcademicYear(data.academicYear);
    }

    const updatedSection = await this.repository.save(
      sectionDomain,
      actionById,
    );

    return this.dtoMapper.toDto({
      section: updatedSection,
      teachers: [],
      students: [],
    });
  }

  async addStudentToSection(
    sectionId: number,
    data: AddStudentToSectionDto,
    actionById: number,
  ): Promise<void> {
    const section = await this.repository.findById(sectionId);

    if (!section) {
      throw new NotFoundException(`Section with ID ${sectionId} not found`);
    }

    const studentExists = await this.repository.studentExists(data.studentId);

    if (!studentExists) {
      throw new NotFoundException(
        `Student with ID ${data.studentId} not found`,
      );
    }

    const isAssigned = await this.repository.isStudentAssigned(
      sectionId,
      data.studentId,
    );

    if (isAssigned) {
      throw new ConflictException(
        `Student ${data.studentId} is already assigned to section ${sectionId}`,
      );
    }

    try {
      await this.repository.addStudentToSection(
        sectionId,
        data.studentId,
        actionById,
      );
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new ConflictException(
          `Student ${data.studentId} is already assigned to section ${sectionId}`,
        );
      }

      throw error;
    }
  }

  async removeStudentFromSection(
    sectionId: number,
    studentId: number,
    actionById: number,
  ): Promise<void> {
    const section = await this.repository.findById(sectionId);

    if (!section) {
      throw new NotFoundException(`Section with ID ${sectionId} not found`);
    }

    const isRemoved = await this.repository.removeStudentFromSection(
      sectionId,
      studentId,
      actionById,
    );

    if (!isRemoved) {
      throw new NotFoundException(
        `Student ${studentId} is not assigned to section ${sectionId}`,
      );
    }
  }

  async addTeacherToSection(
    sectionId: number,
    data: AddTeacherToSectionDto,
    actionById: number,
  ): Promise<void> {
    const section = await this.repository.findById(sectionId);

    if (!section) {
      throw new NotFoundException(`Section with ID ${sectionId} not found`);
    }

    const teacherExists = await this.repository.teacherExists(data.teacherId);

    if (!teacherExists) {
      throw new NotFoundException(
        `Teacher with ID ${data.teacherId} not found`,
      );
    }

    const curriculumExists = await this.repository.curriculumExists(
      data.curriculumId,
    );

    if (!curriculumExists) {
      throw new NotFoundException(
        `Curriculum with ID ${data.curriculumId} not found`,
      );
    }

    try {
      section.assignTeacher(data.teacherId, data.curriculumId);
    } catch (error) {
      if (error instanceof DuplicateAssignmentError) {
        throw new ConflictException(error.message);
      }

      throw error;
    }

    try {
      await this.repository.addTeacherAssignment(
        sectionId,
        data.teacherId,
        data.curriculumId,
        actionById,
      );
    } catch (error) {
      if (error instanceof DuplicateAssignmentError) {
        throw new ConflictException(error.message);
      }

      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2034'
      ) {
        throw new ConflictException(
          `Teacher ${data.teacherId} is already assigned to curriculum ${data.curriculumId} in section ${sectionId}`,
        );
      }

      throw error;
    }

    await this.notificationEventPublisher.publish(
      NOTIFICATION_EVENT_TYPES.TEACHER_CURRICULUM_ASSIGNED,
      {
        sectionId,
        sectionName: section.name,
        academicYear: section.academicYear,
        teacherId: data.teacherId,
        curriculumId: data.curriculumId,
        actorUserId: actionById,
      },
    );
  }

  async removeTeacherFromSection(
    sectionId: number,
    teacherId: number,
    curriculumId: number,
    actionById: number,
  ): Promise<void> {
    const section = await this.repository.findById(sectionId);

    if (!section) {
      throw new NotFoundException(`Section with ID ${sectionId} not found`);
    }

    try {
      section.unassignTeacher(teacherId, curriculumId);
    } catch (error) {
      if (error instanceof AssignmentNotFoundError) {
        throw new NotFoundException(
          `Assignment not found for teacher ${teacherId} and curriculum ${curriculumId}.`,
        );
      }

      throw error;
    }

    const isRemoved = await this.repository.removeTeacherAssignment(
      sectionId,
      teacherId,
      curriculumId,
      actionById,
    );

    if (!isRemoved) {
      throw new NotFoundException(
        `Assignment not found for teacher ${teacherId} and curriculum ${curriculumId}.`,
      );
    }

    await this.notificationEventPublisher.publish(
      NOTIFICATION_EVENT_TYPES.TEACHER_CURRICULUM_REMOVED,
      {
        sectionId,
        sectionName: section.name,
        academicYear: section.academicYear,
        teacherId,
        curriculumId,
        actorUserId: actionById,
      },
    );
  }

  async deleteSection(id: number, actionById: number): Promise<void> {
    const isDeleted = await this.repository.deleteById(id, actionById);

    if (!isDeleted) {
      throw new NotFoundException(`Section with ID ${id} not found`);
    }
  }
}
