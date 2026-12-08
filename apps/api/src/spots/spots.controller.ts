import { Controller, Get, NotFoundException, Param, Query, Res } from '@nestjs/common';
import { SkipThrottle } from '@nestjs/throttler';
import { spotsQuerySchema } from '@soussdrive/shared';
import type { Response } from 'express';
import type { z } from 'zod';
import { Public } from '../common/auth.decorators.js';
import { uuidParam } from '../common/params.js';
import { SPOT_FILE_RE, SPOT_PHOTO_DIR } from './spot-photos.js';
import { SpotsService } from './spots.service.js';

type SpotsQuery = z.output<typeof spotsQuerySchema>;

@Controller('spots')
export class SpotsController {
  constructor(private readonly spots: SpotsService) {}

  @Get()
  list(@Query({ schema: spotsQuerySchema }) q: SpotsQuery) {
    return this.spots.list(q);
  }

  /**
   * Déclarée avant `:id` pour que « photos » ne soit pas pris pour un identifiant.
   * Hors de la limite globale de requêtes : une visite de Découvrir charge une vingtaine de photos,
   * et derrière `pnpm share` tous les téléphones arrivent par la même adresse IP.
   */
  @Public()
  @SkipThrottle()
  @Get('photos/:file')
  photo(@Param('file') file: string, @Res() res: Response) {
    if (!SPOT_FILE_RE.test(file)) throw new NotFoundException();
    // `root` plutôt qu'un chemin absolu : sinon un dossier en point dans le chemin d'installation donne un 404.
    res.sendFile(
      file,
      { root: SPOT_PHOTO_DIR, headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=604800, immutable' } },
      (err) => {
        if (err && !res.headersSent) res.status(404).json({ statusCode: 404, message: 'Not Found' });
      },
    );
  }

  @Get(':id')
  detail(@Param('id', uuidParam) id: string, @Query({ schema: spotsQuerySchema }) q: SpotsQuery) {
    return this.spots.detail(id, q);
  }
}
