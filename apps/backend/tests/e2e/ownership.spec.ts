import { Body, Controller, Get, INestApplication, Post, UseGuards } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import { IsString } from 'class-validator';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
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
  let prisma: PrismaService;
  let seededOwnerId: string;
  let currentActor: Actor;
  let ownerA: Actor;
  let ownerB: Actor;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [TestOwnershipController],
    })
      .overrideProvider(ActorService)
      .useValue({
        resolveActor: async () => currentActor,
      })
      .compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    await app.listen(0, '127.0.0.1');

    prisma = app.get(PrismaService);
    const seeded = await seedDatabase(prisma as unknown as PrismaClient);
    seededOwnerId = seeded.owner.id;

    ownerA = {
      id: seeded.owner.id,
      login: seeded.owner.login,
      role: seeded.owner.role,
    };

    const userB = await prisma.user.upsert({
      where: { login: 'test-owner-b' },
      update: { enabled: true },
      create: { login: 'test-owner-b', role: 'USER', enabled: true },
    });
    ownerB = {
      id: userB.id,
      login: userB.login,
      role: userB.role,
    };
    currentActor = ownerA;
  });

  beforeEach(async () => {
    currentActor = ownerA;
    await prisma.jobItem.deleteMany();
    await prisma.job.deleteMany();
    await prisma.importRow.deleteMany();
    await prisma.importPreview.deleteMany();
    await prisma.purchase.deleteMany();
    await prisma.membership.deleteMany();
    await prisma.itemTag.deleteMany();
    await prisma.watchItem.deleteMany();
    await prisma.collection.deleteMany({ where: { isDefault: false } });
    await prisma.tag.deleteMany();
    await prisma.requestReceipt.deleteMany();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('ignores forged owner header', async () => {
    currentActor = ownerA;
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
    currentActor = ownerB;
    try {
      const res = await request(app.getHttpServer())
        .get('/api/v1/test-ownership/me')
        .set('x-owner-id', seededOwnerId)
        .expect(200);

      expect(res.body.data).toEqual(ownerB);
    } finally {
      currentActor = ownerA;
    }
  });

  it('rejects mixed owner bulk patch and isolates all personal resources across owners', async () => {
    // Owner A and Owner B track the exact same catalog product.
    currentActor = ownerA;
    const createA = await request(app.getHttpServer())
      .post('/api/v1/watch-items')
      .send({ input: 'https://shopee.vn/product/88201679/45703342049', priority: 'NORMAL' })
      .expect(201);
    const itemAId = createA.body.data.id as string;

    const colARes = await request(app.getHttpServer())
      .post('/api/v1/collections')
      .send({ name: `Owner A List ${Date.now()}` })
      .expect(201);
    const colAId = colARes.body.data.id as string;

    const previewARes = await request(app.getHttpServer())
      .post('/api/v1/imports/preview')
      .send({ text: 'https://shopee.vn/product/38003654/1589295236' })
      .expect(201);
    const previewAId = previewARes.body.data.previewId as string;

    const confirmARes = await request(app.getHttpServer())
      .post(`/api/v1/imports/${previewAId}/confirm`)
      .set('Idempotency-Key', `owner-a-confirm-${Date.now()}`)
      .send({ rowNumbers: [1] })
      .expect(202);
    const jobAId = confirmARes.body.data.jobId as string;

    // Owner B creates their own item for the SAME catalog product.
    currentActor = ownerB;
    const createB = await request(app.getHttpServer())
      .post('/api/v1/watch-items')
      .send({ input: 'https://shopee.vn/product/88201679/45703342049', priority: 'LOW' })
      .expect(201);
    const itemBId = createB.body.data.id as string;

    // Shared catalog product, distinct personal watch items.
    expect(createB.body.data.productId).toBe(createA.body.data.productId);
    expect(itemBId).not.toBe(itemAId);

    // Owner B cannot read, patch, delete, restore, attach to collection, confirm preview, or read job of Owner A.
    await request(app.getHttpServer()).get(`/api/v1/watch-items/${itemAId}`).expect(404);
    await request(app.getHttpServer())
      .patch(`/api/v1/watch-items/${itemAId}`)
      .send({ priority: 'CRITICAL' })
      .expect(404);
    await request(app.getHttpServer()).delete(`/api/v1/watch-items/${itemAId}`).expect(404);
    await request(app.getHttpServer()).post(`/api/v1/watch-items/${itemAId}/restore`).expect(404);
    await request(app.getHttpServer())
      .put(`/api/v1/collections/${colAId}/items/${itemBId}`)
      .expect(404);
    await request(app.getHttpServer())
      .post(`/api/v1/imports/${previewAId}/confirm`)
      .send({ rowNumbers: [1] })
      .expect(404);
    await request(app.getHttpServer()).get(`/api/v1/jobs/${jobAId}`).expect(404);

    // Owner A sends a bulk patch mixing itemAId and itemBId -> must reject and leave BOTH unchanged!
    currentActor = ownerA;
    await request(app.getHttpServer())
      .patch('/api/v1/watch-items/bulk')
      .send({ ids: [itemAId, itemBId], patch: { priority: 'CRITICAL', muted: true } })
      .expect(404);

    const checkA = await request(app.getHttpServer())
      .get(`/api/v1/watch-items/${itemAId}`)
      .expect(200);
    expect(checkA.body.data.priority).toBe('NORMAL');
    expect(checkA.body.data.muted).toBe(false);

    currentActor = ownerB;
    const checkB = await request(app.getHttpServer())
      .get(`/api/v1/watch-items/${itemBId}`)
      .expect(200);
    expect(checkB.body.data.priority).toBe('LOW');
    expect(checkB.body.data.muted).toBe(false);

    currentActor = ownerA;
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
