import { Logger } from '@nestjs/common';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  cosineSimilarity,
  LICENSE_MIN_SCORE,
  mergeFaces,
  pickFace,
  SELFIE_MIN_SCORE,
  SFACE_TEMPLATE,
  similarityTransform,
  type DetectedFace,
  type Point,
} from './face-geometry.js';
import { FaceMatcher, type FaceAnalysis } from './face-matcher.js';
import { decodeForAnalysis, UnreadableImageError } from './image-decode.js';

/** Détecteur de visages YuNet (OpenCV Zoo, licence MIT). */
export const YUNET_FILE = 'face_detection_yunet_2023mar.onnx';
/** Reconnaissance des visages SFace (OpenCV Zoo, licence Apache 2.0). */
export const SFACE_FILE = 'face_recognition_sface_2021dec.onnx';

/** Taille du visage aligné attendue par SFace. */
const ALIGNED_SIZE = 112;

/**
 * Plus grand côté des copies réduites où l'on cherche les visages. YuNet voit mal les visages
 * de plus de 300 px environ : sur l'image d'analyse de 1280 px, un selfie pris de près les dépasse.
 * On réunit donc ce que voient les copies de 640 et de 320 px (celle-ci pour un visage qui remplit la photo).
 */
const DETECTION_SIDES = [640, 320] as const;
/** Copie essayée seulement si les autres ne trouvent rien : un visage lointain y est mieux vu. */
const FALLBACK_SIDE = 960;

/** La petite partie d'OpenCV.js dont le moteur a besoin : les types du paquet ne décrivent pas FaceDetectorYN. */
interface Mat {
  rows: number;
  cols: number;
  data32F: Float32Array;
  delete(): void;
}
type Size = object;
interface FaceDetector {
  setInputSize(size: Size): void;
  setScoreThreshold(threshold: number): void;
  detect(image: Mat, faces: Mat): void;
}
interface Net {
  setInput(blob: Mat): void;
  forward(): Mat;
}
interface OpenCv {
  Mat: new () => Mat;
  Size: new (width: number, height: number) => Size;
  Scalar: new (a: number, b: number, c: number, d: number) => object;
  FaceDetectorYN: new (model: string, config: string, inputSize: Size, score: number, nms: number, topK: number) => FaceDetector;
  readNetFromONNX(file: string): Net;
  matFromImageData(image: DecodedImage): Mat;
  matFromArray(rows: number, cols: number, type: number, data: readonly number[]): Mat;
  cvtColor(src: Mat, dst: Mat, code: number): void;
  resize(src: Mat, dst: Mat, size: Size, fx: number, fy: number, interpolation: number): void;
  warpAffine(src: Mat, dst: Mat, m: Mat, size: Size, flags: number): void;
  blobFromImage(image: Mat, scale: number, size: Size, mean: object, swapRB: boolean, crop: boolean): Mat;
  FS_createDataFile(parent: string, name: string, data: Uint8Array, canRead: boolean, canWrite: boolean, canOwn: boolean): void;
  FS_unlink(path: string): void;
  exceptionFromPtr?(ptr: number): { msg: string };
  COLOR_RGBA2BGR: number;
  INTER_AREA: number;
  INTER_LINEAR: number;
  CV_64F: number;
}

type DecodedImage = Awaited<ReturnType<typeof decodeForAnalysis>>;

interface Engine {
  cv: OpenCv;
  detector: FaceDetector;
  net: Net;
}

/** Ce que `face:compare` montre d'une photo : chaque visage trouvé, du plus grand au plus petit. */
export type FaceInspection =
  | { status: 'UNAVAILABLE' }
  | { status: 'UNREADABLE' }
  | { status: 'OK'; faces: { width: number; height: number; score: number }[] };

/**
 * Compare le visage du selfie à celui du recto avec OpenCV.js (YuNet pour trouver les visages,
 * SFace pour leur empreinte). Le chargement démarre dès la construction et ne bloque jamais l'API :
 * sans modèles, ou si OpenCV ne démarre pas, chaque analyse renvoie UNAVAILABLE.
 * Entre deux étapes lourdes (une recherche de visages, une empreinte), l'analyse rend la main à Node :
 * l'API continue de répondre pendant ce temps.
 * L'empreinte d'un visage n'est jamais gardée : seule la similarité sort d'ici.
 */
export class OpenCvFaceMatcher extends FaceMatcher {
  private readonly logger = new Logger('FaceMatcher');
  private readonly engine: Promise<Engine | null>;

  constructor(private readonly modelsDir: string) {
    super();
    this.engine = this.load().catch((e: unknown) => {
      this.logger.warn(`Vérification du visage désactivée : ${errorMessage(null, e)}`);
      return null;
    });
  }

  /** Vaut true quand les modèles sont chargés et que le moteur est prêt. */
  async ready(): Promise<boolean> {
    return (await this.engine) !== null;
  }

  async analyze(selfie: Buffer, front: Buffer): Promise<FaceAnalysis> {
    const engine = await this.engine;
    if (!engine) return { status: 'UNAVAILABLE' };
    try {
      // Chaque étape d'OpenCV est synchrone et règle le détecteur ou le réseau partagés juste avant
      // de s'en servir : deux analyses peuvent donc alterner entre deux étapes sans se gêner.
      const [selfieImage, frontImage] = await Promise.all([decodeOrNull(selfie), decodeOrNull(front)]);
      return await this.compare(engine, selfieImage, frontImage);
    } catch (e) {
      this.logger.error(`Analyse du visage impossible : ${errorMessage(engine.cv, e)}`);
      return { status: 'UNAVAILABLE' };
    }
  }

  /**
   * Pour `face:compare` : les visages trouvés sur une photo, leur taille à l'échelle d'analyse et leur score.
   * On garde tout ce qui atteint le seuil le plus bas, celui du recto : on voit ainsi aussi les visages
   * que le seuil du selfie écarterait, ce qui aide à régler les seuils sur de vraies photos.
   */
  async inspect(photo: Buffer): Promise<FaceInspection> {
    const engine = await this.engine;
    if (!engine) return { status: 'UNAVAILABLE' };
    const image = await decodeOrNull(photo);
    if (!image) return { status: 'UNREADABLE' };
    const bgr = toBgr(engine.cv, image);
    try {
      const faces = await findFaces(engine, bgr, LICENSE_MIN_SCORE);
      return {
        status: 'OK',
        faces: [...faces]
          .sort((p, q) => q.w * q.h - p.w * p.h)
          .map((face) => ({ width: Math.round(face.w), height: Math.round(face.h), score: face.score })),
      };
    } finally {
      bgr.delete();
    }
  }

  private async load(): Promise<Engine | null> {
    const yunetPath = join(this.modelsDir, YUNET_FILE);
    const sfacePath = join(this.modelsDir, SFACE_FILE);
    if (!existsSync(yunetPath) || !existsSync(sfacePath)) {
      this.logger.warn(
        `Vérification du visage désactivée : modèles absents dans ${this.modelsDir}. Lancez pnpm --filter api models:download.`,
      );
      return null;
    }
    const [yunet, sface] = await Promise.all([readFile(yunetPath), readFile(sfacePath)]);
    const cv = await loadOpenCv();
    try {
      writeDataFile(cv, YUNET_FILE, yunet);
      writeDataFile(cv, SFACE_FILE, sface);
      const detector = new cv.FaceDetectorYN(YUNET_FILE, '', new cv.Size(320, 320), LICENSE_MIN_SCORE, 0.3, 5000);
      const net = cv.readNetFromONNX(SFACE_FILE);
      this.logger.log('Vérification du visage : modèles chargés.');
      return { cv, detector, net };
    } catch (e) {
      throw new Error(errorMessage(cv, e));
    }
  }

  /** Le selfie passe en premier : un selfie refusé l'emporte sur un recto illisible. */
  private async compare(engine: Engine, selfie: DecodedImage | null, front: DecodedImage | null): Promise<FaceAnalysis> {
    if (!selfie) return { status: 'NO_FACE_ON_SELFIE' };
    const selfieFeature = await this.embed(engine, selfie, 'selfie');
    if (selfieFeature === 'NONE') return { status: 'NO_FACE_ON_SELFIE' };
    if (selfieFeature === 'MULTIPLE') return { status: 'MULTIPLE_FACES_ON_SELFIE' };
    if (!front) return { status: 'NO_FACE_ON_LICENSE' };
    const frontFeature = await this.embed(engine, front, 'license');
    if (typeof frontFeature === 'string') return { status: 'NO_FACE_ON_LICENSE' };
    return { status: 'COMPUTED', similarity: cosineSimilarity(selfieFeature, frontFeature) };
  }

  /** Trouve le visage à comparer sur une image, puis calcule son empreinte. */
  private async embed(engine: Engine, image: DecodedImage, kind: 'selfie' | 'license'): Promise<Float32Array | 'NONE' | 'MULTIPLE'> {
    const bgr = toBgr(engine.cv, image);
    try {
      const faces = await findFaces(engine, bgr, kind === 'selfie' ? SELFIE_MIN_SCORE : LICENSE_MIN_SCORE);
      const face = pickFace(faces, kind);
      if (face === 'NONE' || face === 'MULTIPLE') return face;
      await pause();
      return describeFace(engine, bgr, face);
    } finally {
      bgr.delete();
    }
  }
}

/** Rend la main à Node entre deux étapes lourdes : les autres requêtes passent pendant une analyse. */
function pause(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

/** Passe l'image décodée (RGBA) dans l'ordre des couleurs d'OpenCV (BGR). */
function toBgr(cv: OpenCv, image: DecodedImage): Mat {
  const rgba = cv.matFromImageData(image);
  const bgr = new cv.Mat();
  try {
    cv.cvtColor(rgba, bgr, cv.COLOR_RGBA2BGR);
    return bgr;
  } catch (e) {
    bgr.delete();
    throw e;
  } finally {
    rgba.delete();
  }
}

/**
 * Cherche les visages sur les copies réduites de l'image, et réunit ce qu'elles voient.
 * Si elles ne trouvent rien, une copie plus grande cherche encore un visage lointain.
 * Les boîtes et les points sont rendus à l'échelle de l'image.
 */
async function findFaces(engine: Engine, bgr: Mat, minScore: number): Promise<DetectedFace[]> {
  let faces: DetectedFace[] = [];
  for (const side of DETECTION_SIDES) {
    await pause();
    faces = mergeFaces(faces, detectAt(engine, bgr, side, minScore));
  }
  if (faces.length > 0) return faces;
  await pause();
  return detectAt(engine, bgr, FALLBACK_SIDE, minScore);
}

/** Cherche les visages sur une copie de l'image réduite à `side` pixels au plus sur son plus grand côté. */
function detectAt({ cv, detector }: Engine, bgr: Mat, side: number, minScore: number): DetectedFace[] {
  const scale = Math.min(1, side / Math.max(bgr.cols, bgr.rows));
  const small = new cv.Mat();
  const detections = new cv.Mat();
  try {
    cv.resize(bgr, small, new cv.Size(Math.round(bgr.cols * scale), Math.round(bgr.rows * scale)), 0, 0, cv.INTER_AREA);
    detector.setInputSize(new cv.Size(small.cols, small.rows));
    detector.setScoreThreshold(minScore);
    detector.detect(small, detections);
    return readFaces(detections, 1 / scale);
  } finally {
    small.delete();
    detections.delete();
  }
}

/**
 * Chaque ligne de YuNet : x, y, w, h, puis les cinq points du visage (colonnes 4 à 13), puis le score.
 * `factor` ramène les coordonnées de la copie réduite à l'échelle de l'image.
 */
function readFaces(detections: Mat, factor: number): DetectedFace[] {
  const d = detections.data32F;
  const stride = detections.cols;
  const faces: DetectedFace[] = [];
  for (let row = 0; row < detections.rows; row++) {
    const o = row * stride;
    const landmarks: Point[] = [];
    for (let k = 0; k < 5; k++) landmarks.push([d[o + 4 + 2 * k] * factor, d[o + 5 + 2 * k] * factor]);
    faces.push({ x: d[o] * factor, y: d[o + 1] * factor, w: d[o + 2] * factor, h: d[o + 3] * factor, landmarks, score: d[o + 14] });
  }
  return faces;
}

/**
 * Aligne le visage sur le modèle de 112 × 112 (comme FaceRecognizerSF::alignCrop), puis calcule
 * son empreinte de 128 nombres. Entièrement synchrone ; chaque Mat est libérée.
 */
function describeFace({ cv, net }: Engine, bgr: Mat, face: DetectedFace): Float32Array {
  const mats: Mat[] = [];
  const keep = (mat: Mat) => {
    mats.push(mat);
    return mat;
  };
  try {
    const transform = keep(cv.matFromArray(2, 3, cv.CV_64F, similarityTransform(face.landmarks, SFACE_TEMPLATE)));
    const aligned = keep(new cv.Mat());
    cv.warpAffine(bgr, aligned, transform, new cv.Size(ALIGNED_SIZE, ALIGNED_SIZE), cv.INTER_LINEAR);
    const blob = keep(cv.blobFromImage(aligned, 1, new cv.Size(ALIGNED_SIZE, ALIGNED_SIZE), new cv.Scalar(0, 0, 0, 0), true, false));
    net.setInput(blob);
    const feature = keep(net.forward());
    return Float32Array.from(feature.data32F);
  } finally {
    for (const mat of mats) mat.delete();
  }
}

async function decodeOrNull(buf: Buffer): Promise<DecodedImage | null> {
  try {
    return await decodeForAnalysis(buf);
  } catch (e) {
    if (e instanceof UnreadableImageError) return null;
    throw e;
  }
}

/** OpenCV.js s'exporte comme une promesse, ou comme un module qui signale la fin de son démarrage. */
async function loadOpenCv(): Promise<OpenCv> {
  const exported: unknown = (await import('@techstark/opencv-js')).default;
  if (typeof (exported as { then?: unknown }).then === 'function') return (await exported) as OpenCv;
  const cv = exported as OpenCv & { onRuntimeInitialized?: () => void };
  if (typeof cv.Mat !== 'function') {
    await new Promise<void>((resolve) => {
      cv.onRuntimeInitialized = resolve;
    });
  }
  return cv;
}

/** Place un modèle dans le système de fichiers d'Emscripten, en remplaçant une copie déjà chargée. */
function writeDataFile(cv: OpenCv, name: string, data: Buffer) {
  try {
    cv.FS_unlink(`/${name}`);
  } catch {
    // Premier chargement dans ce processus : rien à remplacer.
  }
  cv.FS_createDataFile('/', name, new Uint8Array(data.buffer, data.byteOffset, data.length), true, false, false);
}

/** Les exceptions C++ d'OpenCV.js arrivent sous forme de pointeur : on en extrait le message. */
function errorMessage(cv: OpenCv | null, e: unknown): string {
  if (typeof e === 'number' && cv?.exceptionFromPtr) {
    try {
      return cv.exceptionFromPtr(e).msg;
    } catch {
      return `erreur OpenCV ${e}`;
    }
  }
  return e instanceof Error ? e.message : String(e);
}
