import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { changePasswordSchema, loginSchema, refreshSchema, registerSchema } from '@soussdrive/shared';
import type { z } from 'zod';
import { CurrentUser, Public, type AuthUser } from '../common/auth.decorators.js';
import { AuthService } from './auth.service.js';

// Limite par adresse IP, assez large pour un Wi-Fi partagé (école, café) :
// la vraie protection contre les essais de mots de passe est par numéro (voir login-attempts.ts).
const AUTH_LIMIT = { default: { limit: 30, ttl: 60_000 } };

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Throttle(AUTH_LIMIT)
  @Post('register')
  register(@Body({ schema: registerSchema }) body: z.output<typeof registerSchema>) {
    return this.auth.register(body);
  }

  @Public()
  @Throttle(AUTH_LIMIT)
  @Post('login')
  @HttpCode(200)
  login(@Body({ schema: loginSchema }) body: z.output<typeof loginSchema>) {
    return this.auth.login(body.phone, body.password);
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  refresh(@Body({ schema: refreshSchema }) body: z.output<typeof refreshSchema>) {
    return this.auth.refresh(body.refreshToken);
  }

  @Throttle(AUTH_LIMIT)
  @Post('password')
  @HttpCode(200)
  changePassword(
    @CurrentUser() user: AuthUser,
    @Body({ schema: changePasswordSchema }) body: z.output<typeof changePasswordSchema>,
  ) {
    return this.auth.changePassword(user.id, body.currentPassword, body.newPassword);
  }

  @Post('logout')
  @HttpCode(204)
  logout(@CurrentUser() user: AuthUser) {
    return this.auth.logout(user.id);
  }
}
