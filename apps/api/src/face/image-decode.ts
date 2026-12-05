import sharp from 'sharp';

/** Le fichier reçu n'est pas une image lisible : format inconnu, fichier tronqué, texte… */
export class UnreadableImageError extends Error {
  constructor(cause: unknown) {
    super('Image illisible.', { cause });
    this.name = 'UnreadableImageError';
  }
}

/**
 * Prépare une photo pour OpenCV. Elle est d'abord redressée selon son orientation EXIF :
 * un portrait de téléphone est souvent enregistré couché. Elle est ensuite réduite à `maxSide` pixels
 * au plus sur le plus grand côté, ce qui garde l'analyse rapide, puis décodée en pixels RGBA.
 */
export async function decodeForAnalysis(
  buf: Buffer,
  maxSide = 1280,
): Promise<{ data: Uint8ClampedArray; width: number; height: number }> {
  try {
    const { data, info } = await sharp(buf)
      .rotate()
      .resize({ width: maxSide, height: maxSide, fit: 'inside', withoutEnlargement: true })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    return {
      data: new Uint8ClampedArray(data.buffer, data.byteOffset, data.length),
      width: info.width,
      height: info.height,
    };
  } catch (e) {
    throw new UnreadableImageError(e);
  }
}
