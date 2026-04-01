import { INestApplication, ValidationPipe, HttpStatus, HttpException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { TestDatabaseModule } from './modules/test-database.module';
import { TestDatabaseService, SeedResult } from './modules/test-database.service';

function buildValidationPipe() {
  return new ValidationPipe({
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
  });
}

describe('PromoCodesController (e2e)', () => {
  let app: INestApplication;
  let testDb: TestDatabaseService;
  let seed: SeedResult;

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [AppModule, TestDatabaseModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(buildValidationPipe());
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.listen(0);

    testDb = moduleRef.get(TestDatabaseService);
  });

  afterAll(async () => {
    // Delete all generated data (promo codes + users)
    await testDb.cleanup();
    await app.close();
  });

  beforeEach(async () => {
    // Re-seed before each test for full isolation
    seed = await testDb.seed();
  });

  // ── POST /promo-codes ──────────────────────────────────────────────────────

  describe('POST /promo-codes', () => {
    it('creates a promo code and returns 201', async () => {
      const res = await request(app.getHttpServer())
        .post('/promo-codes')
        .send({ code: 'WELCOME10', discount_percent: 10, activation_limit: 100, expires_at: '2099-12-31T23:59:59.000Z' });

      expect(res.status).toBe(201);
      expect(res.body.code).toBe('WELCOME10');
      expect(res.body.discount_percent).toBe(10);
      expect(res.body.activation_limit).toBe(100);
      expect(res.body.id).toBeTruthy();
    });

    it('normalizes code to uppercase', async () => {
      const res = await request(app.getHttpServer())
        .post('/promo-codes')
        .send({ code: 'welcome10', discount_percent: 10, activation_limit: 10 });

      expect(res.status).toBe(201);
      expect(res.body.code).toBe('WELCOME10');
    });

    it('trims whitespace from code', async () => {
      const res = await request(app.getHttpServer())
        .post('/promo-codes')
        .send({ code: '  TRIM  ', discount_percent: 10, activation_limit: 10 });

      expect(res.status).toBe(201);
      expect(res.body.code).toBe('TRIM');
    });

    it('returns 409 for duplicate code', async () => {
      const res = await request(app.getHttpServer())
        .post('/promo-codes')
        .send({ code: seed.promoCodes.active.code, discount_percent: 20, activation_limit: 5 });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('PROMO_DUPLICATE_CODE');
    });

    it('returns 409 for duplicate code case-insensitive', async () => {
      const res = await request(app.getHttpServer())
        .post('/promo-codes')
        .send({ code: seed.promoCodes.active.code.toLowerCase(), discount_percent: 20, activation_limit: 5 });

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('PROMO_DUPLICATE_CODE');
    });

    it('returns 400 when code is missing', async () => {
      const res = await request(app.getHttpServer())
        .post('/promo-codes')
        .send({ discount_percent: 10, activation_limit: 5 });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('returns 400 when discount_percent is 0', async () => {
      const res = await request(app.getHttpServer())
        .post('/promo-codes')
        .send({ code: 'NEW', discount_percent: 0, activation_limit: 5 });

      expect(res.status).toBe(400);
    });

    it('returns 400 when discount_percent is 101', async () => {
      const res = await request(app.getHttpServer())
        .post('/promo-codes')
        .send({ code: 'NEW', discount_percent: 101, activation_limit: 5 });

      expect(res.status).toBe(400);
    });

    it('returns 400 when activation_limit is 0', async () => {
      const res = await request(app.getHttpServer())
        .post('/promo-codes')
        .send({ code: 'NEW', discount_percent: 10, activation_limit: 0 });

      expect(res.status).toBe(400);
    });

    it('returns 400 when activation_limit is negative', async () => {
      const res = await request(app.getHttpServer())
        .post('/promo-codes')
        .send({ code: 'NEW', discount_percent: 10, activation_limit: -1 });

      expect(res.status).toBe(400);
    });

    it('returns 400 when expires_at is invalid', async () => {
      const res = await request(app.getHttpServer())
        .post('/promo-codes')
        .send({ code: 'NEW', discount_percent: 10, activation_limit: 5, expires_at: 'not-a-date' });

      expect(res.status).toBe(400);
    });

    it('creates code without expires_at (no expiry)', async () => {
      const res = await request(app.getHttpServer())
        .post('/promo-codes')
        .send({ code: 'NOEXPIRY2', discount_percent: 50, activation_limit: 1 });

      expect(res.status).toBe(201);
      expect(res.body.expires_at).toBeNull();
    });
  });

  // ── GET /promo-codes/:code ─────────────────────────────────────────────────

  describe('GET /promo-codes/:code', () => {
    it('returns seeded promo code with correct activation_count', async () => {
      // SEED_ACTIVE was activated by user1 and user2 during seeding
      const res = await request(app.getHttpServer())
        .get(`/promo-codes/${seed.promoCodes.active.code}`);

      expect(res.status).toBe(200);
      expect(res.body.code).toBe(seed.promoCodes.active.code);
      expect(res.body.activation_count).toBe(2); // seeded-user1 + seeded-user2
    });

    it('returns SEED_FULL with activation_count equal to its limit', async () => {
      const res = await request(app.getHttpServer())
        .get(`/promo-codes/${seed.promoCodes.fullLimit.code}`);

      expect(res.status).toBe(200);
      expect(res.body.activation_count).toBe(1); // seeded-user3
    });

    it('is case-insensitive', async () => {
      const res = await request(app.getHttpServer())
        .get(`/promo-codes/${seed.promoCodes.active.code.toLowerCase()}`);

      expect(res.status).toBe(200);
      expect(res.body.code).toBe(seed.promoCodes.active.code);
    });

    it('returns 404 for unknown code', async () => {
      const res = await request(app.getHttpServer()).get('/promo-codes/NOTFOUND');

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('PROMO_NOT_FOUND');
    });
  });

  // ── GET /promo-codes ───────────────────────────────────────────────────────

  describe('GET /promo-codes', () => {
    it('returns all seeded promo codes with totals', async () => {
      const res = await request(app.getHttpServer()).get('/promo-codes');

      expect(res.status).toBe(200);
      expect(res.body.total).toBe(4); // active, expired, fullLimit, noExpiry
      expect(res.body.items[0]).toHaveProperty('activation_count');
    });

    it('respects limit and offset', async () => {
      const res = await request(app.getHttpServer()).get('/promo-codes?limit=2&offset=0');

      expect(res.status).toBe(200);
      expect(res.body.items).toHaveLength(2);
      expect(res.body.total).toBe(4);
    });

    it('returns 400 when limit exceeds 100', async () => {
      const res = await request(app.getHttpServer()).get('/promo-codes?limit=200');
      expect(res.status).toBe(400);
    });
  });

  // ── PATCH /promo-codes/:code ───────────────────────────────────────────────

  describe('PATCH /promo-codes/:code', () => {
    it('updates discount_percent', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/promo-codes/${seed.promoCodes.active.code}`)
        .send({ discount_percent: 99 });

      expect(res.status).toBe(200);
      expect(res.body.discount_percent).toBe(99);
    });

    it('returns 404 for non-existent code', async () => {
      const res = await request(app.getHttpServer())
        .patch('/promo-codes/NOPE')
        .send({ discount_percent: 25 });

      expect(res.status).toBe(404);
    });

    it('returns 400 for empty body', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/promo-codes/${seed.promoCodes.active.code}`)
        .send({});

      expect(res.status).toBe(400);
    });
  });

  // ── DELETE /promo-codes/:code ──────────────────────────────────────────────

  describe('DELETE /promo-codes/:code', () => {
    it('deletes seeded promo code and returns 204', async () => {
      const res = await request(app.getHttpServer())
        .delete(`/promo-codes/${seed.promoCodes.noExpiry.code}`);

      expect(res.status).toBe(204);

      const getRes = await request(app.getHttpServer())
        .get(`/promo-codes/${seed.promoCodes.noExpiry.code}`);
      expect(getRes.status).toBe(404);
    });

    it('returns 404 for non-existent code', async () => {
      const res = await request(app.getHttpServer()).delete('/promo-codes/NOPE');
      expect(res.status).toBe(404);
    });
  });
});
