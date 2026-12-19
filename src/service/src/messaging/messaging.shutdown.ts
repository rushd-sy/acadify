import type { INestApplicationContext } from '@nestjs/common';
import { Logger } from '@nestjs/common';
import type { MessagingConfig } from './interfaces/messaging.interfaces';
import { MESSAGING_CONFIG_TOKEN } from './messaging.constants';
import { logSafeDiagnostic } from './messaging.diagnostics';
import { MessagingService } from './messaging.service';

export interface MessagingGracefulShutdownOptions {
  signals?: NodeJS.Signals[];
}

const DEFAULT_SHUTDOWN_SIGNALS: readonly NodeJS.Signals[] = [
  'SIGTERM',
  'SIGINT',
];

const configuredApps = new WeakSet<INestApplicationContext>();

/**
 * Installs an idempotent graceful-shutdown wrapper on a Nest application
 * context so both programmatic `app.close()` calls and OS termination signals
 * drain active RabbitMQ consumers and outstanding publisher confirms before
 * NestJS invokes `onModuleDestroy()` on dependent feature services.
 */
export function enableMessagingGracefulShutdown(
  app: INestApplicationContext,
  options: MessagingGracefulShutdownOptions = {},
): INestApplicationContext {
  if (configuredApps.has(app)) {
    return app;
  }
  configuredApps.add(app);

  const logger = new Logger('MessagingShutdown');
  let messagingService: MessagingService | null = null;
  let messagingConfig:
    | Pick<MessagingConfig, 'url' | 'sanitizedUrl'>
    | undefined;
  try {
    messagingService = app.get(MessagingService, { strict: false });
  } catch {
    messagingService = null;
  }
  try {
    messagingConfig = app.get<MessagingConfig>(MESSAGING_CONFIG_TOKEN, {
      strict: false,
    });
  } catch {
    messagingConfig = undefined;
  }

  const originalClose = app.close.bind(app) as (
    signal?: string,
  ) => Promise<void>;
  let closePromise: Promise<void> | null = null;

  const signalHandlers = new Map<NodeJS.Signals, () => void>();
  const cleanupSignalListeners = (): void => {
    for (const [signal, handler] of signalHandlers) {
      process.removeListener(signal, handler);
    }
    signalHandlers.clear();
  };

  const closeWithDrain = (signal?: string): Promise<void> => {
    if (!closePromise) {
      closePromise = (async () => {
        try {
          if (messagingService) {
            await messagingService.beginShutdownDrain();
          }
        } catch (err: unknown) {
          logSafeDiagnostic(
            logger,
            'error',
            'Error while draining messaging infrastructure prior to Nest teardown',
            {
              ...(messagingConfig ? { config: messagingConfig } : {}),
              err,
            },
          );
        } finally {
          try {
            await originalClose(signal);
          } finally {
            // Keep signal handlers installed throughout drain and teardown so
            // repeated SIGTERM/SIGINT signals reuse closePromise instead of
            // falling back to default immediate termination.
            cleanupSignalListeners();
          }
        }
      })();
    }
    return closePromise;
  };

  (
    app as INestApplicationContext & {
      close: (signal?: string) => Promise<void>;
    }
  ).close = closeWithDrain;

  const signals = Array.from(
    new Set(options.signals ?? DEFAULT_SHUTDOWN_SIGNALS),
  );
  for (const signal of signals) {
    const handler = (): void => {
      void closeWithDrain(signal).catch((err: unknown) => {
        logSafeDiagnostic(
          logger,
          'error',
          'Graceful shutdown failed on termination signal',
          {
            ...(messagingConfig ? { config: messagingConfig } : {}),
            err,
          },
        );
      });
    };
    signalHandlers.set(signal, handler);
    process.on(signal, handler);
  }

  return app;
}
