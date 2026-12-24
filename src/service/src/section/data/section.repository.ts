import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';
import { SectionDomain } from '../domain/section.domain';
import { SectionPersistenceMapper } from '../mappers/section.persistence.mapper';
import {
  DuplicateAssignmentError,
  SectionNameTakenError,
} from '../domain/section.errors';

const PRISMA_UNIQUE_CONSTRAINT_ERROR = 'P2002';

const sectionInclude = {
  grade: {
    select: {
      id: true,
      name: true,
    },
  },
  sectionCurriculumTeachers: {
    where: { archivedAt: null },
  },
};

@Injectable()
export class SectionRepository {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mapper: SectionPersistenceMapper,
  ) {}

  async findById(id: number): Promise<SectionDomain | null> {
    const section = await this.prisma.section.findFirst({
      where: {
        id,
        archivedAt: null,
      },
      include: sectionInclude,
    });

    return section ? this.mapper.toDomain(section) : null;
  }

  async findByIds(ids: number[]): Promise<SectionDomain[]> {
    const sections = await this.prisma.section.findMany({
      where: {
        id: {
          in: ids,
        },
        archivedAt: null,
      },
      include: sectionInclude,
    });

    return sections.map((section) => this.mapper.toDomain(section));
  }

  async findAll(): Promise<SectionDomain[]> {
    const sections = await this.prisma.section.findMany({
      where: { archivedAt: null },
      orderBy: { name: 'asc' },
      include: sectionInclude,
    });

    return sections.map((section) => this.mapper.toDomain(section));
  }

  async getTeachersBySectionId(sectionId: number) {
    return await this.prisma.sectionCurriculumTeacher.findMany({
      where: {
        sectionId: sectionId,
        archivedAt: null,
        section: { archivedAt: null },
        teacher: {
          archivedAt: null,
          user: { archivedAt: null },
        },
        curriculum: { archivedAt: null },
      },
      include: {
        teacher: {
          include: {
            user: true,
          },
        },
        curriculum: true,
      },
    });
  }

  async getStudentsBySectionId(sectionId: number) {
    return await this.prisma.studentSection.findMany({
      where: {
        sectionId: sectionId,
        archivedAt: null,
        section: { archivedAt: null },
        student: {
          archivedAt: null,
          user: { archivedAt: null },
        },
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

  async studentExists(studentId: number): Promise<boolean> {
    const student = await this.prisma.student.findFirst({
      where: {
        userId: studentId,
        archivedAt: null,
        user: { archivedAt: null },
      },
    });

    return !!student;
  }

  async teacherExists(teacherId: number): Promise<boolean> {
    const teacher = await this.prisma.teacher.findFirst({
      where: {
        userId: teacherId,
        archivedAt: null,
        user: { archivedAt: null },
      },
    });

    return !!teacher;
  }

  async curriculumExists(curriculumId: number): Promise<boolean> {
    const curriculum = await this.prisma.curriculum.findFirst({
      where: {
        id: curriculumId,
        archivedAt: null,
      },
    });

    return !!curriculum;
  }

  async isStudentAssigned(
    sectionId: number,
    studentId: number,
  ): Promise<boolean> {
    const assignment = await this.prisma.studentSection.findFirst({
      where: {
        sectionId,
        studentId,
        archivedAt: null,
      },
    });

    return !!assignment;
  }

  async addStudentToSection(
    sectionId: number,
    studentId: number,
    actionById: number,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const existingAssignment = await tx.studentSection.findUnique({
        where: {
          studentId_sectionId: {
            studentId,
            sectionId,
          },
        },
      });

      if (existingAssignment) {
        await tx.studentSection.update({
          where: {
            id: existingAssignment.id,
          },
          data: {
            startDate: new Date(),
            endDate: null,
            archivedAt: null,
            updatedBy: actionById,
          },
        });

        return;
      }

      await tx.studentSection.create({
        data: {
          studentId,
          sectionId,
          createdBy: actionById,
        },
      });
    });
  }

  async removeStudentFromSection(
    sectionId: number,
    studentId: number,
    actionById: number,
  ): Promise<boolean> {
    const now = new Date();

    const result = await this.prisma.studentSection.updateMany({
      where: {
        sectionId,
        studentId,
        archivedAt: null,
      },
      data: {
        archivedAt: now,
        endDate: now,
        updatedBy: actionById,
      },
    });

    return result.count > 0;
  }

  async addTeacherAssignment(
    sectionId: number,
    teacherId: number,
    curriculumId: number,
    actionById: number,
  ): Promise<void> {
    await this.prisma.$transaction(
      async (tx) => {
        const activeAssignment = await tx.sectionCurriculumTeacher.findFirst({
          where: {
            sectionId,
            userId: teacherId,
            curriculumId,
            archivedAt: null,
          },
        });

        if (activeAssignment) {
          throw new DuplicateAssignmentError(teacherId, curriculumId);
        }

        const archivedAssignment = await tx.sectionCurriculumTeacher.findFirst({
          where: {
            sectionId,
            userId: teacherId,
            curriculumId,
            archivedAt: { not: null },
          },
          orderBy: {
            id: 'desc',
          },
        });

        if (archivedAssignment) {
          await tx.sectionCurriculumTeacher.update({
            where: {
              id: archivedAssignment.id,
            },
            data: {
              archivedAt: null,
              updatedBy: actionById,
            },
          });

          return;
        }

        await tx.sectionCurriculumTeacher.create({
          data: {
            sectionId,
            userId: teacherId,
            curriculumId,
            createdBy: actionById,
          },
        });
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      },
    );
  }

  async removeTeacherAssignment(
    sectionId: number,
    teacherId: number,
    curriculumId: number,
    actionById: number,
  ): Promise<boolean> {
    const result = await this.prisma.sectionCurriculumTeacher.updateMany({
      where: {
        sectionId,
        userId: teacherId,
        curriculumId,
        archivedAt: null,
      },
      data: {
        archivedAt: new Date(),
        updatedBy: actionById,
      },
    });

    return result.count > 0;
  }

  async existsByName(name: string, excludeId?: number): Promise<boolean> {
    const section = await this.prisma.section.findFirst({
      where: {
        name: { equals: name, mode: 'insensitive' },
        id: excludeId ? { not: excludeId } : undefined,
        archivedAt: null,
      },
    });

    return !!section;
  }

  async save(
    section: SectionDomain,
    actionById: number,
  ): Promise<SectionDomain> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const savedSectionId = await this.upsertSection(
          tx,
          section,
          actionById,
        );

        await this.upsertAssignments(tx, savedSectionId, section, actionById);

        const completeSection = await tx.section.findUnique({
          where: { id: savedSectionId },
          include: sectionInclude,
        });

        return this.mapper.toDomain(completeSection!);
      });
    } catch (error) {
      this.handlePrismaError(error, section.name);
      throw error;
    }
  }

  private async upsertSection(
    tx: Prisma.TransactionClient,
    section: SectionDomain,
    actionById: number,
  ): Promise<number> {
    const sectionData = {
      name: section.name,
      academicYear: section.academicYear,
      gradeId: section.gradeId,
    };

    const isUpdate = section.id > 0;

    if (isUpdate) {
      const updated = await tx.section.update({
        where: { id: section.id },
        data: {
          ...sectionData,
          updatedBy: actionById,
        },
      });

      return updated.id;
    }

    const created = await tx.section.create({
      data: {
        ...sectionData,
        createdBy: actionById,
      },
    });

    return created.id;
  }

  private async upsertAssignments(
    tx: Prisma.TransactionClient,
    sectionId: number,
    section: SectionDomain,
    actionById: number,
  ): Promise<void> {
    const newAssignments = section.sectionCurriculumTeachers.filter(
      (assignment) => assignment.id === null,
    );

    const existingAssignments = section.sectionCurriculumTeachers.filter(
      (assignment) => assignment.id !== null,
    );

    const existingAssignmentIds = existingAssignments.map(
      (assignment) => assignment.id as number,
    );

    await tx.sectionCurriculumTeacher.deleteMany({
      where: {
        sectionId: sectionId,
        id:
          existingAssignmentIds.length > 0
            ? { notIn: existingAssignmentIds }
            : undefined,
      },
    });

    if (newAssignments.length > 0) {
      await tx.sectionCurriculumTeacher.createMany({
        data: newAssignments.map((assignment) => ({
          sectionId: sectionId,
          userId: assignment.teacherId,
          curriculumId: assignment.curriculumId,
          createdBy: actionById,
        })),
      });
    }
  }

  private handlePrismaError(error, sectionName: string): void {
    if (error instanceof Prisma.PrismaClientKnownRequestError) {
      const target = error.meta?.target as string[] | undefined;

      if (
        error.code === PRISMA_UNIQUE_CONSTRAINT_ERROR &&
        target?.includes('name')
      ) {
        throw new SectionNameTakenError(sectionName);
      }
    }
  }

  async deleteById(id: number, actionById: number): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const now = new Date();

      const updatedSection = await tx.section.updateMany({
        where: {
          id,
          archivedAt: null,
        },
        data: {
          archivedAt: now,
          updatedBy: actionById,
        },
      });

      if (updatedSection.count === 0) {
        return false;
      }

      await tx.sectionCurriculumTeacher.updateMany({
        where: {
          sectionId: id,
          archivedAt: null,
        },
        data: {
          archivedAt: now,
          updatedBy: actionById,
        },
      });

      return true;
    });
  }

  async findActiveRecipientUserIdsBySectionIds(
    sectionIds: number[],
    curriculumId?: number | null,
  ): Promise<number[]> {
    const uniqueSectionIds = Array.from(new Set(sectionIds));
    if (uniqueSectionIds.length === 0) {
      return [];
    }

    const [studentRecords, teacherRecords] = await Promise.all([
      this.prisma.studentSection.findMany({
        where: {
          sectionId: { in: uniqueSectionIds },
          archivedAt: null,
          section: { archivedAt: null },
          student: {
            archivedAt: null,
            user: { archivedAt: null },
          },
        },
        select: { studentId: true },
      }),
      this.prisma.sectionCurriculumTeacher.findMany({
        where: {
          sectionId: { in: uniqueSectionIds },
          ...(curriculumId != null ? { curriculumId } : {}),
          archivedAt: null,
          section: { archivedAt: null },
          teacher: {
            archivedAt: null,
            user: { archivedAt: null },
          },
          curriculum: { archivedAt: null },
        },
        select: { userId: true },
      }),
    ]);

    const recipientIds = new Set<number>();
    for (const record of studentRecords) {
      recipientIds.add(record.studentId);
    }
    for (const record of teacherRecords) {
      recipientIds.add(record.userId);
    }

    return Array.from(recipientIds).sort((a, b) => a - b);
  }
}
