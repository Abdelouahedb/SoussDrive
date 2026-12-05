// Télécharge les modèles de la vérification du visage (OpenCV Zoo, publiés sur Hugging Face par OpenCV)
// dans apps/api/models, un dossier ignoré par git. Chaque fichier est vérifié par sa taille et son SHA-256.
// Usage : pnpm --filter api models:download
import { createHash } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';

const MODELS = [
  {
    file: 'face_detection_yunet_2023mar.onnx',
    url: 'https://huggingface.co/opencv/face_detection_yunet/resolve/main/face_detection_yunet_2023mar.onnx',
    size: 232_589,
    sha256: '8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4',
  },
  {
    file: 'face_recognition_sface_2021dec.onnx',
    url: 'https://huggingface.co/opencv/face_recognition_sface/resolve/main/face_recognition_sface_2021dec.onnx',
    size: 38_696_353,
    sha256: '0ba9fbfa01b5270c96627c4ef784da859931e02f04419c829e83484087c34e79',
  },
];

// Même dossier que l'API : FACE_MODELS_DIR (lu dans .env s'il existe), sinon « models », relatif à apps/api.
try {
  process.loadEnvFile();
} catch {
  // Pas de fichier .env : on garde le dossier par défaut.
}
const dir = resolve(process.env.FACE_MODELS_DIR ?? 'models');

const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const isValid = (buf, model) => buf.length === model.size && sha256(buf) === model.sha256;

function fail(message) {
  console.error(message);
  process.exit(1);
}

await mkdir(dir, { recursive: true });
for (const model of MODELS) {
  const target = join(dir, model.file);
  const existing = await readFile(target).catch(() => null);
  if (existing && isValid(existing, model)) {
    console.log(`${model.file} : déjà présent.`);
    continue;
  }

  console.log(`${model.file} : téléchargement depuis ${model.url}`);
  let buf;
  try {
    const res = await fetch(model.url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    buf = Buffer.from(await res.arrayBuffer());
  } catch (e) {
    fail(`${model.file} : le téléchargement a échoué (${e instanceof Error ? e.message : e}).`);
  }

  if (!isValid(buf, model)) {
    await rm(target, { force: true });
    fail(
      `${model.file} : fichier inattendu (${buf.length} octets, SHA-256 ${sha256(buf)}). ` +
        `Attendu : ${model.size} octets, SHA-256 ${model.sha256}. Rien n'a été gardé.`,
    );
  }
  await writeFile(target, buf);
  console.log(`${model.file} : enregistré dans ${dir} (${buf.length} octets, SHA-256 vérifié).`);
}
