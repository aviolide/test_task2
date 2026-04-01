import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { normalizeCode } from '../../common/utils/normalize';

export class CreatePromoCodeDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  @Matches(/^\S+$/, { message: 'code must not contain spaces' })
  @Transform(({ value }) => normalizeCode(value))
  code: string;

  @IsInt()
  @Min(1, { message: 'discount_percent must be at least 1' })
  @Max(100, { message: 'discount_percent must not exceed 100' })
  discount_percent: number;

  @IsInt()
  @Min(1, { message: 'activation_limit must be at least 1' })
  activation_limit: number;

  @IsOptional()
  @IsDateString({}, { message: 'expires_at must be a valid ISO 8601 datetime' })
  expires_at?: string;
}
