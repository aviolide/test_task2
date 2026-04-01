import { IsDateString, IsInt, IsOptional, Max, Min } from 'class-validator';
import { Transform } from 'class-transformer';

export class UpdatePromoCodeDto {
  @IsOptional()
  @IsInt()
  @Min(1, { message: 'discount_percent must be at least 1' })
  @Max(100, { message: 'discount_percent must not exceed 100' })
  discount_percent?: number;

  @IsOptional()
  @IsInt()
  @Min(1, { message: 'activation_limit must be at least 1' })
  activation_limit?: number;

  @IsOptional()
  @Transform(({ value }) => (value === null ? null : value))
  @IsDateString({}, { message: 'expires_at must be a valid ISO 8601 datetime' })
  expires_at?: string | null;
}
