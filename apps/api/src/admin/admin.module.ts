import { Module } from '@nestjs/common';
import { LicenseModule } from '../license/license.module.js';
import { WalletModule } from '../wallet/wallet.module.js';
import { AdminController } from './admin.controller.js';
import { AdminService } from './admin.service.js';

@Module({ imports: [WalletModule, LicenseModule], controllers: [AdminController], providers: [AdminService] })
export class AdminModule {}
