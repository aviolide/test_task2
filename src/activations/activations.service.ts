import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  PromoAlreadyActivatedError,
  PromoExpiredError,
  PromoLimitReachedError,
  PromoNotFoundError,
} from '../common/exceptions/domain.exceptions';
import { normalizeCode } from '../common/utils/normalize';

interface PromoCodeRow {
  id: string;
  code: string;
  discount_percent: number;
  activation_limit: number;
  expires_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

@Injectable()
export class ActivationsService {
  constructor(private readonly prisma: PrismaService) {}

  async activate(rawCode: string, normalizedEmail: string) {
    const code = normalizeCode(rawCode);

    return this.prisma.$transaction(async (tx) => {
      // SELECT FOR UPDATE serializes concurrent activations for the same row.
      // Without this, two requests could both pass the limit check and both insert.
      const rows = await tx.$queryRaw<PromoCodeRow[]>`
        SELECT id, code, discount_percent, activation_limit, expires_at, created_at, updated_at
        FROM promo_codes
        WHERE code = ${code}
        FOR UPDATE
      `;

      if (rows.length === 0) throw new PromoNotFoundError(code);

      const promo = rows[0];

      // ALREADY_ACTIVATED is checked first — highest priority.
      // A user who already activated this code must always get ALREADY_ACTIVATED,
      // even if the code has since expired or reached its limit.
      // This prevents confusing UX where a returning user gets EXPIRED instead of
      // "you already used this".
      const existing = await tx.activation.findUnique({
        where: {
          promo_code_id_email_normalized: {
            promo_code_id: promo.id,
            email_normalized: normalizedEmail,
          },
        },
      });

      if (existing) throw new PromoAlreadyActivatedError(code, normalizedEmail);

      if (promo.expires_at !== null && promo.expires_at <= new Date()) {
        throw new PromoExpiredError(code);
      }

      const activationCount = await tx.activation.count({
        where: { promo_code_id: promo.id },
      });

      if (activationCount >= promo.activation_limit) {
        throw new PromoLimitReachedError(code);
      }

      try {
        const activation = await tx.activation.create({
          data: { promo_code_id: promo.id, email_normalized: normalizedEmail },
        });
        return { promo, activation };
      } catch (err) {
        // P2002: unique constraint — belt-and-suspenders against any race that slips through
        if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
          throw new PromoAlreadyActivatedError(code, normalizedEmail);
        }
        throw err;
      }
    });
  }
}
