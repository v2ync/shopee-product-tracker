import crypto from 'node:crypto';
import { BadRequestException, INestApplication, ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import type { NextFunction, Response } from 'express';
import { ApiExceptionFilter, type RequestWithId } from './http-exception.filter';

const LOOPBACK_HOSTNAMES = new Set(['127.0.0.1', 'localhost', '::1']);
const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const LOOPBACK_ORIGIN_REGEX = /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i;

function extractHostname(hostHeader: string): string {
  const trimmed = hostHeader.trim().toLowerCase();
  if (trimmed.startsWith('[')) {
    const end = trimmed.indexOf(']');
    return end > 0 ? trimmed.slice(1, end) : trimmed;
  }
  return trimmed.split(':')[0] ?? trimmed;
}

function isLoopbackOrigin(origin: string): boolean {
  try {
    const parsed = new URL(origin);
    const hostname = parsed.hostname.replace(/^\[|\]$/g, '').toLowerCase();
    return (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      LOOPBACK_HOSTNAMES.has(hostname)
    );
  } catch {
    return false;
  }
}

export function configureApp(app: INestApplication): void {
  app.use((req: RequestWithId, res: Response, next: NextFunction) => {
    const incomingId = req.header('x-request-id');
    const requestId =
      incomingId && incomingId.length <= 128 && /^[\w.-]+$/.test(incomingId)
        ? incomingId
        : crypto.randomUUID();
    req.requestId = requestId;
    res.setHeader('x-request-id', requestId);

    const hostHeader = req.header('host');
    if (hostHeader && !LOOPBACK_HOSTNAMES.has(extractHostname(hostHeader))) {
      res.status(403).json({
        error: {
          code: 'FORBIDDEN',
          message: 'Non-loopback Host header is not allowed in local mode.',
        },
        requestId,
      });
      return;
    }

    const originHeader = req.header('origin');
    if (WRITE_METHODS.has(req.method.toUpperCase()) && originHeader) {
      if (!isLoopbackOrigin(originHeader)) {
        res.status(403).json({
          error: {
            code: 'FORBIDDEN',
            message: 'Cross-origin write requests are blocked in local mode.',
          },
          requestId,
        });
        return;
      }
    }

    next();
  });

  app.enableCors({
    origin: (
      origin: string | undefined,
      callback: (err: Error | null, allow?: boolean) => void,
    ) => {
      if (!origin || LOOPBACK_ORIGIN_REGEX.test(origin)) {
        callback(null, true);
        return;
      }
      callback(null, false);
    },
  });

  app.setGlobalPrefix('api/v1');

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      exceptionFactory: (errors) => {
        const details = errors.map((err) => ({
          field: err.property,
          constraints: err.constraints ? Object.values(err.constraints) : [],
        }));
        return new BadRequestException({
          code: 'INVALID_INPUT',
          message: 'Request validation failed.',
          details,
        });
      },
    }),
  );

  app.useGlobalFilters(new ApiExceptionFilter());

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Shopee Product Tracker API')
    .setDescription('Local backend API for Shopee price tracking (Phase 2)')
    .setVersion('0.1.0')
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('docs', app, document, {
    jsonDocumentUrl: 'docs-json',
  });

  app.enableShutdownHooks();
}
