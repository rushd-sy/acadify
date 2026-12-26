jest.mock('amqp-connection-manager', () => ({ connect: jest.fn() }));

import { UserDomain } from '../../auth/domain/user.domain';
import {
  NOTIFICATION_EVENT_TYPES,
  type NotificationEventPublisher,
} from '../../notification/events';
import type { StudentRepository } from '../data/student.repository';
import { StudentDomain } from '../domain/student.domain';
import type { StudentMapper } from '../mappers/student.mapper';
import { StudentService } from './student.service';

describe('StudentService (event publishing)', () => {
  it('publishes student.created with thin payload after DB creation succeeds', async () => {
    const user = UserDomain.fromPersistence({
      id: 50,
      firstName: 'Lina',
      lastName: 'Khoury',
      email: 'lina@example.com',
      phoneNumber: '+963900000000',
      hashedPassword: 'hashed-password',
      createdBy: 1,
      createdAt: new Date(),
    });
    const student = StudentDomain.fromPersistence({
      userId: 50,
      user,
      createdBy: 1,
      createdAt: new Date(),
    });

    const repository = {
      createStudentWithUser: jest.fn().mockResolvedValue(student),
    } as unknown as StudentRepository;
    const mapper = {
      toDomainFromCreateDto: jest.fn().mockReturnValue(student),
      toStudentDto: jest.fn().mockReturnValue({ id: 50 }),
    } as unknown as StudentMapper;
    const publishMock = jest
      .fn<Promise<void>, [string, unknown]>()
      .mockResolvedValue(undefined);
    const publisher = {
      publish: publishMock,
    } as unknown as NotificationEventPublisher;

    const service = new StudentService(repository, mapper, publisher);

    await service.createStudent(
      {
        firstName: 'Lina',
        lastName: 'Khoury',
        email: 'lina@example.com',
        phoneNumber: '+963900000000',
        hashedPassword: 'hashed-password',
      },
      1,
    );

    expect(publishMock).toHaveBeenCalledWith(
      NOTIFICATION_EVENT_TYPES.STUDENT_CREATED,
      {
        studentId: 50,
        actorUserId: 1,
      },
    );
  });
});
