import { Module } from '@nestjs/common';
import { ActivationsService } from './activations.service';
import { ActivationsController } from './activations.controller';

@Module({
  controllers: [ActivationsController],
  providers: [ActivationsService],
})
export class ActivationsModule {}
