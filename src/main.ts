import 'reflect-metadata';
import * as dotenv from 'dotenv';
dotenv.config();

import { NestFactory } from '@nestjs/core';
import { ValidationPipe, HttpStatus, HttpException } from '@nestjs/common';
import { AppModule } from './app.module';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      exceptionFactory: (errors) => {
        const messages = errors
          .flatMap((e) => Object.values(e.constraints ?? {}))
          .join('; ');
        return new HttpException(
          { error: { code: 'VALIDATION_ERROR', message: messages } },
          HttpStatus.BAD_REQUEST,
        );
      },
    }),
  );

  app.useGlobalFilters(new AllExceptionsFilter());

  // Listen for SIGTERM / SIGINT and run onApplicationShutdown + onModuleDestroy
  // on all providers (including PrismaService.$disconnect) before the process exits.
  app.enableShutdownHooks();

  // const server = app.getHttpServer();
  // Keep-alive timeout slightly above typical LB/ingress idle timeout.
  // Prevents 502s when a pod is removed from rotation while idle connections are held open.
  // server.keepAliveTimeout = 10_000; // ms
  // server.headersTimeout   = 11_000; // must be > keepAliveTimeout
  
  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);
  console.log(`Server running on http://localhost:${port}`);
}

bootstrap();
