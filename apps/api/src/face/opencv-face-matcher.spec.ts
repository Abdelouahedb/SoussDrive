import { Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { OpenCvFaceMatcher, SFACE_FILE, YUNET_FILE } from './opencv-face-matcher.js';

const MODELS_DIR = fileURLToPath(new URL('../../models', import.meta.url));
const modelsPresent = existsSync(join(MODELS_DIR, YUNET_FILE)) && existsSync(join(MODELS_DIR, SFACE_FILE));

/** Un JPEG gris uni, créé en mémoire : aucune photo de visage n'est stockée dans le dépôt. */
function grayJpeg(width: number, height: number) {
  return sharp({ create: { width, height, channels: 3, background: { r: 128, g: 128, b: 128 } } })
    .jpeg()
    .toBuffer();
}

describe('OpenCvFaceMatcher sans modèles', () => {
  afterEach(() => {
    vi.doUnmock('@techstark/opencv-js');
    vi.restoreAllMocks();
  });

  it('reste indisponible, sans charger OpenCV, et ne le signale qu’une fois', async () => {
    const cvImported = vi.fn();
    vi.doMock('@techstark/opencv-js', () => {
      cvImported();
      return { default: Promise.resolve({}) };
    });
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const missing = join(tmpdir(), `soussdrive-sans-modeles-${randomUUID()}`);

    const matcher = new OpenCvFaceMatcher(missing);
    expect(await matcher.ready()).toBe(false);
    expect(await matcher.analyze(Buffer.from('a'), Buffer.from('b'))).toEqual({ status: 'UNAVAILABLE' });
    expect(await matcher.analyze(Buffer.from('a'), Buffer.from('b'))).toEqual({ status: 'UNAVAILABLE' });

    expect(cvImported).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      `Vérification du visage désactivée : modèles absents dans ${missing}. Lancez pnpm --filter api models:download.`,
    );
  });
});

describe.skipIf(!modelsPresent)('OpenCvFaceMatcher avec les modèles', { timeout: 60_000 }, () => {
  let matcher: OpenCvFaceMatcher;
  beforeAll(() => {
    matcher = new OpenCvFaceMatcher(MODELS_DIR);
  });

  it('charge les modèles', async () => {
    expect(await matcher.ready()).toBe(true);
  });

  it('ne trouve aucun visage sur une image grise', async () => {
    const gray = await grayJpeg(640, 480);
    expect(await matcher.analyze(gray, gray)).toEqual({ status: 'NO_FACE_ON_SELFIE' });
  });

  it('traite un selfie illisible comme un selfie sans visage', async () => {
    expect(await matcher.analyze(Buffer.from('x'), await grayJpeg(640, 480))).toEqual({ status: 'NO_FACE_ON_SELFIE' });
  });

  it('analyse le selfie avant le recto', async () => {
    expect(await matcher.analyze(await grayJpeg(640, 480), Buffer.from('x'))).toEqual({ status: 'NO_FACE_ON_SELFIE' });
  });
});
