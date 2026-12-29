import type { PrismaService } from '../../prisma/prisma.service';
import { NOTIFICATION_EVENT_TYPES } from '../events/notification-event.constants';
import type { NotificationDomainEvent } from '../events/notification-event.types';
import { NotificationRecipientResolver } from './notification-recipient.resolver';

describe('NotificationRecipientResolver', () => {
  const occurredAt = '2026-12-26T10:00:00.000Z';

  function createHarness() {
    const prismaMocks = {
      examSection: {
        findMany: jest.fn(),
      },
      studentSection: {
        findMany: jest.fn(),
      },
      sectionCurriculumTeacher: {
        findMany: jest.fn(),
      },
      user: {
        findMany: jest.fn(),
      },
      teacher: {
        findMany: jest.fn(),
      },
      student: {
        findMany: jest.fn(),
      },
    };

    const resolver = new NotificationRecipientResolver(
      prismaMocks as unknown as PrismaService,
    );

    return { prismaMocks, resolver };
  }

  it('resolves active students and curriculum-matched teachers for exam.section.assigned', async () => {
    const { prismaMocks, resolver } = createHarness();
    prismaMocks.studentSection.findMany.mockResolvedValue([
      { studentId: 30 },
      { studentId: 10 },
    ]);
    prismaMocks.sectionCurriculumTeacher.findMany.mockResolvedValue([
      { userId: 20 },
      { userId: 10 },
    ]);

    const event: NotificationDomainEvent<
      typeof NOTIFICATION_EVENT_TYPES.EXAM_SECTION_ASSIGNED
    > = {
      eventId: 'evt-1',
      eventType: NOTIFICATION_EVENT_TYPES.EXAM_SECTION_ASSIGNED,
      occurredAt,
      payload: {
        examId: 5,
        examTitle: 'Midterm',
        examDate: occurredAt,
        curriculumId: 7,
        sections: [
          {
            sectionId: 2,
            sectionName: 'A',
            startAt: occurredAt,
            duration: 60,
          },
          {
            sectionId: 2,
            sectionName: 'A',
            startAt: occurredAt,
            duration: 60,
          },
        ],
        actorUserId: 1,
      },
    };

    const recipients = await resolver.resolveRecipientUserIds(event);

    expect(recipients).toEqual([10, 20, 30]);
    expect(prismaMocks.sectionCurriculumTeacher.findMany).toHaveBeenCalledWith({
      where: {
        sectionId: { in: [2] },
        curriculumId: 7,
        archivedAt: null,
        section: { archivedAt: null },
        teacher: {
          archivedAt: null,
          user: { archivedAt: null },
        },
        curriculum: { archivedAt: null },
      },
      select: { userId: true },
    });
  });

  it('resolves active assigned sections then recipients for exam.updated', async () => {
    const { prismaMocks, resolver } = createHarness();
    prismaMocks.examSection.findMany.mockResolvedValue([
      { sectionId: 3 },
      { sectionId: 4 },
    ]);
    prismaMocks.studentSection.findMany.mockResolvedValue([{ studentId: 12 }]);
    prismaMocks.sectionCurriculumTeacher.findMany.mockResolvedValue([
      { userId: 25 },
    ]);

    const event: NotificationDomainEvent<
      typeof NOTIFICATION_EVENT_TYPES.EXAM_UPDATED
    > = {
      eventId: 'evt-2',
      eventType: NOTIFICATION_EVENT_TYPES.EXAM_UPDATED,
      occurredAt,
      payload: {
        examId: 5,
        examTitle: 'Midterm',
        examDate: occurredAt,
        curriculumId: null,
        minScore: 0,
        maxScore: 100,
        changedFields: ['date'],
        actorUserId: 1,
      },
    };

    const recipients = await resolver.resolveRecipientUserIds(event);

    expect(recipients).toEqual([12, 25]);
    expect(prismaMocks.examSection.findMany).toHaveBeenCalledWith({
      where: {
        examId: 5,
        archivedAt: null,
        exam: { archivedAt: null },
        section: { archivedAt: null },
      },
      select: { sectionId: true },
    });
    expect(prismaMocks.sectionCurriculumTeacher.findMany).toHaveBeenCalledWith({
      where: {
        sectionId: { in: [3, 4] },
        archivedAt: null,
        section: { archivedAt: null },
        teacher: {
          archivedAt: null,
          user: { archivedAt: null },
        },
        curriculum: { archivedAt: null },
      },
      select: { userId: true },
    });
  });

  it('filters preserved recipientUserIds against active users for exam.deleted and exam.section.removed', async () => {
    const { prismaMocks, resolver } = createHarness();
    prismaMocks.user.findMany.mockResolvedValue([{ id: 101 }, { id: 205 }]);

    const deletedEvent: NotificationDomainEvent<
      typeof NOTIFICATION_EVENT_TYPES.EXAM_DELETED
    > = {
      eventId: 'evt-3',
      eventType: NOTIFICATION_EVENT_TYPES.EXAM_DELETED,
      occurredAt,
      payload: {
        examId: 5,
        examTitle: 'Midterm',
        examDate: occurredAt,
        curriculumId: 7,
        sectionIds: [2],
        recipientUserIds: [205, 101, 999, 101],
        actorUserId: 1,
      },
    };

    const recipients = await resolver.resolveRecipientUserIds(deletedEvent);

    expect(recipients).toEqual([101, 205]);
    expect(prismaMocks.user.findMany).toHaveBeenCalledWith({
      where: {
        id: { in: [205, 101, 999] },
        archivedAt: null,
      },
      select: { id: true },
    });
  });

  it('returns empty array without querying Prisma when preserved recipientUserIds is empty', async () => {
    const { prismaMocks, resolver } = createHarness();

    const removedEvent: NotificationDomainEvent<
      typeof NOTIFICATION_EVENT_TYPES.EXAM_SECTION_REMOVED
    > = {
      eventId: 'evt-4',
      eventType: NOTIFICATION_EVENT_TYPES.EXAM_SECTION_REMOVED,
      occurredAt,
      payload: {
        examId: 5,
        examTitle: 'Midterm',
        examDate: occurredAt,
        curriculumId: 7,
        sectionId: 2,
        recipientUserIds: [],
        actorUserId: 1,
      },
    };

    await expect(
      resolver.resolveRecipientUserIds(removedEvent),
    ).resolves.toEqual([]);
    expect(prismaMocks.user.findMany).not.toHaveBeenCalled();
  });

  it('resolves active teacher for teacher.curriculum.assigned, teacher.curriculum.removed, and teacher.created', async () => {
    const { prismaMocks, resolver } = createHarness();
    prismaMocks.teacher.findMany.mockResolvedValue([{ userId: 20 }]);

    const event: NotificationDomainEvent<
      typeof NOTIFICATION_EVENT_TYPES.TEACHER_CURRICULUM_REMOVED
    > = {
      eventId: 'evt-5',
      eventType: NOTIFICATION_EVENT_TYPES.TEACHER_CURRICULUM_REMOVED,
      occurredAt,
      payload: {
        sectionId: 2,
        sectionName: 'Section A',
        academicYear: '2026/2027',
        teacherId: 20,
        curriculumId: 3,
        actorUserId: 1,
      },
    };

    const recipients = await resolver.resolveRecipientUserIds(event);

    expect(recipients).toEqual([20]);
    expect(prismaMocks.teacher.findMany).toHaveBeenCalledWith({
      where: {
        userId: { in: [20] },
        archivedAt: null,
        user: { archivedAt: null },
      },
      select: { userId: true },
    });
  });

  it('resolves active student for student.created', async () => {
    const { prismaMocks, resolver } = createHarness();
    prismaMocks.student.findMany.mockResolvedValue([{ userId: 50 }]);

    const event: NotificationDomainEvent<
      typeof NOTIFICATION_EVENT_TYPES.STUDENT_CREATED
    > = {
      eventId: 'evt-6',
      eventType: NOTIFICATION_EVENT_TYPES.STUDENT_CREATED,
      occurredAt,
      payload: {
        studentId: 50,
        actorUserId: 1,
      },
    };

    const recipients = await resolver.resolveRecipientUserIds(event);

    expect(recipients).toEqual([50]);
    expect(prismaMocks.student.findMany).toHaveBeenCalledWith({
      where: {
        userId: { in: [50] },
        archivedAt: null,
        user: { archivedAt: null },
      },
      select: { userId: true },
    });
  });
});
