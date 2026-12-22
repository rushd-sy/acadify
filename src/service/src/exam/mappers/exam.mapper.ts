import { Injectable } from '@nestjs/common';
import { Curriculum, Exam, Prisma } from '@prisma/client';
import { AssignSectionsDto, CreateExamDto, ExamDto } from 'dtos';
import { ExamDomain } from '../domain/exam.domain';
import { ExamSection } from '../domain/exam-section.entity';
import { ExamSectionMapper } from './exam-section.mapper';

export const examInclude = {
  curriculum: {
    select: {
      id: true,
      name: true,
    },
  },
} satisfies Prisma.ExamInclude;

type ExamSectionWithSection = Prisma.ExamSectionGetPayload<{
  include: {
    section: true;
  };
}>;

type ExamInput = Exam & {
  curriculum?: Pick<Curriculum, 'id' | 'name'> | null;
  examSections?: ExamSectionWithSection[];
};

@Injectable()
export class ExamMapper {
  constructor(private readonly examSectionMapper: ExamSectionMapper) {}

  toDomain(exam: ExamInput): ExamDomain {
    const examSections = exam.examSections
      ? exam.examSections.map((section) =>
          this.examSectionMapper.toDomain(section),
        )
      : [];

    return ExamDomain.fromPersistence({
      ...this.mapExamProperties(exam),
      examSections,
    });
  }

  private mapExamProperties(exam: ExamInput) {
    return {
      id: exam.id,
      examTemplateId: exam.examTemplateId ?? undefined,
      title: exam.title,
      date: exam.date,
      documentUrl: exam.documentUrl ?? undefined,
      curriculumId: exam.curriculumId ?? undefined,
      curriculum: exam.curriculum
        ? {
            id: exam.curriculum.id,
            name: exam.curriculum.name,
          }
        : undefined,
      minScore: exam.minScore,
      maxScore: exam.maxScore,
      createdBy: exam.createdBy,
      createdAt: exam.createdAt,
      updatedBy: exam.updatedBy ?? undefined,
      updatedAt: exam.updatedAt ?? undefined,
      archivedAt: exam.archivedAt ?? undefined,
    };
  }

  toDto(examDomain: ExamDomain): ExamDto {
    return {
      id: examDomain.id,
      examTemplateId: examDomain.examTemplateId,
      title: examDomain.title,
      date: examDomain.date,
      documentUrl: examDomain.documentUrl,
      curriculumId: examDomain.curriculumId,
      ...(examDomain.curriculum
        ? {
            curriculum: {
              id: examDomain.curriculum.id,
              name: examDomain.curriculum.name,
            },
          }
        : {}),
      minScore: examDomain.minScore,
      maxScore: examDomain.maxScore,
    };
  }

  toDtoList(exams: ExamDomain[]): ExamDto[] {
    return exams.map((exam): ExamDto => this.toDto(exam));
  }

  toDomainFromCreateDto(
    createExam: CreateExamDto,
    actionById: number,
  ): ExamDomain {
    return ExamDomain.create(
      {
        examTemplateId: createExam.examTemplateId,
        title: createExam.title,
        date: new Date(createExam.date),
        documentUrl: createExam.documentUrl,
        curriculumId: createExam.curriculumId,
        minScore: createExam.minScore,
        maxScore: createExam.maxScore,
      },
      actionById,
    );
  }

  toExamSectionsFromAssignDto(
    examId: number,
    assignSectionsDto: AssignSectionsDto,
    actionById: number,
  ): ExamSection[] {
    return assignSectionsDto.sections.map((section) =>
      ExamSection.create({
        examId,
        sectionId: section.sectionId,
        startAt: new Date(section.startAt),
        duration: section.duration,
        createdBy: actionById,
      }),
    );
  }
}
