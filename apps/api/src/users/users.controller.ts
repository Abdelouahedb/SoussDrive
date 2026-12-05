import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, UploadedFiles, UseInterceptors } from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { pushTokenSchema, updateProfileSchema, verifyEmailSchema } from '@soussdrive/shared';
import type { z } from 'zod';
import { CurrentUser, Roles, type AuthUser } from '../common/auth.decorators.js';
import { uuidParam } from '../common/params.js';
import { LICENSE_FIELDS, licenseUploadOptions, type LicenseFiles } from '../license/license-uploads.js';
import { LicenseService } from '../license/license.service.js';
import { PushService } from '../push/push.service.js';
import { UsersService } from './users.service.js';

@Controller('users')
export class UsersController {
  constructor(
    private readonly users: UsersService,
    private readonly push: PushService,
    private readonly license: LicenseService,
  ) {}

  /** L'app enregistre le jeton de notification de l'appareil après la connexion. */
  @Post('me/push-tokens')
  @HttpCode(204)
  registerPushToken(@CurrentUser() user: AuthUser, @Body({ schema: pushTokenSchema }) body: z.output<typeof pushTokenSchema>) {
    return this.push.register(user.id, body.token, body.platform);
  }

  /** À la déconnexion, l'appareil ne doit plus recevoir les notifications de ce compte. */
  @Delete('me/push-tokens')
  @HttpCode(204)
  unregisterPushToken(@CurrentUser() user: AuthUser, @Body({ schema: pushTokenSchema }) body: z.output<typeof pushTokenSchema>) {
    return this.push.unregister(user.id, body.token);
  }

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.users.me(user.id);
  }

  @Patch('me')
  update(@CurrentUser() user: AuthUser, @Body({ schema: updateProfileSchema }) body: z.output<typeof updateProfileSchema>) {
    return this.users.update(user.id, body);
  }

  /** Envoie un code à 6 chiffres à l'adresse e-mail du profil. */
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @Post('me/email/send-code')
  @HttpCode(204)
  sendEmailCode(@CurrentUser() user: AuthUser) {
    return this.users.sendEmailCode(user.id);
  }

  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('me/email/verify')
  @HttpCode(200)
  verifyEmail(@CurrentUser() user: AuthUser, @Body({ schema: verifyEmailSchema }) body: z.output<typeof verifyEmailSchema>) {
    return this.users.verifyEmail(user.id, body.code);
  }

  /** F8 : recto et verso du permis plus un selfie. Limité, car chaque envoi lance l'analyse des visages. */
  @Roles('DRIVER')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @Post('me/license')
  @UseInterceptors(FileFieldsInterceptor(LICENSE_FIELDS, licenseUploadOptions))
  submitLicense(@CurrentUser() user: AuthUser, @UploadedFiles() files?: LicenseFiles) {
    return this.license.submit(user.id, files ?? {});
  }

  @Roles('DRIVER')
  @Get('me/earnings')
  earnings(@CurrentUser() user: AuthUser) {
    return this.users.earnings(user.id);
  }

  @Get(':id')
  profile(@Param('id', uuidParam) id: string) {
    return this.users.publicProfile(id);
  }
}
