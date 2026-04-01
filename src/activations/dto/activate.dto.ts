import { Transform } from 'class-transformer';
import { IsEmail } from 'class-validator';
import { normalizeEmail } from '../../common/utils/normalize';

export class ActivateDto {
  @IsEmail({}, { message: 'email must be a valid email address' })
  @Transform(({ value }) => normalizeEmail(value))
  email: string;
}
