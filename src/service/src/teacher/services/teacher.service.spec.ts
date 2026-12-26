jest.mock('amqp-connection-manager', () => ({ connect: jest.fn() }));

import { UserDomain } from '../../auth/domain/user.domain';
import {
  NOTIFICATION_EVENT_TYPES,
  type NotificationEventPublisher,
} from '../../notification/events';
import type { TeacherRepository } from '../data/teacher.repository';
import { TeacherDomain } from '../domain/teacher.domain';
import type { TeacherMapper } from '../mappers/teacher.mapper';
import { TeacherService } from './teacher.service';

describe('TeacherService (event publishing)', () => {
  it('publishes teacher.created with thin payload after DB creation succeeds', async () => {
    const user = UserDomain.fromPersistence({
      id: 60,
      firstName: 'Tariq',
      lastName: 'Mansour',
      email: 'tariq@example.com',
      phoneNumber: '+963911111111',
      hashedPassword: 'hashed-password',
      createdBy: 1,
      createdAt: new Date(),
    });
    const teacher = TeacherDomain.fromPersistence({
      user,
      degree: 'PhD Physics',
      createdBy: 1,
      createdAt: new Date(),
    });

    const repository = {
      createTeacherWithUser: jest.fn().mockResolvedValue(teacher),
    } as unknown as TeacherRepository;
    const mapper = {
      toDomainFromCreateDto: jest.fn().mockReturnValue(teacher),
      toTeacherDto: jest.fn().mockReturnValue({ id: 60 }),
    } as unknown as TeacherMapper;
    const publishMock = jest
      .fn<Promise<void>, [string, unknown]>()
      .mockResolvedValue(undefined);
    const publisher = {
      publish: publishMock,
    } as unknown as NotificationEventPublisher;

    const service = new TeacherService(repository, mapper, publisher);

    await service.createTeacher(
      {
        firstName: 'Tariq',
        lastName: 'Mansour',
        email: 'tariq@example.com',
        phoneNumber: '+963911111111',
        hashedPassword: 'hashed-password',
        degree: 'PhD Physics',
      },
      1,
    );

    expect(publishMock).toHaveBeenCalledWith(
      NOTIFICATION_EVENT_TYPES.TEACHER_CREATED,
      {
        teacherId: 60,
        actorUserId: 1,
      },
    );
  });
});
