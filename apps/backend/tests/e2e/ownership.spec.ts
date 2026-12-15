import { Body, Controller, Get, INestApplication, Post, UseGuards } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { IsString } from 'class-validator';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedDatabase } from '../../prisma/seed';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/common/bootstrap';
import { PrismaService } from '../../src/common/prisma/prisma.service';
import { ActorGuard } from '../../src/modules/users/actor.guard';
import type { Actor } from '../../src/modules/users/actor.interface';
import { ActorService } from '../../src/modules/users/actor.service';
import { CurrentActor } from '../../src/modules/users/current-actor.decorator';

class CreateNoteDto {
  @IsString()
  label!: string;
}

@Controller('test-ownership')
@UseGuards(ActorGuard)
class TestOwnershipController {
  @Get('me')
  whoami(@CurrentActor() actor: Actor) {
    return { data: actor };
  }

  @Post('note')
  createNote(@CurrentActor() actor: Actor, @Body() body: CreateNoteDto) {
    return { data: { ownerId: actor.id, label: body.label } };
  }
}

describe('ownership and readiness', () => {
  let app: INestApplication;
  let seededOwnerId: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [TestOwnershipController],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    await app.listen(0, '127.0.0.1');

    const prisma = app.get(PrismaService);
    const seeded = await seedDatabase(prisma);
    seededOwnerId = seeded.owner.id;
  });

  afterAll(async () => {
    await app?.close();
  });

  it('ignores forged owner header', async () => {
    const forgedId = '99999999-9999-4999-8999-999999999999';

    const meRes = await request(app.getHttpServer())
      .get('/api/v1/test-ownership/me')
      .set('x-owner-id', forgedId)
      .set('x-user-id', forgedId)
      .set('x-actor-id', forgedId)
      .expect(200);

    expect(meRes.body.data).toMatchObject({
      id: seededOwnerId,
      login: 'local-owner',
      role: 'OWNER',
    });
    expect(meRes.body.data.id).not.toBe(forgedId);

    const forgedBodyRes = await request(app.getHttpServer())
      .post('/api/v1/test-ownership/note')
      .set('x-owner-id', forgedId)
      .send({ label: 'hello', ownerId: forgedId })
      .expect(400);

    expect(forgedBodyRes.body.error.code).toBe('INVALID_INPUT');
    expect(forgedBodyRes.body.requestId).toBeTruthy();

    const validRes = await request(app.getHttpServer())
      .post('/api/v1/test-ownership/note')
      .set('x-owner-id', forgedId)
      .send({ label: 'hello' })
      .expect(201);

    expect(validRes.body.data).toEqual({
      ownerId: seededOwnerId,
      label: 'hello',
    });
  });

  it('supports overriding actor for multi-user tests', async () => {
    const secondActor: Actor = {
      id: '20000000-0000-4000-8000-000000000002',
      login: 'test-owner-b',
      role: 'USER',
    };

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [TestOwnershipController],
    })
      .overrideProvider(ActorService)
      .useValue({ resolveActor: async () => secondActor })
      .compile();

    const altApp = moduleRef.createNestApplication();
    configureApp(altApp);
    await altApp.init();
    await altApp.listen(0, '127.0.0.1');

    try {
      const res = await request(altApp.getHttpServer())
        .get('/api/v1/test-ownership/me')
        .set('x-owner-id', seededOwnerId)
        .expect(200);

      expect(res.body.data).toEqual(secondActor);
    } finally {
      await altApp.close();
    }
  });

  it('returns 200 on readiness when DB is healthy and 503 when disconnected while live stays 200', async () => {
    const readyRes = await request(app.getHttpServer()).get('/api/v1/health/ready').expect(200);
    expect(readyRes.body.data).toMatchObject({ status: 'ready', database: 'ok' });

    const brokenRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(PrismaService)
      .useValue({ checkReady: async () => false })
      .compile();

    const brokenApp = brokenRef.createNestApplication();
    configureApp(brokenApp);
    await brokenApp.init();
    await brokenApp.listen(0, '127.0.0.1');

    try {
      const liveRes = await request(brokenApp.getHttpServer())
        .get('/api/v1/health/live')
        .expect(200);
      expect(liveRes.body.data.status).toBe('ok');

      const notReadyRes = await request(brokenApp.getHttpServer())
        .get('/api/v1/health/ready')
        .expect(503);
      expect(notReadyRes.body.error.code).toBe('SERVICE_UNAVAILABLE');
      expect(notReadyRes.body.requestId).toBeTruthy();
    } finally {
      await brokenApp.close();
    }
  });
});
