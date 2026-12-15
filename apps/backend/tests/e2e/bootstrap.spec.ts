import { Body, Controller, INestApplication, Post } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { IsString } from 'class-validator';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../src/app.module';
import { configureApp } from '../../src/common/bootstrap';

class TestEchoDto {
  @IsString()
  name!: string;
}

@Controller('test-echo')
class TestEchoController {
  @Post()
  echo(@Body() body: TestEchoDto) {
    return { data: { name: body.name } };
  }
}

describe('HTTP bootstrap', () => {
  let app: INestApplication;
  const sentinelKey = 'FAKE_OPENAPI_SENTINEL_123456';
  const prevKey = process.env.ADDLIVETAG_API_KEY;

  beforeAll(async () => {
    process.env.ADDLIVETAG_API_KEY = sentinelKey;
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
      controllers: [TestEchoController],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    await app.listen(0, '127.0.0.1');
  });

  afterAll(async () => {
    if (prevKey === undefined) {
      delete process.env.ADDLIVETAG_API_KEY;
    } else {
      process.env.ADDLIVETAG_API_KEY = prevKey;
    }
    await app?.close();
  });

  it('serves liveness', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health/live').expect(200);

    expect(res.headers['x-request-id']).toBeTruthy();
    expect(res.body).toMatchObject({
      data: {
        status: 'ok',
      },
    });
    expect(typeof res.body.data.timestamp).toBe('string');
    expect(JSON.stringify(res.body)).not.toContain(sentinelKey);
  });

  it('rejects unknown fields', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/test-echo')
      .send({ name: 'keyboard' })
      .expect(201);

    const res = await request(app.getHttpServer())
      .post('/api/v1/test-echo')
      .send({ name: 'keyboard', unknownField: 'injected' })
      .expect(400);

    expect(res.body).toMatchObject({
      error: {
        code: 'INVALID_INPUT',
      },
    });
    expect(typeof res.body.requestId).toBe('string');
    expect(res.body.requestId.length).toBeGreaterThan(0);
  });

  it('blocks writes from external Origin and non-loopback Host', async () => {
    const badOrigin = await request(app.getHttpServer())
      .post('/api/v1/test-echo')
      .set('Origin', 'https://evil.example')
      .send({ name: 'keyboard' })
      .expect(403);

    expect(badOrigin.body.error.code).toBe('FORBIDDEN');
    expect(badOrigin.body.requestId).toBeTruthy();

    const badHost = await request(app.getHttpServer())
      .post('/api/v1/test-echo')
      .set('Host', 'evil.example:3000')
      .send({ name: 'keyboard' })
      .expect(403);

    expect(badHost.body.error.code).toBe('FORBIDDEN');

    await request(app.getHttpServer())
      .post('/api/v1/test-echo')
      .set('Origin', 'http://127.0.0.1:3000')
      .send({ name: 'keyboard' })
      .expect(201);
  });

  it('serves OpenAPI JSON without leaking secrets', async () => {
    const res = await request(app.getHttpServer()).get('/docs-json').expect(200);

    expect(res.body.openapi).toBeTruthy();
    expect(res.body.paths['/api/v1/health/live']).toBeTruthy();
    expect(JSON.stringify(res.body)).not.toContain(sentinelKey);
  });
});
