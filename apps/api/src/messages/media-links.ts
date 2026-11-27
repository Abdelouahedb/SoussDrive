import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { config } from '../config.js';

/** Durée de validité d'un lien de photo ou de vidéo. */
const LINK_TTL = '6h';

interface MediaClaims {
  /** Identifiant du message. */
  mid: string;
  purpose: 'chat-media';
}

/**
 * Liens signés pour les photos et vidéos de la messagerie. Ils ne sont donnés qu'aux deux participants
 * de la course et expirent : une image ou une vidéo peut ainsi être affichée sans en-tête
 * d'authentification (lecteurs vidéo natifs, web), sans être publique.
 */
@Injectable()
export class MediaLinks {
  constructor(private readonly jwt: JwtService) {}

  sign(messageId: string): Promise<string> {
    const claims: MediaClaims = { mid: messageId, purpose: 'chat-media' };
    return this.jwt.signAsync(claims, { secret: config.jwtAccessSecret, expiresIn: LINK_TTL as never });
  }

  async verify(token: string): Promise<string | null> {
    try {
      const c = await this.jwt.verifyAsync<MediaClaims>(token, { secret: config.jwtAccessSecret });
      return c.purpose === 'chat-media' ? c.mid : null;
    } catch {
      return null;
    }
  }
}
