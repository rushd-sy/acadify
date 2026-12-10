import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import {
  ExamStudentMark as PrismaExamStudentMark,
  Prisma,
} from '@prisma/client';
import { ExamStudentMark as ExamStudentMarkDomain } from '../domain/exam-student-mark.domain';
import { ExamStudentMarkMapper } from '../mappers/exam-student-mark.mapper';
import { ExamStudentMarksSaveConflictError } from '../domain/exam.errors';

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

  async findStudentsByExamSectionId(
    examSectionId: number,
  ): Promise<ExamSectionWithStudents | null> {
    const examSection = await this.prisma.examSection.findFirst({
      where: {
        id: examSectionId,
        archivedAt: null,
        exam: { archivedAt: null },
        section: { archivedAt: null },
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
        archivedAt: null,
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
    return this.prisma.$transaction(async (tx) => {
      const savedMarks: PrismaExamStudentMark[] = [];

      for (const mark of marks) {
        const [savedMark] = await tx.$queryRaw<PrismaExamStudentMark[]>`
        INSERT INTO "ExamStudentMark" (
          "examSectionId",
          "studentId",
          "mark",
          "createdBy"
        )
        VALUES (
          ${mark.examSectionId},
          ${mark.studentId},
          ${mark.mark},
          ${mark.createdBy}
        )
        ON CONFLICT ("examSectionId", "studentId")
        WHERE "archivedAt" IS NULL
        DO UPDATE SET
          "mark" = EXCLUDED."mark",
          "updatedBy" = ${updatedBy},
          "updatedAt" = CURRENT_TIMESTAMP
        RETURNING *;
      `;

        if (!savedMark) {
          throw new ExamStudentMarksSaveConflictError();
        }

        savedMarks.push(savedMark);
      }

      return savedMarks.map((savedMark) =>
        this.examStudentMarkMapper.toDomain(savedMark),
      );
    });
  }
}
