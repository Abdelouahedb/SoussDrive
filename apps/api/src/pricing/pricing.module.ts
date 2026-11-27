import { Global, Module } from '@nestjs/common';
import { GeoController } from './geo.controller.js';
import { GeoService } from './geo.service.js';
import { PricingController } from './pricing.controller.js';
import { PricingService } from './pricing.service.js';
import { RoutingService } from './routing.service.js';
import { SettingsService } from './settings.service.js';

@Global()
@Module({
  controllers: [PricingController, GeoController],
  providers: [PricingService, RoutingService, SettingsService, GeoService],
  exports: [PricingService, SettingsService, RoutingService, GeoService],
})
export class PricingModule {}
