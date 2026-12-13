import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from './../src/app.module.js';

describe('Sign-in guard (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const moduleFixture = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleFixture.createNestApplication();
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('refuses data routes without a session cookie', async () => {
    await request(app.getHttpServer()).get('/tasks').expect(401);
    await request(app.getHttpServer()).get('/messages').expect(401);
    await request(app.getHttpServer()).get('/files/1').expect(401);
    await request(app.getHttpServer()).post('/files').attach('file', Buffer.from('x'), 'x.txt').expect(401);
  });
});
