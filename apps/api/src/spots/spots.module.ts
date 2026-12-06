import { Module } from '@nestjs/common';
import { SpotsController } from './spots.controller.js';
import { SpotsService } from './spots.service.js';

@Module({ controllers: [SpotsController], providers: [SpotsService], exports: [SpotsService] })
export class SpotsModule {}
