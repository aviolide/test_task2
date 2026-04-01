import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../src/prisma/prisma.service';

/**
 * Promo codes created during seeding.
 * Tests can reference these by name to avoid hardcoding UUIDs.
 */
export interface SeededPromoCodes {
  active: { id: string; code: string };
  expired: { id: string; code: string };
  fullLimit: { id: string; code: string };
  noExpiry: { id: string; code: string };
}

/**
 * Users (activation records) generated during seeding.
 * Tests that verify pre-existing activations can use these.
 */
export interface SeededUser {
  email: string;
  promoCode: string;
  activationId: string;
}

export interface SeedResult {
  promoCodes: SeededPromoCodes;
  users: SeededUser[];
}

@Injectable()
export class TestDatabaseService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Seed baseline fixtures before each test suite.
   * Creates well-known promo codes and generates users (activations)
   * so tests have meaningful starting data without creating everything from scratch.
   */
  async seed(): Promise<SeedResult> {
    await this.cleanup();

    // ── Promo codes ──────────────────────────────────────────────────────────
    const [active, expired, fullLimit, noExpiry] = await Promise.all([
      this.prisma.promoCode.create({
        data: {
          code: 'SEED_ACTIVE',
          discount_percent: 20,
          activation_limit: 50,
          expires_at: new Date('2099-12-31T23:59:59Z'),
        },
      }),
      this.prisma.promoCode.create({
        data: {
          code: 'SEED_EXPIRED',
          discount_percent: 15,
          activation_limit: 100,
          expires_at: new Date('2000-01-01T00:00:00Z'),
        },
      }),
      this.prisma.promoCode.create({
        data: {
          code: 'SEED_FULL',
          discount_percent: 10,
          activation_limit: 1,
          expires_at: new Date('2099-12-31T23:59:59Z'),
        },
      }),
      this.prisma.promoCode.create({
        data: {
          code: 'SEED_NOEXPIRY',
          discount_percent: 5,
          activation_limit: 100,
          expires_at: null,
        },
      }),
    ]);

    // ── Generate users (activations) ────────────────────────────────────────
    // user1 and user2 activated SEED_ACTIVE
    // user3 activated SEED_FULL — fills its limit of 1
    const [act1, act2, act3] = await Promise.all([
      this.prisma.activation.create({
        data: { promo_code_id: active.id, email_normalized: 'seeded-user1@test.com' },
      }),
      this.prisma.activation.create({
        data: { promo_code_id: active.id, email_normalized: 'seeded-user2@test.com' },
      }),
      this.prisma.activation.create({
        data: { promo_code_id: fullLimit.id, email_normalized: 'seeded-user3@test.com' },
      }),
    ]);

    return {
      promoCodes: {
        active: { id: active.id, code: active.code },
        expired: { id: expired.id, code: expired.code },
        fullLimit: { id: fullLimit.id, code: fullLimit.code },
        noExpiry: { id: noExpiry.id, code: noExpiry.code },
      },
      users: [
        { email: 'seeded-user1@test.com', promoCode: active.code, activationId: act1.id },
        { email: 'seeded-user2@test.com', promoCode: active.code, activationId: act2.id },
        { email: 'seeded-user3@test.com', promoCode: fullLimit.code, activationId: act3.id },
      ],
    };
  }

  /**
   * Truncate all tables. Called after each test suite to remove generated data.
   */
  async cleanup(): Promise<void> {
    await this.prisma.$executeRaw`TRUNCATE TABLE activations, promo_codes RESTART IDENTITY CASCADE`;
  }
}
