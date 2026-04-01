import { INestApplication, ValidationPipe, HttpStatus, HttpException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { TestDatabaseModule } from './modules/test-database.module';
import { TestDatabaseService, SeedResult } from './modules/test-database.service';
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

describe('ActivationsController (e2e)', () => {
  let app: INestApplication;
  let testDb: TestDatabaseService;
  let prisma: PrismaService;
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
    prisma = moduleRef.get(PrismaService);
  });

  afterAll(async () => {
    await testDb.cleanup();
    await app.close();
  });

  beforeEach(async () => {
    seed = await testDb.seed();
  });

  function activate(code: string, email: string) {
    return request(app.getHttpServer())
      .post(`/promo-codes/${code}/activate`)
      .send({ email });
  }

  describe('POST /promo-codes/:code/activate', () => {
    it('activates successfully and returns discount info', async () => {
      const res = await activate(seed.promoCodes.active.code, 'newuser@example.com');
    
      expect(res.status).toBe(201);
      expect(res.body.promo_code).toBe(seed.promoCodes.active.code);
      expect(res.body.email).toBe('newuser@example.com');
      expect(res.body.discount_percent).toBe(20);
      expect(res.body.activated_at).toBeTruthy();
      expect(res.body.activation_id).toBeTruthy();
    });

    it('normalizes email to lowercase', async () => {
      const res = await activate(seed.promoCodes.active.code, 'NewUser@EXAMPLE.COM');

      expect(res.status).toBe(201);
      expect(res.body.email).toBe('newuser@example.com');
    });

    it('normalizes code to uppercase for lookup', async () => {
      const res = await activate(seed.promoCodes.active.code.toLowerCase(), 'newuser@example.com');
      expect(res.status).toBe(201);
    });

    it('returns 404 for non-existent promo code', async () => {
      const res = await activate('GHOST', 'user@example.com');

      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe('PROMO_NOT_FOUND');
    });

    it('returns 400 for missing email', async () => {
      const res = await request(app.getHttpServer())
        .post(`/promo-codes/${seed.promoCodes.active.code}/activate`)
        .send({});

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('returns 400 for invalid email format', async () => {
      const res = await activate(seed.promoCodes.active.code, 'not-an-email');

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('returns 400 for email with no domain', async () => {
      const res = await activate(seed.promoCodes.active.code, 'user@');

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    });

    it('returns 422 for seeded expired promo code', async () => {
      const res = await activate(seed.promoCodes.expired.code, 'brand-new@example.com');

      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('PROMO_EXPIRED');
    });

    it('returns 422 for seeded FULL code (limit already reached by seeded user)', async () => {
      // SEED_FULL has limit=1 and was activated by seeded-user3 during setup
      const res = await activate(seed.promoCodes.fullLimit.code, 'newuser@example.com');

      expect(res.status).toBe(422);
      expect(res.body.error.code).toBe('PROMO_LIMIT_REACHED');
    });

    it('returns 409 when seeded user tries to activate the same code again', async () => {
      // seeded-user1 already activated SEED_ACTIVE during setup
      const seededUser = seed.users[0];
      const res = await activate(seededUser.promoCode, seededUser.email);

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('PROMO_ALREADY_ACTIVATED');
    });

    it('returns 409 when same email activates the same code twice (new users)', async () => {
      await activate(seed.promoCodes.active.code, 'fresh@example.com');
      const res = await activate(seed.promoCodes.active.code, 'fresh@example.com');

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('PROMO_ALREADY_ACTIVATED');
    });

    it('treats same email in different cases as duplicate', async () => {
      await activate(seed.promoCodes.active.code, 'case@example.com');
      const res = await activate(seed.promoCodes.active.code, 'CASE@EXAMPLE.COM');

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('PROMO_ALREADY_ACTIVATED');
    });

    it('PROMO_ALREADY_ACTIVATED takes priority over PROMO_LIMIT_REACHED', async () => {
      // seeded-user3 already used SEED_FULL which is at its limit
      // seeded-user3 tries again → must get ALREADY_ACTIVATED, not LIMIT_REACHED
      const seededUser = seed.users[2]; // seeded-user3@test.com → SEED_FULL
      const res = await activate(seededUser.promoCode, seededUser.email);

      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('PROMO_ALREADY_ACTIVATED');
    });

    it('PROMO_ALREADY_ACTIVATED takes priority over PROMO_EXPIRED', async () => {
      // Create a code that is currently valid, activate it, then expire it via direct DB update,
      // then try to activate again with the same email.
      // Business rule: a returning user gets ALREADY_ACTIVATED regardless of code state.
      const code = await prisma.promoCode.create({
        data: {
          code: 'WILLEXPIRE',
          discount_percent: 10,
          activation_limit: 10,
          expires_at: new Date(Date.now() + 60_000), // valid for now
        },
      });

      // Activate while still valid
      const first = await activate('WILLEXPIRE', 'earlybird@example.com');
      expect(first.status).toBe(201);

      // Now backdate the expiry so the code is expired
      await prisma.promoCode.update({
        where: { id: code.id },
        data: { expires_at: new Date('2000-01-01') },
      });

      // Same user tries again on an expired code → ALREADY_ACTIVATED, not EXPIRED
      const second = await activate('WILLEXPIRE', 'earlybird@example.com');
      expect(second.status).toBe(409);
      expect(second.body.error.code).toBe('PROMO_ALREADY_ACTIVATED');
    });

    it('different new emails can activate the same code up to the limit', async () => {
      // SEED_ACTIVE has limit 50, already used 2 times (seeded-user1, seeded-user2)
      const r1 = await activate(seed.promoCodes.active.code, 'a@example.com');
      const r2 = await activate(seed.promoCodes.active.code, 'b@example.com');
      const r3 = await activate(seed.promoCodes.active.code, 'c@example.com');

      expect(r1.status).toBe(201);
      expect(r2.status).toBe(201);
      expect(r3.status).toBe(201);
    });

    it('code without expires_at is always valid', async () => {
      const res = await activate(seed.promoCodes.noExpiry.code, 'user@example.com');
      expect(res.status).toBe(201);
    });
  });
});
