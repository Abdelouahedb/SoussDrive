import { Module } from '@nestjs/common';
import { PricingModule } from '../pricing/pricing.module.js';
import { AdminSpotsController } from './admin-spots.controller.js';
import { AdminSpotsService } from './admin-spots.service.js';
import { SpotsController } from './spots.controller.js';
import { SpotsService } from './spots.service.js';

@Module({
  imports: [PricingModule],
  controllers: [SpotsController, AdminSpotsController],
  providers: [SpotsService, AdminSpotsService],
  exports: [SpotsService],
})
export class SpotsModule {}
