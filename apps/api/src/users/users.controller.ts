import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { updateProfileSchema } from '@soussdrive/shared';
import type { z } from 'zod';
import { CurrentUser, Roles, type AuthUser } from '../common/auth.decorators.js';
import { uuidParam } from '../common/params.js';
import { licenseUploadOptions } from './uploads.js';
import { UsersService } from './users.service.js';

@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('me')
  me(@CurrentUser() user: AuthUser) {
    return this.users.me(user.id);
  }

  @Patch('me')
  update(@CurrentUser() user: AuthUser, @Body({ schema: updateProfileSchema }) body: z.output<typeof updateProfileSchema>) {
    return this.users.update(user.id, body);
  }

  @Roles('DRIVER')
  @Post('me/license')
  @UseInterceptors(FileInterceptor('photo', licenseUploadOptions))
  uploadLicense(@CurrentUser() user: AuthUser, @UploadedFile() file?: Express.Multer.File) {
    if (!file) throw new BadRequestException('Ajoutez la photo de votre permis.');
    return this.users.submitLicense(user.id, file.filename);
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
