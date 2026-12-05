import { Logger } from '@nestjs/common';
import { FACE_MATCH_THRESHOLD } from '@soussdrive/shared';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { SELFIE_MIN_SCORE } from './face-geometry.js';
import { OpenCvFaceMatcher, SFACE_FILE, YUNET_FILE } from './opencv-face-matcher.js';

const MODELS_DIR = fileURLToPath(new URL('../../models', import.meta.url));
const modelsPresent = existsSync(join(MODELS_DIR, YUNET_FILE)) && existsSync(join(MODELS_DIR, SFACE_FILE));

/** Un JPEG gris uni, créé en mémoire : aucune photo de visage n'est stockée dans le dépôt. */
function grayJpeg(width: number, height: number) {
  return sharp({ create: { width, height, channels: 3, background: { r: 128, g: 128, b: 128 } } })
    .jpeg()
    .toBuffer();
}

/**
 * Un visage dessiné en SVG (cheveux, peau, sourcils, yeux, nez, bouche) et rendu en mémoire par sharp.
 * YuNet le prend pour un visage : tout le moteur est testé sans qu'aucune photo de personne soit stockée.
 * Le dessin mesure 200 × 260 unités.
 */
const FACE_DEFS = `<defs>
  <radialGradient id="skin" cx="50%" cy="45%" r="60%"><stop offset="0%" stop-color="#e8b894"/><stop offset="80%" stop-color="#c98d66"/><stop offset="100%" stop-color="#8a5a3c"/></radialGradient>
  <radialGradient id="eye" cx="50%" cy="50%" r="50%"><stop offset="0%" stop-color="#1b1b1b"/><stop offset="60%" stop-color="#3a2a20"/><stop offset="100%" stop-color="#fff"/></radialGradient>
</defs>`;
const FACE_SHAPES = `<ellipse cx="100" cy="135" rx="88" ry="118" fill="#2b1d14"/>
  <ellipse cx="100" cy="140" rx="80" ry="108" fill="url(#skin)"/>
  <path d="M45 100 Q70 88 88 100" stroke="#2b1d14" stroke-width="7" fill="none"/>
  <path d="M112 100 Q130 88 155 100" stroke="#2b1d14" stroke-width="7" fill="none"/>
  <ellipse cx="68" cy="120" rx="17" ry="9" fill="#fff"/><circle cx="68" cy="120" r="7.5" fill="url(#eye)"/>
  <ellipse cx="132" cy="120" rx="17" ry="9" fill="#fff"/><circle cx="132" cy="120" r="7.5" fill="url(#eye)"/>
  <path d="M100 125 L92 168 Q100 175 108 168 Z" fill="#b07552" opacity="0.8"/>
  <path d="M72 198 Q100 214 128 198 Q100 206 72 198 Z" fill="#8c3b37"/>
  <ellipse cx="100" cy="250" rx="60" ry="30" fill="#c98d66"/>`;

/** Un visage dessiné de `width` pixels de large. Sans position, il est centré, un peu au-dessus du milieu. */
type DrawnFace = { width: number; left?: number; top?: number };

function drawing(width: number, height: number, background: string, faces: DrawnFace[]) {
  const groups = faces.map((face) => {
    const scale = face.width / 200;
    const left = face.left ?? (width - face.width) / 2;
    const top = face.top ?? (height - 260 * scale) / 2.4;
    return `<g transform="translate(${left},${top}) scale(${scale})">${FACE_SHAPES}</g>`;
  });
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${FACE_DEFS}<rect width="100%" height="100%" fill="${background}"/>${groups.join('')}</svg>`;
  return sharp(Buffer.from(svg));
}

/** Un selfie comme l'app l'envoie : un portrait de 1200 × 1600 en JPEG. */
function selfieJpeg(...faces: DrawnFace[]) {
  return drawing(1200, 1600, '#6f8fa8', faces).jpeg({ quality: 80 }).toBuffer();
}

/** Un recto : une carte en paysage de 1600 × 1000, avec la photo du titulaire. */
function frontJpeg(faceWidth = 260) {
  return drawing(1600, 1000, '#d9d2c3', [{ width: faceWidth }]).jpeg({ quality: 80 }).toBuffer();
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
    expect(await matcher.inspect(Buffer.from('a'))).toEqual({ status: 'UNAVAILABLE' });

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

  /** La similarité d'une analyse qui doit aboutir ; sinon le test échoue en donnant le statut reçu. */
  async function similarityOf(selfie: Buffer, front: Buffer): Promise<number> {
    const result = await matcher.analyze(selfie, front);
    if (result.status !== 'COMPUTED') throw new Error(`Analyse attendue : COMPUTED. Reçu : ${result.status}.`);
    return result.similarity;
  }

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

  it('reconnaît la même personne sur un selfie pris de près, le visage sur deux tiers de la largeur', async () => {
    expect(await similarityOf(await selfieJpeg({ width: 750 }), await frontJpeg())).toBeGreaterThanOrEqual(FACE_MATCH_THRESHOLD);
  });

  it('reconnaît la même personne quand le visage remplit presque tout le selfie', async () => {
    expect(await similarityOf(await selfieJpeg({ width: 1100 }), await frontJpeg())).toBeGreaterThanOrEqual(FACE_MATCH_THRESHOLD);
  });

  it('trouve encore la photo du recto quand la carte a été prise de loin', async () => {
    expect((await matcher.analyze(await selfieJpeg({ width: 475 }), await frontJpeg(45))).status).toBe('COMPUTED');
  });

  it('refuse un selfie où deux personnes se tiennent côte à côte', async () => {
    const twoPeople = await selfieJpeg({ width: 450, left: 100, top: 400 }, { width: 450, left: 650, top: 420 });
    expect(await matcher.analyze(twoPeople, await frontJpeg())).toEqual({ status: 'MULTIPLE_FACES_ON_SELFIE' });
  });

  it('accepte un petit visage en arrière-plan, comme une affiche', async () => {
    const withPoster = await selfieJpeg({ width: 600 }, { width: 120, left: 40, top: 40 });
    expect(await similarityOf(withPoster, await frontJpeg())).toBeGreaterThanOrEqual(FACE_MATCH_THRESHOLD);
  });

  it('redresse un selfie enregistré couché, grâce à son orientation EXIF', async () => {
    const lying = await sharp(await selfieJpeg({ width: 475 }))
      .rotate(270)
      .withMetadata({ orientation: 6 })
      .jpeg()
      .toBuffer();
    expect(await similarityOf(lying, await frontJpeg())).toBeGreaterThanOrEqual(FACE_MATCH_THRESHOLD);
  });

  it('laisse Node répondre pendant l’analyse : aucune étape ne le bloque une seconde', async () => {
    const [selfie, front] = await Promise.all([selfieJpeg({ width: 475 }), frontJpeg()]);
    let longestBlock = 0;
    let lastTick = performance.now();
    const ticker = setInterval(() => {
      const now = performance.now();
      longestBlock = Math.max(longestBlock, now - lastTick);
      lastTick = now;
    }, 5);
    try {
      await similarityOf(selfie, front);
      // La dernière étape finit juste avant cette ligne : on la mesure aussi.
      longestBlock = Math.max(longestBlock, performance.now() - lastTick);
    } finally {
      clearInterval(ticker);
    }
    expect(longestBlock).toBeLessThan(1000);
  });

  it('donne les mêmes résultats quand deux analyses se chevauchent', async () => {
    const closeUp = [await selfieJpeg({ width: 1100 }), await frontJpeg()] as const;
    const farCard = [await selfieJpeg({ width: 300 }), await frontJpeg(45)] as const;
    const oneAfterTheOther = [await matcher.analyze(...closeUp), await matcher.analyze(...farCard)];
    const atTheSameTime = await Promise.all([matcher.analyze(...closeUp), matcher.analyze(...farCard)]);
    expect(atTheSameTime).toEqual(oneAfterTheOther);
  });

  it('décrit le visage trouvé sur une photo, avec sa taille et son score', async () => {
    const result = await matcher.inspect(await selfieJpeg({ width: 750 }));
    expect(result.status).toBe('OK');
    const faces = result.status === 'OK' ? result.faces : [];
    expect(faces).toHaveLength(1);
    expect(faces[0].score).toBeGreaterThanOrEqual(SELFIE_MIN_SCORE);
    // Le visage est dessiné sur 750 des 1200 px de large, soit 600 px à la taille d'analyse (1280 px).
    expect(faces[0].width).toBeGreaterThan(300);
    expect(faces[0].width).toBeLessThan(720);
  });

  it('liste les visages trouvés du plus grand au plus petit', async () => {
    const result = await matcher.inspect(await selfieJpeg({ width: 600 }, { width: 120, left: 40, top: 40 }));
    const faces = result.status === 'OK' ? result.faces : [];
    expect(faces).toHaveLength(2);
    expect(faces[0].width).toBeGreaterThan(faces[1].width);
  });

  it('ne décrit aucun visage sur une image grise, et signale une photo illisible', async () => {
    expect(await matcher.inspect(await grayJpeg(640, 480))).toEqual({ status: 'OK', faces: [] });
    expect(await matcher.inspect(Buffer.from('x'))).toEqual({ status: 'UNREADABLE' });
  });
});
