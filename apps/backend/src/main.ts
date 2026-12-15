import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApp } from './common/bootstrap';
import { loadRootEnv, parseEnv } from './config/env';

async function bootstrap(): Promise<void> {
  loadRootEnv();
  const env = parseEnv();
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  await app.listen(env.port, env.host);
  Logger.log(
    `Backend listening on http://${env.host}:${env.port}/api/v1 (mode=${env.providerMode}, docs=/docs)`,
    'Bootstrap',
  );
}

void bootstrap();
