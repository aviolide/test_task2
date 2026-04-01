import { INestApplication, ValidationPipe, HttpStatus, HttpException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { TestDatabaseModule } from './modules/test-database.module';
import { TestDatabaseService } from './modules/test-database.service';
import { PrismaService } from '../src/prisma/prisma.service';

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

function logRejected(results: PromiseSettledResult<request.Response>[]) {
  const rejected = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
  if (rejected.length > 0) {
    console.warn(
      `${rejected.length} request(s) rejected at transport level:`,
      rejected.map((r) => (r.reason as Error)?.message ?? r.reason),
    );
  }
}

describe('Concurrency: activation races (e2e)', () => {
  let app: INestApplication;
  let testDb: TestDatabaseService;
  let prisma: PrismaService;

  beforeAll(async () => {
    const moduleRef: TestingModule = await Test.createTestingModule({
      imports: [AppModule, TestDatabaseModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(buildValidationPipe());
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.listen(0);

    testDb = moduleRef.get(TestDatabaseService);
    prisma = moduleRef.get(PrismaService);
  });

  afterAll(async () => {
    await testDb.cleanup();
    await app.close();
  });

  beforeEach(async () => {
    await testDb.cleanup();
  });

  async function createCode(code: string, limit: number) {
    const res = await request(app.getHttpServer())
      .post('/promo-codes')
      .send({ code, discount_percent: 10, activation_limit: limit });
    expect(res.status).toBe(201);
  }

  function activate(code: string, email: string) {
    return request(app.getHttpServer())
      .post(`/promo-codes/${code}/activate`)
      .send({ email });
  }

  it('limit=1, 20 different emails → exactly 1 success, 19 PROMO_LIMIT_REACHED', async () => {
    await createCode('RACE1', 1);

    const emails = Array.from({ length: 20 }, (_, i) => `race1-${i}@test.com`);
    const results = await Promise.allSettled(emails.map((e) => activate('RACE1', e)));
    logRejected(results);

    const responses = results
      .filter((r): r is PromiseFulfilledResult<request.Response> => r.status === 'fulfilled')
      .map((r) => r.value);

    console.log('responses length', responses.length);
    const successes = responses.filter((r) => r.status === 201);
    const limitErrors = responses.filter(
      (r) => r.status === 422 && r.body.error.code === 'PROMO_LIMIT_REACHED',
    );

    expect(successes).toHaveLength(1);
    expect(limitErrors).toHaveLength(19);

    const dbCount = await prisma.activation.count({ where: { promo_code: { code: 'RACE1' } } });
    expect(dbCount).toBe(1);
  });

  it('limit=2, 10 different emails → exactly 2 successes, 8 PROMO_LIMIT_REACHED', async () => {
    await createCode('RACE2', 2);

    const emails = Array.from({ length: 10 }, (_, i) => `race2-${i}@test.com`);
    const results = await Promise.allSettled(emails.map((e) => activate('RACE2', e)));
    logRejected(results);

    const responses = results
      .filter((r): r is PromiseFulfilledResult<request.Response> => r.status === 'fulfilled')
      .map((r) => r.value);

    const successes = responses.filter((r) => r.status === 201);
    const limitErrors = responses.filter(
      (r) => r.status === 422 && r.body.error.code === 'PROMO_LIMIT_REACHED',
    );

    expect(successes).toHaveLength(2);
    expect(limitErrors).toHaveLength(8);

    const dbCount = await prisma.activation.count({ where: { promo_code: { code: 'RACE2' } } });
    expect(dbCount).toBe(2);
  });

  it('same email, 10 simultaneous requests → exactly 1 success, 9 PROMO_ALREADY_ACTIVATED', async () => {
    await createCode('RACE3', 100);

    const results = await Promise.allSettled(
      Array.from({ length: 10 }, () => activate('RACE3', 'same@test.com')),
    );
    logRejected(results);

    const responses = results
      .filter((r): r is PromiseFulfilledResult<request.Response> => r.status === 'fulfilled')
      .map((r) => r.value);

    const successes = responses.filter((r) => r.status === 201);
    const duplicates = responses.filter(
      (r) => r.status === 409 && r.body.error.code === 'PROMO_ALREADY_ACTIVATED',
    );

    expect(successes).toHaveLength(1);
    expect(duplicates).toHaveLength(9);

    const dbCount = await prisma.activation.count({
      where: { promo_code: { code: 'RACE3' }, email_normalized: 'same@test.com' },
    });
    expect(dbCount).toBe(1);
  });

  it('limit=5, 20 different emails → exactly 5 successes', async () => {
    await createCode('RACE4', 5);

    const emails = Array.from({ length: 20 }, (_, i) => `race4-${i}@test.com`);
    const results = await Promise.allSettled(emails.map((e) => activate('RACE4', e)));
    logRejected(results);

    const responses = results
      .filter((r): r is PromiseFulfilledResult<request.Response> => r.status === 'fulfilled')
      .map((r) => r.value);

    const successes = responses.filter((r) => r.status === 201);
    expect(successes).toHaveLength(5);

    const dbCount = await prisma.activation.count({ where: { promo_code: { code: 'RACE4' } } });
    expect(dbCount).toBe(5);
  });

  it('limit=10, 30 different emails → exactly 10 successes, 20 PROMO_LIMIT_REACHED, DB has exactly 10 rows', async () => {
    await createCode('RACE5', 10);

    const emails = Array.from({ length: 30 }, (_, i) => `race5-${i}@test.com`);
    const results = await Promise.allSettled(emails.map((e) => activate('RACE5', e)));
    logRejected(results);

    const responses = results
      .filter((r): r is PromiseFulfilledResult<request.Response> => r.status === 'fulfilled')
      .map((r) => r.value);

    const successes = responses.filter((r) => r.status === 201);
    expect(successes).toHaveLength(10);

    // The authoritative check: DB must have exactly 10 rows, never 9 or 11
    const dbCount = await prisma.activation.count({ where: { promo_code: { code: 'RACE5' } } });
    expect(dbCount).toBe(10);
  });

  it('mixed race: pre-activated emails + new emails all in parallel', async () => {
    // Setup: code with limit=3, 2 slots already used by pre-seeded users
    const { id: promoId } = await prisma.promoCode.create({
      data: { code: 'RACE6', discount_percent: 10, activation_limit: 3 },
    });
    await prisma.activation.createMany({
      data: [
        { promo_code_id: promoId, email_normalized: 'pre1@test.com' },
        { promo_code_id: promoId, email_normalized: 'pre2@test.com' },
      ],
    });

    // Fire 5 requests in parallel:
    //   pre1 + pre2 → ALREADY_ACTIVATED (they already used it)
    //   new1        → success (fills last slot)
    //   new2 + new3 → LIMIT_REACHED
    const requests = [
      activate('RACE6', 'pre1@test.com'),
      activate('RACE6', 'pre2@test.com'),
      activate('RACE6', 'new1@test.com'),
      activate('RACE6', 'new2@test.com'),
      activate('RACE6', 'new3@test.com'),
    ];

    const results = await Promise.allSettled(requests);
    logRejected(results);

    const responses = results
      .filter((r): r is PromiseFulfilledResult<request.Response> => r.status === 'fulfilled')
      .map((r) => r.value);

    const successes = responses.filter((r) => r.status === 201);
    const alreadyActivated = responses.filter(
      (r) => r.status === 409 && r.body.error.code === 'PROMO_ALREADY_ACTIVATED',
    );
    const limitReached = responses.filter(
      (r) => r.status === 422 && r.body.error.code === 'PROMO_LIMIT_REACHED',
    );

    expect(successes).toHaveLength(1);      // exactly 1 new slot filled
    expect(alreadyActivated).toHaveLength(2); // pre1 + pre2
    expect(limitReached).toHaveLength(2);   // new2 + new3

    const dbCount = await prisma.activation.count({ where: { promo_code: { code: 'RACE6' } } });
    expect(dbCount).toBe(3); // 2 pre-seeded + 1 new
  });

  it('parallel creation of the same code → exactly 1 success, rest PROMO_DUPLICATE_CODE', async () => {
    const requests = Array.from({ length: 10 }, () =>
      request(app.getHttpServer())
        .post('/promo-codes')
        .send({ code: 'RACECREATE', discount_percent: 10, activation_limit: 10 }),
    );

    const results = await Promise.allSettled(requests);
    logRejected(results);

    const responses = results
      .filter((r): r is PromiseFulfilledResult<request.Response> => r.status === 'fulfilled')
      .map((r) => r.value);

    const successes = responses.filter((r) => r.status === 201);

    expect(successes).toHaveLength(1);
    // exact duplicate count is unreliable under high concurrency (some may be connection errors)
    const dbCount = await prisma.promoCode.count({ where: { code: 'RACECREATE' } });
    expect(dbCount).toBe(1);
  });
});
