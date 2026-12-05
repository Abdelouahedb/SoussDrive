import sharp from 'sharp';
import { decodeForAnalysis, UnreadableImageError } from './image-decode.js';

/** Un JPEG gris uni, créé en mémoire : aucune photo n'est stockée dans le dépôt. */
function grayJpeg(width: number, height: number) {
  return sharp({ create: { width, height, channels: 3, background: { r: 128, g: 128, b: 128 } } }).jpeg();
}

describe('decodeForAnalysis', () => {
  it('réduit une grande photo à 1280 px sur le plus grand côté, en RGBA', async () => {
    const img = await decodeForAnalysis(await grayJpeg(2000, 1000).toBuffer());
    expect([img.width, img.height]).toEqual([1280, 640]);
    expect(img.data.length).toBe(1280 * 640 * 4);
  });

  it('garde la taille d’une petite photo', async () => {
    const img = await decodeForAnalysis(await grayJpeg(300, 200).toBuffer());
    expect([img.width, img.height]).toEqual([300, 200]);
  });

  it('redresse une photo de téléphone selon son orientation EXIF', async () => {
    const img = await decodeForAnalysis(await grayJpeg(200, 100).withMetadata({ orientation: 6 }).toBuffer());
    expect([img.width, img.height]).toEqual([100, 200]);
  });

  it('rejette un fichier qui n’est pas une image', async () => {
    await expect(decodeForAnalysis(Buffer.from('pas une image'))).rejects.toBeInstanceOf(UnreadableImageError);
  });
});
