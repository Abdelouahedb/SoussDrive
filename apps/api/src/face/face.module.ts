import { Module } from '@nestjs/common';
import { resolve } from 'node:path';
import { config } from '../config.js';
import { FaceMatcher } from './face-matcher.js';
import { OpenCvFaceMatcher } from './opencv-face-matcher.js';

/** Fournit le moteur de comparaison des visages. Son chargement ne bloque jamais le démarrage de l'API. */
@Module({
  providers: [{ provide: FaceMatcher, useFactory: () => new OpenCvFaceMatcher(resolve(config.faceModelsDir)) }],
  exports: [FaceMatcher],
})
export class FaceModule {}
