// Jest CJS runtime cannot load ESM-only promise-breaker@7.0.0 without transformIgnorePatterns changes;
// provide a faithful CJS shim for ChannelWrapper.addCallback inside this test file.
jest.mock('promise-breaker', () => ({
  __esModule: true,
  addCallback(
    done: ((err: unknown, result?: unknown) => void) | undefined,
    promiseOrFn: Promise<unknown> | (() => unknown),
  ) {
    const p =
      typeof promiseOrFn === 'function'
        ? Promise.resolve(promiseOrFn())
        : promiseOrFn;
    if (done) {
      p.then(
        (answer) => done(null, answer),
        (err) => done(err, undefined),
      );
      return undefined;
    }
    return p;
  },
}));

import { ChildProcess, spawn } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import type { AmqpConnectionManager } from 'amqp-connection-manager';
import { Test, TestingModule } from '@nestjs/testing';
import {
  MESSAGING_CONFIG_TOKEN,
  MessagingConfig,
  MessagingModule,
} from '../src/messaging';
import { loadMessagingConfig } from '../src/messaging/messaging.config';
import { RabbitMqConnectionManager } from '../src/messaging/rabbitmq-connection.manager';

interface StalledServerFixture {
  port: number;
  acceptedCount: () => number;
  openSocketCount: () => number;
  waitForFirstSocket: (timeoutMs?: number) => Promise<void>;
  waitForAllSocketsClosed: (timeoutMs?: number) => Promise<void>;
  close: () => Promise<void>;
}

async function createStalledAmqpServer(): Promise<StalledServerFixture> {
  const activeSockets = new Set<net.Socket>();
  let totalAccepted = 0;
  let onFirstAccept: (() => void) | null = null;
  let onAllClosed: (() => void) | null = null;

  const server = net.createServer((socket) => {
    totalAccepted += 1;
    activeSockets.add(socket);
    // Read client protocol header and hold socket open without sending Connection.Start.
    socket.on('data', () => undefined);
    socket.on('error', () => undefined);
    socket.on('close', () => {
      activeSockets.delete(socket);
      if (activeSockets.size === 0) {
        onAllClosed?.();
        onAllClosed = null;
      }
    });

    if (onFirstAccept) {
      const notify = onFirstAccept;
      onFirstAccept = null;
      notify();
    }
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.removeListener('error', reject);
      resolve();
    });
  });

  const address = server.address() as net.AddressInfo;

  return {
    port: address.port,
    acceptedCount: () => totalAccepted,
    openSocketCount: () => activeSockets.size,
    waitForFirstSocket: (timeoutMs = 2000) => {
      if (totalAccepted > 0) {
        return Promise.resolve();
      }
      return new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          onFirstAccept = null;
          reject(new Error(`Timed out waiting ${timeoutMs}ms for TCP accept`));
        }, timeoutMs);
        onFirstAccept = () => {
          clearTimeout(timer);
          resolve();
        };
      });
    },
    waitForAllSocketsClosed: (timeoutMs = 2000) => {
      if (activeSockets.size === 0) {
        return Promise.resolve();
      }
      return new Promise<void>((resolve, reject) => {
        const timer = setTimeout(() => {
          onAllClosed = null;
          reject(
            new Error(
              `Timed out waiting ${timeoutMs}ms for all server sockets to close`,
            ),
          );
        }, timeoutMs);
        onAllClosed = () => {
          clearTimeout(timer);
          resolve();
        };
      });
    },
    close: async () => {
      for (const socket of activeSockets) {
        socket.destroy();
      }
      activeSockets.clear();
      await new Promise<void>((resolve) => {
        server.close(() => resolve());
      });
    },
  };
}

async function waitMs(ms: number): Promise<void> {
  await new Promise<void>((resolve) => setTimeout(resolve, ms));
}

describe('Messaging transport teardown (e2e)', () => {
  const serversToClose: StalledServerFixture[] = [];
  const appsToClose: TestingModule[] = [];
  const childrenToCleanup: ChildProcess[] = [];

  afterEach(async () => {
    const errors: unknown[] = [];
    jest.restoreAllMocks();
    while (childrenToCleanup.length > 0) {
      const child = childrenToCleanup.pop();
      if (child && child.exitCode === null && child.signalCode === null) {
        try {
          let cleanupTimer: NodeJS.Timeout | undefined;
          const settled = new Promise<void>((resolve) => {
            const onDone = (): void => {
              child.removeListener('exit', onDone);
              child.removeListener('error', onDone);
              resolve();
            };
            child.once('exit', onDone);
            child.once('error', onDone);
          });
          const killed = child.kill('SIGKILL');
          if (killed) {
            await Promise.race([
              settled,
              new Promise<void>((resolve) => {
                cleanupTimer = setTimeout(resolve, 2000);
              }),
            ]).finally(() => {
              if (cleanupTimer) {
                clearTimeout(cleanupTimer);
              }
            });
          }
        } catch (err: unknown) {
          errors.push(err);
        }
      }
    }
    while (appsToClose.length > 0) {
      const app = appsToClose.pop();
      if (app) {
        try {
          await app.close();
        } catch (err: unknown) {
          errors.push(err);
        }
      }
    }
    while (serversToClose.length > 0) {
      const server = serversToClose.pop();
      if (server) {
        try {
          await server.close();
        } catch (err: unknown) {
          errors.push(err);
        }
      }
    }
    if (errors.length > 0) {
      throw new AggregateError(
        errors,
        'Transport teardown test cleanup encountered failure(s)',
      );
    }
  });

  // Note: Specific TLS (amqps://) broker handshake and dual-Node runtime
  // matrix verification are deferred to Phase 08 coverage.

  it('aborts a stalled AMQP open promptly via AbortSignal, closes the socket, and suppresses post-close retry', async () => {
    const server = await createStalledAmqpServer();
    serversToClose.push(server);

    const config: MessagingConfig = loadMessagingConfig({
      RABBITMQ_URL: `amqp://guest:guest@127.0.0.1:${server.port}/%2F`,
      RABBITMQ_PUBLISH_TIMEOUT_MS: '5000',
      RABBITMQ_RECONNECT_INTERVAL_MS: '200',
    });

    const app = await Test.createTestingModule({
      imports: [MessagingModule],
    })
      .overrideProvider(MESSAGING_CONFIG_TOKEN)
      .useValue(config)
      .compile();
    appsToClose.push(app);

    await app.init();
    await server.waitForFirstSocket();

    const connectionManager = app.get(RabbitMqConnectionManager);
    const internalAmqpManager = (
      connectionManager as unknown as {
        connectionManager: AmqpConnectionManager | null;
      }
    ).connectionManager;

    const connectFailedErrors: string[] = [];
    internalAmqpManager?.on('connectFailed', ({ err }) => {
      connectFailedErrors.push(err.message);
    });

    const startedCloseAt = Date.now();
    await app.close();
    appsToClose.pop();
    await server.waitForAllSocketsClosed(1000);
    const closeElapsedMs = Date.now() - startedCloseAt;

    expect(server.openSocketCount()).toBe(0);
    expect(closeElapsedMs).toBeLessThan(1000);
    expect(
      connectFailedErrors.some((msg) => msg.toLowerCase().includes('abort')),
    ).toBe(true);

    // Observe past reconnectIntervalMs to confirm no post-close retry occurs.
    const acceptedBeforeWait = server.acceptedCount();
    await waitMs(350);
    expect(server.acceptedCount()).toBe(acceptedBeforeWait);
  });

  it('distinguishes failure of AbortSignal forwarding from a stalled AMQP open', async () => {
    const server = await createStalledAmqpServer();
    serversToClose.push(server);

    const originalNetConnect: (...args: unknown[]) => net.Socket = net.connect;
    jest.spyOn(net, 'connect').mockImplementation((...args: unknown[]) => {
      const [optionsOrPort, ...rest] = args;
      if (typeof optionsOrPort === 'object' && optionsOrPort !== null) {
        const cloned = { ...(optionsOrPort as Record<string, unknown>) };
        delete cloned.signal;
        return Reflect.apply<typeof net, unknown[], net.Socket>(
          originalNetConnect,
          net,
          [cloned, ...rest],
        );
      }
      return Reflect.apply<typeof net, unknown[], net.Socket>(
        originalNetConnect,
        net,
        [optionsOrPort, ...rest],
      );
    });

    const config: MessagingConfig = loadMessagingConfig({
      RABBITMQ_URL: `amqp://guest:guest@127.0.0.1:${server.port}/%2F`,
      RABBITMQ_PUBLISH_TIMEOUT_MS: '400',
      RABBITMQ_RECONNECT_INTERVAL_MS: '150',
    });

    const app = await Test.createTestingModule({
      imports: [MessagingModule],
    })
      .overrideProvider(MESSAGING_CONFIG_TOKEN)
      .useValue(config)
      .compile();
    appsToClose.push(app);

    await app.init();
    await server.waitForFirstSocket();

    const connectionManager = app.get(RabbitMqConnectionManager);
    const internalAmqpManager = (
      connectionManager as unknown as {
        connectionManager: AmqpConnectionManager | null;
      }
    ).connectionManager;

    const connectFailedErrors: string[] = [];
    internalAmqpManager?.on('connectFailed', ({ err }) => {
      connectFailedErrors.push(err.message);
    });

    // Without AbortSignal forwarding, onModuleDestroy() returns after its 50ms
    // abort wait while the socket stays open until handshakeTimeoutMs (400ms).
    await app.close();
    appsToClose.pop();

    await waitMs(80);
    const socketStillOpenAfterAbort = server.openSocketCount();
    expect(socketStillOpenAfterAbort).toBe(1);

    await server.waitForAllSocketsClosed(1500);
    expect(server.openSocketCount()).toBe(0);
    expect(connectFailedErrors.some((msg) => msg.includes('ETIMEDOUT'))).toBe(
      true,
    );

    const acceptedBeforeWait = server.acceptedCount();
    await waitMs(250);
    expect(server.acceptedCount()).toBe(acceptedBeforeWait);
  });

  it('exits a real Node child process before an external deadline after closing a stalled open', async () => {
    const serviceRoot = path.resolve(__dirname, '..');
    const childScript = `
      const net = require('node:net');
      const { RabbitMqConnectionManager } = require('./src/messaging/rabbitmq-connection.manager');
      const { loadMessagingConfig } = require('./src/messaging/messaging.config');

      (async () => {
        const srv = net.createServer((sock) => {
          sock.on('data', () => {});
          sock.on('error', () => {});
        });
        await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
        const { port } = srv.address();

        let accepted = false;
        let onAccept;
        srv.on('connection', () => {
          accepted = true;
          onAccept?.();
        });

        const config = loadMessagingConfig({
          RABBITMQ_URL: 'amqp://guest:guest@127.0.0.1:' + port + '/%2F',
          RABBITMQ_PUBLISH_TIMEOUT_MS: '10000',
          RABBITMQ_RECONNECT_INTERVAL_MS: '250',
        });

        const manager = new RabbitMqConnectionManager(config);
        manager.onModuleInit();

        if (!accepted) {
          await new Promise((resolve) => {
            onAccept = resolve;
          });
        }

        await manager.onModuleDestroy();
        await new Promise((resolve) => srv.close(resolve));
      })().catch((err) => {
        console.error(err);
        process.exitCode = 1;
      });
    `;

    const child = spawn(
      process.execPath,
      ['-r', 'ts-node/register', '-e', childScript],
      {
        cwd: serviceRoot,
        stdio: ['ignore', 'pipe', 'pipe'],
      },
    );
    childrenToCleanup.push(child);

    let stderr = '';
    child.stderr.on('data', (chunk: Buffer) => {
      stderr += chunk.toString('utf8');
    });

    const externalDeadlineMs = 8000;
    const postKillWaitMs = 1500;
    const exitResult = await new Promise<{
      code: number | null;
      signal: NodeJS.Signals | null;
      timedOut: boolean;
      error: Error | null;
    }>((resolve) => {
      let settled = false;
      let timedOut = false;
      let postKillTimer: NodeJS.Timeout | undefined;

      const finish = (result: {
        code: number | null;
        signal: NodeJS.Signals | null;
        timedOut: boolean;
        error: Error | null;
      }): void => {
        if (settled) {
          return;
        }
        settled = true;
        clearTimeout(deadlineTimer);
        if (postKillTimer) {
          clearTimeout(postKillTimer);
        }
        child.removeListener('exit', onExit);
        child.removeListener('error', onError);
        resolve(result);
      };

      const onExit = (
        code: number | null,
        signal: NodeJS.Signals | null,
      ): void => {
        finish({ code, signal, timedOut, error: null });
      };

      const onError = (err: Error): void => {
        finish({ code: null, signal: null, timedOut, error: err });
      };

      const deadlineTimer = setTimeout(() => {
        timedOut = true;
        try {
          child.kill('SIGKILL');
        } catch (err: unknown) {
          finish({
            code: null,
            signal: 'SIGKILL',
            timedOut: true,
            error: err instanceof Error ? err : new Error(String(err)),
          });
          return;
        }
        postKillTimer = setTimeout(() => {
          finish({
            code: null,
            signal: 'SIGKILL',
            timedOut: true,
            error: new Error(
              `Child did not terminate within ${postKillWaitMs}ms after SIGKILL`,
            ),
          });
        }, postKillWaitMs);
      }, externalDeadlineMs);

      child.once('exit', onExit);
      child.once('error', onError);
    });

    expect(exitResult.error).toBeNull();
    expect(exitResult.timedOut).toBe(false);
    expect(exitResult.code).toBe(0);
    expect(stderr).toBe('');
  }, 15000);
});
