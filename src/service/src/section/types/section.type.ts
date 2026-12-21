import {
  Grade,
  Section,
  SectionCurriculumTeacher,
  Prisma,
} from '@prisma/client';

export type SectionWithRelations = Section & {
  grade?: Pick<Grade, 'id' | 'name'> | null;
  sectionCurriculumTeachers?: SectionCurriculumTeacher[];
};

export type SectionCurriculumTeacherWithRelations =
  Prisma.SectionCurriculumTeacherGetPayload<{
    include: {
      teacher: {
        include: {
          user: true;
        };
      };
      curriculum: true;
    };
  }>;

export type StudentSectionWithRelations = Prisma.StudentSectionGetPayload<{
  include: {
    student: {
      include: {
        user: true;
      };
    };
  };
}>;
