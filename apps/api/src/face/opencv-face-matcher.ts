import { Logger } from '@nestjs/common';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  cosineSimilarity,
  LICENSE_MIN_SCORE,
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
  warpAffine(src: Mat, dst: Mat, m: Mat, size: Size, flags: number): void;
  blobFromImage(image: Mat, scale: number, size: Size, mean: object, swapRB: boolean, crop: boolean): Mat;
  FS_createDataFile(parent: string, name: string, data: Uint8Array, canRead: boolean, canWrite: boolean, canOwn: boolean): void;
  FS_unlink(path: string): void;
  exceptionFromPtr?(ptr: number): { msg: string };
  COLOR_RGBA2BGR: number;
  INTER_LINEAR: number;
  CV_64F: number;
}

type DecodedImage = Awaited<ReturnType<typeof decodeForAnalysis>>;

interface Engine {
  cv: OpenCv;
  detector: FaceDetector;
  net: Net;
}

/**
 * Compare le visage du selfie à celui du recto avec OpenCV.js (YuNet pour trouver les visages,
 * SFace pour leur empreinte). Le chargement démarre dès la construction et ne bloque jamais l'API :
 * sans modèles, ou si OpenCV ne démarre pas, chaque analyse renvoie UNAVAILABLE.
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
      // Seul le décodage est asynchrone. Tout le travail d'OpenCV qui suit est synchrone :
      // deux analyses ne peuvent donc jamais s'entremêler sur le détecteur partagé.
      const [selfieImage, frontImage] = await Promise.all([decodeOrNull(selfie), decodeOrNull(front)]);
      return this.compare(engine, selfieImage, frontImage);
    } catch (e) {
      this.logger.error(`Analyse du visage impossible : ${errorMessage(engine.cv, e)}`);
      return { status: 'UNAVAILABLE' };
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
  private compare(engine: Engine, selfie: DecodedImage | null, front: DecodedImage | null): FaceAnalysis {
    if (!selfie) return { status: 'NO_FACE_ON_SELFIE' };
    const selfieFeature = this.embed(engine, selfie, 'selfie');
    if (selfieFeature === 'NONE') return { status: 'NO_FACE_ON_SELFIE' };
    if (selfieFeature === 'MULTIPLE') return { status: 'MULTIPLE_FACES_ON_SELFIE' };
    if (!front) return { status: 'NO_FACE_ON_LICENSE' };
    const frontFeature = this.embed(engine, front, 'license');
    if (typeof frontFeature === 'string') return { status: 'NO_FACE_ON_LICENSE' };
    return { status: 'COMPUTED', similarity: cosineSimilarity(selfieFeature, frontFeature) };
  }

  /**
   * Trouve le visage, l'aligne sur le modèle de 112 × 112 (comme FaceRecognizerSF::alignCrop),
   * puis calcule son empreinte de 128 nombres. Entièrement synchrone ; chaque Mat est libérée.
   */
  private embed({ cv, detector, net }: Engine, image: DecodedImage, kind: 'selfie' | 'license'): Float32Array | 'NONE' | 'MULTIPLE' {
    const mats: Mat[] = [];
    const keep = (mat: Mat) => {
      mats.push(mat);
      return mat;
    };
    try {
      const rgba = keep(cv.matFromImageData(image));
      const bgr = keep(new cv.Mat());
      cv.cvtColor(rgba, bgr, cv.COLOR_RGBA2BGR);

      detector.setInputSize(new cv.Size(image.width, image.height));
      detector.setScoreThreshold(kind === 'selfie' ? SELFIE_MIN_SCORE : LICENSE_MIN_SCORE);
      const detections = keep(new cv.Mat());
      detector.detect(bgr, detections);
      const face = pickFace(readFaces(detections), kind);
      if (face === 'NONE' || face === 'MULTIPLE') return face;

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
}

/** Chaque ligne de YuNet : x, y, w, h, puis les cinq points du visage (colonnes 4 à 13), puis le score. */
function readFaces(detections: Mat): DetectedFace[] {
  const d = detections.data32F;
  const stride = detections.cols;
  const faces: DetectedFace[] = [];
  for (let row = 0; row < detections.rows; row++) {
    const o = row * stride;
    const landmarks: Point[] = [];
    for (let k = 0; k < 5; k++) landmarks.push([d[o + 4 + 2 * k], d[o + 5 + 2 * k]]);
    faces.push({ x: d[o], y: d[o + 1], w: d[o + 2], h: d[o + 3], landmarks, score: d[o + 14] });
  }
  return faces;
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
