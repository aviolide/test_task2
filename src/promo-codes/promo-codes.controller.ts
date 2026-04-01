import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { PromoCodesService } from './promo-codes.service';
import { CreatePromoCodeDto } from './dto/create-promo-code.dto';
import { UpdatePromoCodeDto } from './dto/update-promo-code.dto';
import { QueryPromoCodesDto } from './dto/query-promo-codes.dto';

@Controller('promo-codes')
export class PromoCodesController {
  constructor(private readonly promoCodesService: PromoCodesService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  create(@Body() dto: CreatePromoCodeDto) {
    return this.promoCodesService.create(dto);
  }

  @Get()
  findAll(@Query() query: QueryPromoCodesDto) {
    return this.promoCodesService.findAll(query);
  }

  @Get(':code')
  findOne(@Param('code') code: string) {
    return this.promoCodesService.findOne(code);
  }

  @Patch(':code')
  update(@Param('code') code: string, @Body() dto: UpdatePromoCodeDto) {
    return this.promoCodesService.update(code, dto);
  }

  @Delete(':code')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(@Param('code') code: string) {
    return this.promoCodesService.remove(code);
  }
}
