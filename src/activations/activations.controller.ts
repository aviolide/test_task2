import { Body, Controller, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import { ActivationsService } from './activations.service';
import { ActivateDto } from './dto/activate.dto';

@Controller('promo-codes')
export class ActivationsController {
  constructor(private readonly activationsService: ActivationsService) {}

  @Post(':code/activate')
  @HttpCode(HttpStatus.CREATED)
  async activate(@Param('code') code: string, @Body() dto: ActivateDto) {
    const { promo, activation } = await this.activationsService.activate(code, dto.email);

    return {
      activation_id: activation.id,
      promo_code: promo.code,
      email: activation.email_normalized,
      discount_percent: promo.discount_percent,
      activated_at: activation.activated_at,
    };
  }
}
