import { Module } from '@nestjs/common';
import { FaceModule } from '../face/face.module.js';
import { LicenseService } from './license.service.js';

/** Dossier du permis : envoi par le conducteur, décision de l'admin. Les routes restent dans users/ et admin/. */
@Module({
  imports: [FaceModule],
  providers: [LicenseService],
  exports: [LicenseService],
})
export class LicenseModule {}
