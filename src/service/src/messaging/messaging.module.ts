import { Module } from '@nestjs/common';
import { loadMessagingConfig } from './messaging.config';
import { MESSAGING_CONFIG_TOKEN } from './messaging.constants';
import { MessagingService } from './messaging.service';
import { RabbitMqConnectionManager } from './rabbitmq-connection.manager';

@Module({
  providers: [
    {
      provide: MESSAGING_CONFIG_TOKEN,
      useFactory: () => loadMessagingConfig(),
    },
    RabbitMqConnectionManager,
    MessagingService,
  ],
  exports: [MessagingService],
})
export class MessagingModule {}
