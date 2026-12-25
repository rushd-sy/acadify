import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { ExamDomain } from '../domain/exam.domain';
import { ExamMapper, examInclude } from '../mappers/exam.mapper';
import { UpdateExamDto } from 'dtos';
import { ExamSectionMapper } from '../mappers/exam-section.mapper';
import { ExamSection } from '../domain/exam-section.entity';
import { Prisma } from '@prisma/client';
import { DuplicateExamSectionError } from '../domain/exam.errors';

type ExamSectionWithSection = Prisma.ExamSectionGetPayload<{
  include: {
    section: true;
  };
}>;

@Injectable()
export class ExamRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mapper: ExamMapper,
    private readonly examSectionMapper: ExamSectionMapper,
  ) {}

  async findAll(): Promise<ExamDomain[]> {
    const exams = await this.prisma.exam.findMany({
      where: {
        archivedAt: null,
      },
      include: examInclude,
      orderBy: {
        title: 'asc',
      },
    });

    return exams.map((exam) => this.mapper.toDomain(exam));
  }

  async findById(id: number): Promise<ExamDomain | null> {
    const exam = await this.prisma.exam.findFirst({
      where: {
        id,
        archivedAt: null,
      },
      include: examInclude,
    });

    return exam ? this.mapper.toDomain(exam) : null;
  }

  async findByIdWithSections(id: number): Promise<ExamDomain | null> {
    const exam = await this.prisma.exam.findFirst({
      where: {
        id,
        archivedAt: null,
      },
      include: {
        ...examInclude,
        examSections: {
          where: {
            archivedAt: null,
            section: {
              archivedAt: null,
            },
          },
          include: {
            section: true,
          },
          orderBy: [
            { section: { name: 'asc' } },
            { section: { academicYear: 'asc' } },
            { id: 'asc' },
          ],
        },
      },
    });

    return exam ? this.mapper.toDomain(exam) : null;
  }

  async deleteById(id: number, actionById: number): Promise<boolean> {
    const result = await this.prisma.exam.updateMany({
      where: {
        id,
        archivedAt: null,
      },
      data: {
        archivedAt: new Date(),
        updatedBy: actionById,
      },
    });
    return result.count > 0;
  }

  async create(
    examDomain: ExamDomain,
    actionById: number,
  ): Promise<ExamDomain> {
    const exam = await this.prisma.exam.create({
      data: {
        examTemplateId: examDomain.examTemplateId,
        title: examDomain.title,
        date: examDomain.date,
        documentUrl: examDomain.documentUrl,
        curriculumId: examDomain.curriculumId,
        minScore: examDomain.minScore,
        maxScore: examDomain.maxScore,
        createdBy: actionById,
      },
      include: examInclude,
    });
    return this.mapper.toDomain(exam);
  }

  async update(
    id: number,
    data: UpdateExamDto,
    actionById: number,
  ): Promise<ExamDomain> {
    const { date, ...rest } = data;
    const exam = await this.prisma.exam.update({
      where: { id },
      data: {
        ...rest,
        ...(date !== undefined ? { date: new Date(date) } : {}),
        updatedBy: actionById,
      },
      include: examInclude,
    });

    return this.mapper.toDomain(exam);
  }

  async isCurriculumActive(curriculumId: number): Promise<boolean> {
    const curriculum = await this.prisma.curriculum.findFirst({
      where: {
        id: curriculumId,
        archivedAt: null,
      },
      select: {
        id: true,
      },
    });

    return curriculum !== null;
  }

  async findByTitleCurriculumAndTemplate(
    title: string,
    curriculumId?: number | null,
    examTemplateId?: number,
  ): Promise<ExamDomain | null> {
    const exam = await this.prisma.exam.findFirst({
      where: {
        title,
        curriculumId: curriculumId ?? null,
        examTemplateId: examTemplateId ?? null,
        archivedAt: null,
      },
    });

    return exam ? this.mapper.toDomain(exam) : null;
  }

  async addSectionsToExam(sections: ExamSection[]): Promise<ExamSection[]> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const createdSections: ExamSectionWithSection[] = [];

        for (const section of sections) {
          const createdSection = await tx.examSection.upsert({
            where: {
              examId_sectionId: {
                examId: section.examId,
                sectionId: section.sectionId,
              },
            },
            update: {
              startAt: section.startAt,
              duration: section.duration,
              updatedBy: section.createdBy,
              archivedAt: null,
            },
            create: this.examSectionMapper.toPersistence(section),
            include: {
              section: true,
            },
          });

          createdSections.push(createdSection);
        }

        return createdSections.map((section) =>
          this.examSectionMapper.toDomain(section),
        );
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new DuplicateExamSectionError();
      }

      throw error;
    }
  }

  async findAssignedSectionsByExamId(examId: number): Promise<ExamSection[]> {
    const examSections = await this.prisma.examSection.findMany({
      where: {
        examId,
        archivedAt: null,
        section: {
          archivedAt: null,
        },
      },
      include: {
        section: true,
      },
      orderBy: [
        { section: { name: 'asc' } },
        { section: { academicYear: 'asc' } },
        { id: 'asc' },
      ],
    });

    return examSections.map((examSection) =>
      this.examSectionMapper.toDomain(examSection),
    );
  }

  async removeSectionFromExam(
    examId: number,
    sectionId: number,
    actionById: number,
  ): Promise<boolean> {
    const result = await this.prisma.examSection.updateMany({
      where: {
        examId,
        sectionId,
        archivedAt: null,
      },
      data: {
        archivedAt: new Date(),
        updatedBy: actionById,
      },
    });

    return result.count > 0;
  }
}
