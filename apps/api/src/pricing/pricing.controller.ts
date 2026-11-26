import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { quoteSchema, type QuoteInput } from '@soussdrive/shared';
import { Public } from '../common/auth.decorators.js';
import { PricingService } from './pricing.service.js';
import { SettingsService } from './settings.service.js';

@Controller('pricing')
export class PricingController {
  constructor(
    private readonly pricing: PricingService,
    private readonly settings: SettingsService,
  ) {}

  /** Prix minimum pour un trajet (affiché avant la publication d'une demande). */
  @Post('quote')
  @HttpCode(200)
  quote(@Body({ schema: quoteSchema }) body: QuoteInput) {
    return this.pricing.quote(body);
  }

  /** Prix des carburants et règles en vigueur, pour que chacun comprenne le calcul. */
  @Public()
  @Get('settings')
  getSettings() {
    return this.settings.get();
  }
}
