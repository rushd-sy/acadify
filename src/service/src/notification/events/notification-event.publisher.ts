import { Injectable, Logger } from '@nestjs/common';
import { MessagingService } from '../../messaging/messaging.service';
import {
  NOTIFICATION_EVENT_TYPES,
  type NotificationEventType,
} from './notification-event.constants';
import {
  createNotificationEvent,
  type ExamDeletedEventPayload,
  type ExamSectionAssignedEventPayload,
  type ExamSectionRemovedEventPayload,
  type ExamUpdatedEventPayload,
  type NotificationEventPayloadMap,
  type StudentCreatedEventPayload,
  type TeacherCreatedEventPayload,
  type TeacherCurriculumAssignedEventPayload,
  type TeacherCurriculumRemovedEventPayload,
} from './notification-event.types';

@Injectable()
export class NotificationEventPublisher {
  private readonly logger = new Logger(NotificationEventPublisher.name);

  constructor(private readonly messagingService: MessagingService) {}

  async publishExamSectionAssigned(
    payload: ExamSectionAssignedEventPayload,
  ): Promise<void> {
    await this.publishEvent(
      NOTIFICATION_EVENT_TYPES.EXAM_SECTION_ASSIGNED,
      payload,
    );
  }

  async publishExamUpdated(payload: ExamUpdatedEventPayload): Promise<void> {
    await this.publishEvent(NOTIFICATION_EVENT_TYPES.EXAM_UPDATED, payload);
  }

  async publishExamDeleted(payload: ExamDeletedEventPayload): Promise<void> {
    await this.publishEvent(NOTIFICATION_EVENT_TYPES.EXAM_DELETED, payload);
  }

  async publishExamSectionRemoved(
    payload: ExamSectionRemovedEventPayload,
  ): Promise<void> {
    await this.publishEvent(
      NOTIFICATION_EVENT_TYPES.EXAM_SECTION_REMOVED,
      payload,
    );
  }

  async publishTeacherCurriculumAssigned(
    payload: TeacherCurriculumAssignedEventPayload,
  ): Promise<void> {
    await this.publishEvent(
      NOTIFICATION_EVENT_TYPES.TEACHER_CURRICULUM_ASSIGNED,
      payload,
    );
  }

  async publishTeacherCurriculumRemoved(
    payload: TeacherCurriculumRemovedEventPayload,
  ): Promise<void> {
    await this.publishEvent(
      NOTIFICATION_EVENT_TYPES.TEACHER_CURRICULUM_REMOVED,
      payload,
    );
  }

  async publishStudentCreated(
    payload: StudentCreatedEventPayload,
  ): Promise<void> {
    await this.publishEvent(NOTIFICATION_EVENT_TYPES.STUDENT_CREATED, payload);
  }

  async publishTeacherCreated(
    payload: TeacherCreatedEventPayload,
  ): Promise<void> {
    await this.publishEvent(NOTIFICATION_EVENT_TYPES.TEACHER_CREATED, payload);
  }

  private async publishEvent<TEventType extends NotificationEventType>(
    eventType: TEventType,
    payload: NotificationEventPayloadMap[TEventType],
  ): Promise<void> {
    const event = createNotificationEvent(eventType, payload);

    try {
      await this.messagingService.publish(eventType, event, {
        mandatory: false,
      });
    } catch (error: unknown) {
      const errorMessage =
        error instanceof Error ? error.message : String(error);
      this.logger.error(
        `Failed to publish notification event "${eventType}" (eventId=${event.eventId}): ${errorMessage}`,
      );
    }
  }
}
