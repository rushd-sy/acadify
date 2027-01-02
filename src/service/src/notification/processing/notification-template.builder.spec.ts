import 'reflect-metadata';
import { NotificationType } from 'dtos';
import type { PrismaService } from '../../prisma/prisma.service';
import { NOTIFICATION_EVENT_TYPES } from '../events/notification-event.constants';
import type { NotificationDomainEvent } from '../events/notification-event.types';
import { NotificationTemplateBuilder } from './notification-template.builder';

describe('NotificationTemplateBuilder', () => {
  const occurredAt = '2026-12-26T10:00:00.000Z';

  function createHarness() {
    const prismaMocks = {
      section: {
        findUnique: jest.fn(),
      },
      curriculum: {
        findUnique: jest.fn(),
      },
      user: {
        findFirst: jest.fn(),
      },
    };

    const builder = new NotificationTemplateBuilder(
      prismaMocks as unknown as PrismaService,
    );

    return { prismaMocks, builder };
  }

  it('builds EXAM_SCHEDULED template for exam.section.assigned without listing other sections', async () => {
    const { builder } = createHarness();
    const event: NotificationDomainEvent<
      typeof NOTIFICATION_EVENT_TYPES.EXAM_SECTION_ASSIGNED
    > = {
      eventId: 'evt-1',
      eventType: NOTIFICATION_EVENT_TYPES.EXAM_SECTION_ASSIGNED,
      occurredAt,
      payload: {
        examId: 5,
        examTitle: 'Midterm Math',
        examDate: '2026-05-10T09:00:00.000Z',
        curriculumId: 3,
        sections: [
          {
            sectionId: 10,
            sectionName: 'Grade 10 - A',
            startAt: '2026-05-10T09:00:00.000Z',
            duration: 90,
          },
          {
            sectionId: 11,
            sectionName: 'Grade 10 - B',
            startAt: '2026-05-10T09:00:00.000Z',
            duration: 90,
          },
        ],
        actorUserId: 1,
      },
    };

    const template = await builder.build(event);

    expect(template.type).toBe(NotificationType.EXAM_SCHEDULED);
    expect(template.title).toBe('New exam scheduled');
    expect(template.message).toBe(
      'Exam "Midterm Math" has been scheduled on 2026-05-10.',
    );
  });

  it('builds EXAM_UPDATED template listing readable changed fields', async () => {
    const { builder } = createHarness();
    const event: NotificationDomainEvent<
      typeof NOTIFICATION_EVENT_TYPES.EXAM_UPDATED
    > = {
      eventId: 'evt-2',
      eventType: NOTIFICATION_EVENT_TYPES.EXAM_UPDATED,
      occurredAt,
      payload: {
        examId: 5,
        examTitle: 'Midterm Math',
        examDate: '2026-05-12T09:00:00.000Z',
        curriculumId: 3,
        minScore: 0,
        maxScore: 100,
        changedFields: ['date', 'maxScore'],
        actorUserId: 1,
      },
    };

    const template = await builder.build(event);

    expect(template.type).toBe(NotificationType.EXAM_UPDATED);
    expect(template.title).toBe('Exam updated');
    expect(template.message).toBe(
      'Exam "Midterm Math" has been updated (date, maximum score).',
    );
  });

  it('builds EXAM_CANCELLED template for exam.deleted', async () => {
    const { builder } = createHarness();
    const event: NotificationDomainEvent<
      typeof NOTIFICATION_EVENT_TYPES.EXAM_DELETED
    > = {
      eventId: 'evt-3',
      eventType: NOTIFICATION_EVENT_TYPES.EXAM_DELETED,
      occurredAt,
      payload: {
        examId: 5,
        examTitle: 'Midterm Math',
        examDate: '2026-05-12T09:00:00.000Z',
        curriculumId: 3,
        sectionIds: [10],
        recipientUserIds: [101],
        actorUserId: 1,
      },
    };

    const template = await builder.build(event);

    expect(template.type).toBe(NotificationType.EXAM_CANCELLED);
    expect(template.title).toBe('Exam cancelled');
    expect(template.message).toBe(
      'Exam "Midterm Math" scheduled for 2026-05-12 has been cancelled.',
    );
  });

  it('builds EXAM_SECTION_REMOVED template using section name from DB', async () => {
    const { prismaMocks, builder } = createHarness();
    prismaMocks.section.findUnique.mockResolvedValue({ name: 'Grade 10 - A' });

    const event: NotificationDomainEvent<
      typeof NOTIFICATION_EVENT_TYPES.EXAM_SECTION_REMOVED
    > = {
      eventId: 'evt-4',
      eventType: NOTIFICATION_EVENT_TYPES.EXAM_SECTION_REMOVED,
      occurredAt,
      payload: {
        examId: 5,
        examTitle: 'Midterm Math',
        examDate: '2026-05-12T09:00:00.000Z',
        curriculumId: 3,
        sectionId: 10,
        recipientUserIds: [101],
        actorUserId: 1,
      },
    };

    const template = await builder.build(event);

    expect(template.type).toBe(NotificationType.EXAM_SECTION_REMOVED);
    expect(template.message).toBe(
      'Section "Grade 10 - A" has been removed from exam "Midterm Math".',
    );
  });

  it('builds TEACHER_CURRICULUM_ASSIGNED and TEACHER_CURRICULUM_REMOVED templates with curriculum name', async () => {
    const { prismaMocks, builder } = createHarness();
    prismaMocks.curriculum.findUnique.mockResolvedValue({ name: 'Physics' });

    const assignedTemplate = await builder.build({
      eventId: 'evt-5',
      eventType: NOTIFICATION_EVENT_TYPES.TEACHER_CURRICULUM_ASSIGNED,
      occurredAt,
      payload: {
        sectionId: 10,
        sectionName: 'Grade 10 - A',
        academicYear: '2026/2027',
        teacherId: 20,
        curriculumId: 3,
        actorUserId: 1,
      },
    });

    expect(assignedTemplate.type).toBe(
      NotificationType.TEACHER_CURRICULUM_ASSIGNED,
    );
    expect(assignedTemplate.message).toBe(
      'You have been assigned to teach "Physics" for section "Grade 10 - A" (2026/2027).',
    );

    prismaMocks.curriculum.findUnique.mockResolvedValue(null);
    const removedTemplate = await builder.build({
      eventId: 'evt-6',
      eventType: NOTIFICATION_EVENT_TYPES.TEACHER_CURRICULUM_REMOVED,
      occurredAt,
      payload: {
        sectionId: 10,
        sectionName: 'Grade 10 - A',
        academicYear: '2026/2027',
        teacherId: 20,
        curriculumId: 3,
        actorUserId: 1,
      },
    });

    expect(removedTemplate.type).toBe(
      NotificationType.TEACHER_CURRICULUM_REMOVED,
    );
    expect(removedTemplate.message).toBe(
      'You have been removed from teaching curriculum #3 for section "Grade 10 - A" (2026/2027).',
    );
  });

  it('builds STUDENT_CREATED and TEACHER_CREATED welcome templates fetching active user name from DB', async () => {
    const { prismaMocks, builder } = createHarness();
    prismaMocks.user.findFirst.mockResolvedValue({
      firstName: 'Lina',
      lastName: 'Khoury',
    });

    const studentTemplate = await builder.build({
      eventId: 'evt-7',
      eventType: NOTIFICATION_EVENT_TYPES.STUDENT_CREATED,
      occurredAt,
      payload: {
        studentId: 50,
        actorUserId: 1,
      },
    });

    expect(studentTemplate.type).toBe(NotificationType.STUDENT_CREATED);
    expect(studentTemplate.title).toBe('Welcome to Acadify');
    expect(studentTemplate.message).toBe(
      'Welcome, Lina Khoury! Your student account has been created.',
    );

    prismaMocks.user.findFirst.mockResolvedValue(null);
    const teacherTemplate = await builder.build({
      eventId: 'evt-8',
      eventType: NOTIFICATION_EVENT_TYPES.TEACHER_CREATED,
      occurredAt,
      payload: {
        teacherId: 60,
        actorUserId: 1,
      },
    });

    expect(teacherTemplate.type).toBe(NotificationType.TEACHER_CREATED);
    expect(teacherTemplate.message).toBe(
      'Welcome to Acadify! Your teacher account has been created.',
    );
  });
});
