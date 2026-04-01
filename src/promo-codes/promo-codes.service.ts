import { HttpException, HttpStatus, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PromoDuplicateCodeError, PromoNotFoundError } from '../common/exceptions/domain.exceptions';
import { normalizeCode } from '../common/utils/normalize';
import { CreatePromoCodeDto } from './dto/create-promo-code.dto';
import { UpdatePromoCodeDto } from './dto/update-promo-code.dto';
import { QueryPromoCodesDto } from './dto/query-promo-codes.dto';

@Injectable()
export class PromoCodesService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreatePromoCodeDto) {
    try {
      return await this.prisma.promoCode.create({
        data: {
          code: dto.code, // already normalized by DTO @Transform
          discount_percent: dto.discount_percent,
          activation_limit: dto.activation_limit,
          expires_at: dto.expires_at ? new Date(dto.expires_at) : null,
        },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new PromoDuplicateCodeError(dto.code);
      }
      throw err;
    }
  }

  async findAll(query: QueryPromoCodesDto) {
    const [promoCodes, total] = await Promise.all([
      this.prisma.promoCode.findMany({
        skip: query.offset,
        take: query.limit,
        orderBy: { created_at: 'desc' },
        include: { _count: { select: { activations: true } } },
      }),
      this.prisma.promoCode.count(),
    ]);

    return {
      items: promoCodes.map(({ _count, ...rest }) => ({
        ...rest,
        activation_count: _count.activations,
      })),
      total,
      limit: query.limit,
      offset: query.offset,
    };
  }

  async findOne(rawCode: string) {
    const code = normalizeCode(rawCode);
    const promoCode = await this.prisma.promoCode.findUnique({
      where: { code },
      include: { _count: { select: { activations: true } } },
    });

    if (!promoCode) throw new PromoNotFoundError(code);

    const { _count, ...rest } = promoCode;
    return { ...rest, activation_count: _count.activations };
  }

  async update(rawCode: string, dto: UpdatePromoCodeDto) {
    if (
      dto.discount_percent === undefined &&
      dto.activation_limit === undefined &&
      dto.expires_at === undefined
    ) {
      throw new HttpException(
        { error: { code: 'VALIDATION_ERROR', message: 'At least one field must be provided for update' } },
        HttpStatus.BAD_REQUEST,
      );
    }

    const code = normalizeCode(rawCode);

    try {
      return await this.prisma.promoCode.update({
        where: { code },
        data: {
          ...(dto.discount_percent !== undefined && { discount_percent: dto.discount_percent }),
          ...(dto.activation_limit !== undefined && { activation_limit: dto.activation_limit }),
          ...(dto.expires_at !== undefined && {
            expires_at: dto.expires_at ? new Date(dto.expires_at) : null,
          }),
        },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') {
        throw new PromoNotFoundError(code);
      }
      throw err;
    }
  }

  async remove(rawCode: string) {
    const code = normalizeCode(rawCode);

    try {
      await this.prisma.promoCode.delete({ where: { code } });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2025') {
        throw new PromoNotFoundError(code);
      }
      throw err;
    }
  }
}
