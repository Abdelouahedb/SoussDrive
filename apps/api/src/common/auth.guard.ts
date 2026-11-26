import {
  type CanActivate,
  type ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Role } from '../generated/prisma/client.js';
import { config } from '../config.js';
import { IS_PUBLIC, ROLES, type AuthUser } from './auth.decorators.js';

export interface AccessPayload {
  sub: string;
  role: Role;
}

/**
 * Garde globale : toute route exige un jeton d'accès valide, sauf celles marquées @Public().
 * Vérifie aussi les rôles déclarés avec @Roles().
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = ctx.switchToHttp().getRequest();
    const header: string | undefined = req.headers?.authorization;
    const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
    if (!token) throw new UnauthorizedException('Connectez-vous pour continuer.');

    let payload: AccessPayload;
    try {
      payload = await this.jwt.verifyAsync<AccessPayload>(token, { secret: config.jwtAccessSecret });
    } catch {
      throw new UnauthorizedException('Votre session a expiré. Reconnectez-vous.');
    }
    const user: AuthUser = { id: payload.sub, role: payload.role };
    req.user = user;

    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(ROLES, targets);
    if (roles?.length && !roles.includes(user.role)) {
      throw new ForbiddenException('Cette action n’est pas disponible pour votre type de compte.');
    }
    return true;
  }
}
