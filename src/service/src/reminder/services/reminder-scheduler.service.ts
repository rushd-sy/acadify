import {
  Inject,
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnModuleDestroy,
} from '@nestjs/common';
import { ReminderRepository } from '../data/reminder.repository';
import {
  REMINDER_SCHEDULER_CONFIG_TOKEN,
  REMINDER_SYSTEM_ACTOR_ID,
  ReminderStatus,
} from '../domain/reminder.constants';
import {
  CreateOneTimeReminderProps,
  ReminderDomain,
} from '../domain/reminder.domain';
import type { ReminderSchedulerConfig } from '../reminder.config';
import { ReminderDispatcherService } from './reminder-dispatcher.service';

export interface TriggerDueRemindersResult {
  claimedCount: number;
  completedCount: number;
  retriedCount: number;
  failedCount: number;
}

@Injectable()
export class ReminderSchedulerService
  implements OnApplicationBootstrap, OnModuleDestroy
{
  private readonly logger = new Logger(ReminderSchedulerService.name);
  private pollTimer: ReturnType<typeof setTimeout> | null = null;
  private isShuttingDown = false;
  private readonly activeRuns = new Set<Promise<TriggerDueRemindersResult>>();

  constructor(
    @Inject(REMINDER_SCHEDULER_CONFIG_TOKEN)
    private readonly config: ReminderSchedulerConfig,
    private readonly reminderRepository: ReminderRepository,
    private readonly dispatcher: ReminderDispatcherService,
  ) {}

  onApplicationBootstrap(): void {
    if (!this.config.enabled) {
      this.logger.log('One-time reminder scheduler polling is disabled.');
      return;
    }

    this.isShuttingDown = false;
    this.logger.log(
      `Starting one-time reminder scheduler (pollIntervalMs=${this.config.pollIntervalMs}, batchSize=${this.config.batchSize}, processingTimeoutMs=${this.config.processingTimeoutMs}, maxAttempts=${this.config.maxAttempts})`,
    );
    this.scheduleNextTick(0);
  }

  async onModuleDestroy(): Promise<void> {
    this.isShuttingDown = true;

    if (this.pollTimer) {
      clearTimeout(this.pollTimer);
      this.pollTimer = null;
    }

    if (this.activeRuns.size > 0) {
      await Promise.allSettled(Array.from(this.activeRuns));
    }
  }

  async scheduleOneTime(
    input: CreateOneTimeReminderProps,
    createdBy: number,
  ): Promise<ReminderDomain> {
    const reminder = ReminderDomain.createOneTime(input, createdBy);
    const saved = await this.reminderRepository.create(reminder);

    this.logger.log(
      `Scheduled one-time reminder id=${saved.id} type="${saved.type}" scheduledAt=${saved.scheduledAt.toISOString()}`,
    );

    return saved;
  }

  async triggerDueReminders(
    asOf: Date = new Date(),
  ): Promise<TriggerDueRemindersResult> {
    const run = this.executeDueReminders(asOf);
    this.activeRuns.add(run);

    try {
      return await run;
    } finally {
      this.activeRuns.delete(run);
    }
  }

  private async executeDueReminders(
    asOf: Date,
  ): Promise<TriggerDueRemindersResult> {
    const dueReminders = await this.reminderRepository.claimDueOneTimeReminders(
      asOf,
      this.config.batchSize,
      REMINDER_SYSTEM_ACTOR_ID,
      this.config.processingTimeoutMs,
      this.config.maxAttempts,
    );

    let completedCount = 0;
    let retriedCount = 0;
    let failedCount = 0;

    for (const reminder of dueReminders) {
      const dispatchedAt = new Date();

      try {
        await this.dispatcher.dispatch(reminder, { dispatchedAt });

        const executedAt = new Date();
        await this.persistExecutionOutcomeSafely(
          reminder.id,
          ReminderStatus.COMPLETED,
          () =>
            this.reminderRepository.markCompleted(
              reminder.id,
              REMINDER_SYSTEM_ACTOR_ID,
              executedAt,
            ),
        );
        completedCount += 1;

        this.logger.log(
          `Executed one-time reminder id=${reminder.id} type="${reminder.type}" attempt=${reminder.attemptCount}/${this.config.maxAttempts} scheduledAt=${reminder.scheduledAt.toISOString()} executedAt=${executedAt.toISOString()}`,
        );
      } catch (error: unknown) {
        const executedAt = new Date();
        const errorMessage = this.formatErrorMessage(error);
        if (reminder.attemptCount < this.config.maxAttempts) {
          await this.persistExecutionOutcomeSafely(
            reminder.id,
            ReminderStatus.PENDING,
            () =>
              this.reminderRepository.markForRetry(
                reminder.id,
                errorMessage,
                REMINDER_SYSTEM_ACTOR_ID,
              ),
          );
          retriedCount += 1;

          this.logger.warn(
            `Retrying one-time reminder id=${reminder.id} type="${reminder.type}" attempt=${reminder.attemptCount}/${this.config.maxAttempts} scheduledAt=${reminder.scheduledAt.toISOString()}: ${errorMessage}`,
          );
        } else {
          await this.persistExecutionOutcomeSafely(
            reminder.id,
            ReminderStatus.FAILED,
            () =>
              this.reminderRepository.markFailed(
                reminder.id,
                errorMessage,
                REMINDER_SYSTEM_ACTOR_ID,
                executedAt,
              ),
          );
          failedCount += 1;

          this.logger.error(
            `Failed one-time reminder id=${reminder.id} type="${reminder.type}" attempt=${reminder.attemptCount}/${this.config.maxAttempts} scheduledAt=${reminder.scheduledAt.toISOString()}: ${errorMessage}`,
            error instanceof Error ? error.stack : undefined,
          );
        }
      }
    }

    return {
      claimedCount: dueReminders.length,
      completedCount,
      retriedCount,
      failedCount,
    };
  }

  private async persistExecutionOutcomeSafely(
    id: number,
    targetStatus:
      | ReminderStatus.COMPLETED
      | ReminderStatus.PENDING
      | ReminderStatus.FAILED,
    persist: () => Promise<ReminderDomain | null>,
  ): Promise<void> {
    try {
      const updated = await persist();
      if (!updated) {
        this.logger.warn(
          `Could not mark reminder id=${id} as ${targetStatus} (record may have been archived or transitioned externally).`,
        );
      }
    } catch (error: unknown) {
      this.logger.error(
        `Failed to persist ${targetStatus} status for reminder id=${id}: ${this.formatErrorMessage(error)}`,
        error instanceof Error ? error.stack : undefined,
      );
    }
  }

  private scheduleNextTick(delayMs: number): void {
    if (this.isShuttingDown || this.pollTimer) {
      return;
    }

    this.pollTimer = setTimeout(() => {
      this.pollTimer = null;
      void this.runPollCycle();
    }, delayMs);

    this.pollTimer.unref?.();
  }

  private async runPollCycle(): Promise<void> {
    if (this.isShuttingDown) {
      return;
    }

    try {
      if (this.activeRuns.size === 0) {
        await this.triggerDueReminders();
      }
    } catch (error: unknown) {
      this.logger.error(
        `Failed to poll due reminders: ${this.formatErrorMessage(error)}`,
        error instanceof Error ? error.stack : undefined,
      );
    } finally {
      if (!this.isShuttingDown) {
        this.scheduleNextTick(this.config.pollIntervalMs);
      }
    }
  }

  private formatErrorMessage(error: unknown): string {
    if (error instanceof Error) {
      return ReminderDomain.normalizeError(error.message);
    }
    return ReminderDomain.normalizeError(String(error));
  }
}
