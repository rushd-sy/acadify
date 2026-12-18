import { MessagingConfigurationError } from './errors/messaging.errors';
import {
  loadMessagingConfig,
  sanitizeAmqpUrl,
  sanitizeErrorMessage,
} from './messaging.config';
import { MESSAGING_DEFAULTS, MESSAGING_LIMITS } from './messaging.constants';

describe('messaging.config', () => {
  describe('Group 1 — Passing contract guards: unset and invalid broker configuration', () => {
    it('loads safe defaults and null URL when RABBITMQ_URL is unset', () => {
      const config = loadMessagingConfig({});

      expect(config).toEqual({
        url: null,
        sanitizedUrl: null,
        exchange: MESSAGING_DEFAULTS.EXCHANGE_NAME,
        defaultPrefetch: MESSAGING_DEFAULTS.PREFETCH,
        publishTimeoutMs: MESSAGING_DEFAULTS.PUBLISH_TIMEOUT_MS,
        publishAttempts: MESSAGING_DEFAULTS.PUBLISH_ATTEMPTS,
        publishRetryDelayMs: MESSAGING_DEFAULTS.PUBLISH_RETRY_DELAY_MS,
        reconnectIntervalMs: MESSAGING_DEFAULTS.RECONNECT_INTERVAL_MS,
        heartbeatIntervalSeconds: MESSAGING_DEFAULTS.HEARTBEAT_INTERVAL_SECONDS,
        maxInFlightPublishes: MESSAGING_DEFAULTS.MAX_IN_FLIGHT_PUBLISHES,
        shutdownGracePeriodMs: MESSAGING_DEFAULTS.SHUTDOWN_GRACE_PERIOD_MS,
      });
    });

    it('accepts valid amqp:// and amqps:// URLs and redacts credentials in sanitizedUrl', () => {
      const amqpConfig = loadMessagingConfig({
        RABBITMQ_URL: 'amqp://acadify:local-secret@broker.internal:5672/%2F',
      });
      expect(amqpConfig.url).toBe(
        'amqp://acadify:local-secret@broker.internal:5672/%2F',
      );
      expect(amqpConfig.sanitizedUrl).not.toBeNull();
      expect(amqpConfig.sanitizedUrl).toMatch(/^amqp:\/\//);
      expect(amqpConfig.sanitizedUrl).toContain('broker.internal');
      expect(amqpConfig.sanitizedUrl).not.toContain('acadify');
      expect(amqpConfig.sanitizedUrl).not.toContain('local-secret');

      const amqpsConfig = loadMessagingConfig({
        RABBITMQ_URL: 'amqps://svc:tls-secret@broker.internal:5671/acadify',
      });
      expect(amqpsConfig.sanitizedUrl).not.toBeNull();
      expect(amqpsConfig.sanitizedUrl).toMatch(/^amqps:\/\//);
      expect(amqpsConfig.sanitizedUrl).toContain('broker.internal');
      expect(amqpsConfig.sanitizedUrl).not.toContain('svc');
      expect(amqpsConfig.sanitizedUrl).not.toContain('tls-secret');
    });

    it.each([
      ['empty string', ''],
      ['whitespace only', '   '],
      ['malformed URL', 'not-a-valid-url'],
      ['unsupported protocol http', 'http://localhost:5672'],
      ['unsupported protocol redis', 'redis://localhost:6379'],
      ['missing hostname', 'amqp:///vhost'],
    ])(
      'throws MessagingConfigurationError for invalid RABBITMQ_URL (%s)',
      (_label, invalidUrl) => {
        expect(() => loadMessagingConfig({ RABBITMQ_URL: invalidUrl })).toThrow(
          MessagingConfigurationError,
        );
      },
    );

    it.each([
      ['RABBITMQ_PREFETCH', '0'],
      ['RABBITMQ_PREFETCH', String(MESSAGING_LIMITS.PREFETCH_MAX + 1)],
      ['RABBITMQ_PREFETCH', '1.5'],
      ['RABBITMQ_PREFETCH', 'abc'],
      ['RABBITMQ_PUBLISH_TIMEOUT_MS', '0'],
      [
        'RABBITMQ_PUBLISH_TIMEOUT_MS',
        String(MESSAGING_LIMITS.MAX_NODE_TIMER_MS + 1),
      ],
      ['RABBITMQ_PUBLISH_ATTEMPTS', '0'],
      [
        'RABBITMQ_PUBLISH_ATTEMPTS',
        String(MESSAGING_LIMITS.PUBLISH_ATTEMPTS_MAX + 1),
      ],
      ['RABBITMQ_PUBLISH_RETRY_DELAY_MS', '-1'],
      [
        'RABBITMQ_RECONNECT_INTERVAL_MS',
        String(MESSAGING_LIMITS.RECONNECT_INTERVAL_MIN_MS - 1),
      ],
      ['RABBITMQ_SHUTDOWN_GRACE_PERIOD_MS', '0'],
      [
        'RABBITMQ_SHUTDOWN_GRACE_PERIOD_MS',
        String(MESSAGING_LIMITS.MAX_NODE_TIMER_MS + 1),
      ],
      ['RABBITMQ_EXCHANGE', '   '],
      [
        'RABBITMQ_EXCHANGE',
        'x'.repeat(MESSAGING_LIMITS.AMQP_SHORTSTR_MAX_BYTES + 1),
      ],
    ])(
      'throws MessagingConfigurationError for invalid %s (%s)',
      (envKey, envValue) => {
        expect(() => loadMessagingConfig({ [envKey]: envValue })).toThrow(
          MessagingConfigurationError,
        );
      },
    );

    it('accepts valid integer boundaries and trims RABBITMQ_EXCHANGE', () => {
      const config = loadMessagingConfig({
        RABBITMQ_EXCHANGE: '  acadify.custom.events  ',
        RABBITMQ_PREFETCH: String(MESSAGING_LIMITS.PREFETCH_MIN),
        RABBITMQ_PUBLISH_TIMEOUT_MS: String(
          MESSAGING_LIMITS.PUBLISH_TIMEOUT_MIN_MS,
        ),
        RABBITMQ_PUBLISH_ATTEMPTS: String(
          MESSAGING_LIMITS.PUBLISH_ATTEMPTS_MAX,
        ),
        RABBITMQ_PUBLISH_RETRY_DELAY_MS: String(
          MESSAGING_LIMITS.PUBLISH_RETRY_DELAY_MIN_MS,
        ),
        RABBITMQ_RECONNECT_INTERVAL_MS: String(
          MESSAGING_LIMITS.RECONNECT_INTERVAL_MIN_MS,
        ),
        RABBITMQ_SHUTDOWN_GRACE_PERIOD_MS: '25000',
      });

      expect(config.exchange).toBe('acadify.custom.events');
      expect(config.defaultPrefetch).toBe(MESSAGING_LIMITS.PREFETCH_MIN);
      expect(config.publishTimeoutMs).toBe(
        MESSAGING_LIMITS.PUBLISH_TIMEOUT_MIN_MS,
      );
      expect(config.publishAttempts).toBe(
        MESSAGING_LIMITS.PUBLISH_ATTEMPTS_MAX,
      );
      expect(config.publishRetryDelayMs).toBe(
        MESSAGING_LIMITS.PUBLISH_RETRY_DELAY_MIN_MS,
      );
      expect(config.reconnectIntervalMs).toBe(
        MESSAGING_LIMITS.RECONNECT_INTERVAL_MIN_MS,
      );
      expect(config.shutdownGracePeriodMs).toBe(25000);
    });

    // Future Phase 03 contract (documented without invoking unshipped config keys):
    // Shutdown grace period will become configurable and default to 15_000 ms
    // (15 seconds) instead of the baseline 5_000 ms constant.
  });

  describe('Group 4 — Credential redaction guards and baseline leak reproductions', () => {
    it('redacts percent-encoded credentials in sanitizeAmqpUrl (passing guard)', () => {
      const sanitized = sanitizeAmqpUrl(
        'amqp://user%40domain:p%40ss%2Fword@broker.internal:5672/%2F',
      );

      expect(sanitized).toMatch(/^amqp:\/\//);
      expect(sanitized).not.toContain('user%40domain');
      expect(sanitized).not.toContain('p%40ss%2Fword');
    });

    it('redacts percent-encoded credentials in sanitizeErrorMessage (passing guard)', () => {
      const sanitized = sanitizeErrorMessage(
        'connect ECONNREFUSED amqps://svc%3Aacct:s3cr%40t%2F1@broker.internal:5671/%2F',
      );

      expect(sanitized).toContain('connect ECONNREFUSED');
      expect(sanitized).not.toContain('svc%3Aacct');
      expect(sanitized).not.toContain('s3cr%40t%2F1');
    });

    it('[Expected baseline failure -> Phase 02] redacts empty-username credentials in sanitizeErrorMessage', () => {
      const sanitized = sanitizeErrorMessage(
        'Handshake failed for amqp://:synthetic-empty-user-secret@broker.internal:5672/%2F',
      );

      expect(sanitized).toContain('Handshake failed');
      expect(sanitized).not.toContain('synthetic-empty-user-secret');
    });

    it('[Expected baseline failure -> Phase 02] redacts malformed userinfo containing slash in sanitizeErrorMessage', () => {
      const sanitized = sanitizeErrorMessage(
        'Handshake failed for amqp://svcuser:synthetic/slash-secret@broker.internal:5672/%2F',
      );

      expect(sanitized).toContain('Handshake failed');
      expect(sanitized).not.toContain('synthetic/slash-secret');
      expect(sanitized).not.toContain('svcuser');
    });

    it('[Expected baseline failure -> Phase 02] redacts malformed userinfo containing unencoded @ in sanitizeErrorMessage', () => {
      const sanitized = sanitizeErrorMessage(
        'Handshake failed for amqp://svcuser:synthetic@at-secret@broker.internal:5672/%2F',
      );

      expect(sanitized).toContain('Handshake failed');
      expect(sanitized).not.toContain('at-secret');
      expect(sanitized).not.toContain('synthetic');
      expect(sanitized).not.toContain('svcuser');
    });

    it('omits invalid environment variable values from MessagingConfigurationError messages and serialized errors', () => {
      const invalidCases = [
        {
          RABBITMQ_PREFETCH:
            'amqp://svcuser:secret-env-prefetch@broker.internal:5672/%2F',
        },
        {
          RABBITMQ_URL:
            'https://svcuser:secret-env-protocol@broker.internal:5671/secret-vhost',
        },
      ];

      for (const env of invalidCases) {
        let caught: unknown;
        try {
          loadMessagingConfig(env);
        } catch (err: unknown) {
          caught = err;
        }

        expect(caught).toBeInstanceOf(MessagingConfigurationError);
        const error = caught as MessagingConfigurationError;
        const serialized = JSON.stringify(error);

        expect(error.message).not.toContain('secret-env-prefetch');
        expect(error.message).not.toContain('secret-env-protocol');
        expect(error.message).not.toContain('https:');
        expect(serialized).not.toContain('secret-env-prefetch');
        expect(serialized).not.toContain('secret-env-protocol');
        expect(serialized).not.toContain('stack');
        expect(serialized).not.toContain('cause');
      }
    });
  });
});
