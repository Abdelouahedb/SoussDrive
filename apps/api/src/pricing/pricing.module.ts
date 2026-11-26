import { Global, Module } from '@nestjs/common';
import { PricingController } from './pricing.controller.js';
import { PricingService } from './pricing.service.js';
import { RoutingService } from './routing.service.js';
import { SettingsService } from './settings.service.js';

@Global()
@Module({
  controllers: [PricingController],
  providers: [PricingService, RoutingService, SettingsService],
  exports: [PricingService, SettingsService],
})
export class PricingModule {}
