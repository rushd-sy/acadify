import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import {
  ExamStudentMark as PrismaExamStudentMark,
  Prisma,
} from '@prisma/client';
import { ExamStudentMark as ExamStudentMarkDomain } from '../domain/exam-student-mark.domain';
import { ExamStudentMarkMapper } from '../mappers/exam-student-mark.mapper';

export type PrismaExamStudentMarkWithStudent =
  Prisma.ExamStudentMarkGetPayload<{
    include: {
      student: {
        include: {
          user: true;
        };
      };
    };
  }>;

export type ExamSectionWithStudents = Prisma.ExamSectionGetPayload<{
  include: {
    exam: true;
    section: {
      include: {
        studentSections: {
          include: {
            student: {
              include: {
                user: true;
                examStudentMarks: true;
              };
            };
          };
        };
      };
    };
  };
}>;

@Injectable()
export class ExamStudentMarkRepository {
  constructor(
    private prisma: PrismaService,
    private examStudentMarkMapper: ExamStudentMarkMapper,
  ) {}

  async findByExamSectionId(
    examSectionId: number,
  ): Promise<PrismaExamStudentMarkWithStudent[]> {
    return this.prisma.examStudentMark.findMany({
      where: {
        examSectionId,
        archivedAt: null,
      },
      include: {
        student: {
          include: {
            user: true,
          },
        },
      },
    });
  }

  async findStudentsByExamSectionId(
    examSectionId: number,
  ): Promise<ExamSectionWithStudents | null> {
    const examSection = await this.prisma.examSection.findFirst({
      where: {
        id: examSectionId,
        archivedAt: null,
      },
      include: {
        exam: true,
        section: true,
      },
    });

    if (!examSection) {
      return null;
    }

    const examDate = examSection.exam.date;

    const studentSections = await this.prisma.studentSection.findMany({
      where: {
        sectionId: examSection.sectionId,
        startDate: {
          lte: examDate,
        },
        OR: [
          { endDate: null },
          {
            endDate: {
              gte: examDate,
            },
          },
        ],
      },
      include: {
        student: {
          include: {
            user: true,
            examStudentMarks: {
              where: {
                examSectionId,
                archivedAt: null,
              },
            },
          },
        },
      },
    });

    return {
      ...examSection,
      section: {
        ...examSection.section,
        studentSections,
      },
    };
  }

  async saveMany(
    marks: ExamStudentMarkDomain[],
    updatedBy: number,
  ): Promise<ExamStudentMarkDomain[]> {
    if (marks.length === 0) {
      return [];
    }

    const examSectionId = marks[0].examSectionId;

    if (marks.some((mark) => mark.examSectionId !== examSectionId)) {
      throw new Error('All marks must belong to the same exam section');
    }

    const studentIds = marks.map((mark) => mark.studentId);

    if (new Set(studentIds).size !== studentIds.length) {
      throw new Error('Duplicate student IDs are not allowed');
    }

    return this.prisma.$transaction(async (tx) => {
      const existingMarks = await tx.examStudentMark.findMany({
        where: {
          examSectionId,
          studentId: {
            in: studentIds,
          },
          archivedAt: null,
        },
      });

      const existingMarksMap = new Map(
        existingMarks.map((existingMark) => [
          existingMark.studentId,
          existingMark,
        ]),
      );

      const marksToCreate: ExamStudentMarkDomain[] = [];
      const marksToUpdate: {
        id: number;
        mark: ExamStudentMarkDomain;
      }[] = [];

      for (const mark of marks) {
        const existingMark = existingMarksMap.get(mark.studentId);

        if (existingMark) {
          marksToUpdate.push({
            id: existingMark.id,
            mark,
          });
        } else {
          marksToCreate.push(mark);
        }
      }

      const savedMarks: PrismaExamStudentMark[] = [];

      for (const item of marksToUpdate) {
        const savedMark = await tx.examStudentMark.update({
          where: {
            id: item.id,
          },
          data: this.examStudentMarkMapper.toUpdateData(item.mark, updatedBy),
        });

        savedMarks.push(savedMark);
      }

      for (const mark of marksToCreate) {
        const savedMark = await tx.examStudentMark.create({
          data: this.examStudentMarkMapper.toCreateData(mark),
        });

        savedMarks.push(savedMark);
      }

      return savedMarks.map((savedMark) =>
        this.examStudentMarkMapper.toDomain(savedMark),
      );
    });
  }
}
