import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { type INestApplication, ValidationPipe } from '@nestjs/common';
import { AppModule } from './app.module';
import {
  enableMessagingGracefulShutdown,
  type MessagingGracefulShutdownOptions,
} from './messaging';
import cookieParser from 'cookie-parser';

export function configureGracefulShutdown(
  app: INestApplication,
  options?: MessagingGracefulShutdownOptions,
): INestApplication {
  enableMessagingGracefulShutdown(app, options);
  return app;
}

export async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  configureGracefulShutdown(app);
  app.use(cookieParser());

  app.enableCors({
    origin: 'http://localhost:5173',
    credentials: true,
  });

  app.useGlobalPipes(new ValidationPipe());

  await app.listen(process.env.PORT ?? 3000);
  return app;
}

if (require.main === module) {
  void bootstrap();
}
