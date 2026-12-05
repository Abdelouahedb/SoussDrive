# Vérification du visage avec le permis — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Le conducteur envoie le recto et le verso de son permis marocain, plus un selfie. L'API calcule un indice de ressemblance entre les deux visages avec OpenCV. L'admin voit les trois photos et l'indice, puis valide ou refuse avec un motif.

**Architecture:**
- Un `FaceModule` NestJS fournit `FaceMatcher`, une classe abstraite. Son implémentation, `OpenCvFaceMatcher`, charge OpenCV.js et les modèles YuNet et SFace sans bloquer le démarrage. Si les modèles manquent, elle renvoie `UNAVAILABLE`.
- Un `LicenseModule` porte l'envoi du conducteur (trois fichiers multer, règles de statut, mise à jour conditionnelle) et la décision de l'admin. `UsersController` et `AdminController` gardent leurs routes et l'appellent.
- L'app Expo ajoute l'écran `/license` et refait la carte admin « Permis à vérifier ».

**Tech Stack:** NestJS 12 (ESM), Prisma 7 + PostgreSQL 17, Zod 4, Vitest + Supertest, `@techstark/opencv-js` 5.0.0-release.1, `sharp` ; Expo SDK 58, expo-router, TanStack Query, expo-image-picker, expo-image-manipulator.

**Spec:** `docs/superpowers/specs/2026-12-05-verification-visage-permis-design.md`

## Global Constraints

**Indice et libellés**
- Indice : `faceMatchPercent(s) = Math.round(clamp(s / 0.6, 0, 1) × 100)`.
- Niveaux : `STRONG` si s ≥ 0,363, `DOUBTFUL` si s ≥ 0,25, sinon `WEAK`. Libellés : « forte », « douteuse », « faible ». 0,363 donne 61 %, et 0,3629 donne 60 %.
- Légende sous l'indice, mot pour mot : « Indice calculé par OpenCV. À partir de 61 %, c'est probablement la même personne. C'est vous qui décidez. »
- Motifs de refus :
  - `BLURRY` : « Photo floue ou illisible » ;
  - `FACE_MISMATCH` : « Le visage ne correspond pas » ;
  - `INVALID_LICENSE` : « Permis non valable ».

**Détection et analyse**
- Seuil de score de la détection : 0,8 sur le selfie, 0,6 sur le recto.
- Le selfie est refusé (`MULTIPLE_FACES_ON_SELFIE`) si le deuxième plus grand visage a au moins la moitié de la surface du plus grand. Sur le recto, on prend le plus grand visage.
- Analyse : l'image est redressée selon l'EXIF, puis réduite à 1280 px au plus sur le plus grand côté.
- App : chaque photo est réduite à 1600 px au plus, puis enregistrée en JPEG de qualité 0,8.

**Envoi du dossier**
- Champs multipart : `front`, `back` et `selfie`, avec un fichier chacun. Formats acceptés : JPEG, PNG, WEBP. Taille : 8 Mo au plus par fichier.
- Limite : 10 appels par minute et par IP.
- Statuts qui permettent l'envoi : `NONE` et `REJECTED` uniquement.

**Erreurs.** Codes et messages, mot pour mot :

| HTTP | Code | Message |
|---|---|---|
| 400 | — | « Ajoutez les trois photos : recto, verso et selfie. » |
| 400 | `NO_FACE_ON_SELFIE` | « Aucun visage sur le selfie. Reprenez-le de face, bien éclairé, sans lunettes. » |
| 400 | `MULTIPLE_FACES_ON_SELFIE` | « Une seule personne doit apparaître sur le selfie. » |
| 409 | `LICENSE_PENDING` | « Votre permis est déjà en cours de vérification. » |
| 409 | `LICENSE_ALREADY_APPROVED` | « Votre permis est déjà vérifié. » |
| 409 | `LICENSE_NOT_PENDING` | « Ce dossier n’est plus en attente de vérification. » |

Une erreur avec code a la forme `{ statusCode, error, code, message }`, comme `INSUFFICIENT_BALANCE` dans `offers.service.ts`.

**Modèles**

| Fichier | Taille | SHA-256 |
|---|---|---|
| `face_detection_yunet_2023mar.onnx` | 232 589 octets | `8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4` |
| `face_recognition_sface_2021dec.onnx` | 38 696 353 octets | `0ba9fbfa01b5270c96627c4ef784da859931e02f04419c829e83484087c34e79` |

- Adresses : `https://huggingface.co/opencv/face_detection_yunet/resolve/main/face_detection_yunet_2023mar.onnx` et `https://huggingface.co/opencv/face_recognition_sface/resolve/main/face_recognition_sface_2021dec.onnx`.
- Destination : `apps/api/models/`, un dossier ignoré par git.
- **Le téléchargement ne se lance qu'après l'accord explicite d'Abdelouahed dans la conversation.** Sans cet accord, on continue : les tests qui ont besoin des modèles sont sautés.

**Confidentialité**
- On n'enregistre jamais l'empreinte d'un visage.
- Aucune photo de visage n'est commitée, fixtures comprises.

**Règles du projet**
- Interface en français. On utilise les composants de `apps/mobile/src/components/ui.tsx` et les jetons de `apps/mobile/src/theme/tokens.ts`.
- L'app reste compatible avec Expo Go. Le seul nouveau module est `expo-image-manipulator`, installé avec `npx expo install`. Le lint strict du React Compiler s'applique.
- L'API est en ESM : les imports relatifs portent le suffixe `.js`. Les tests e2e remplacent `FaceMatcher` par un faux, avec `overrideProvider`.
- Après toute modification de `packages/shared`, lancer `pnpm build:shared` (l'API et l'app lisent `dist`).
- Ne jamais lancer `prettier --write` sur les fichiers de l'app mobile.

**Branche et commits**
- Travailler sur la branche `verification-visage`, créée depuis `main`. Le premier commit contient la conception et ce plan, puis on fait un commit par tâche.
- Message en français : une phrase qui décrit le changement, terminée par la ligne `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Ne jamais fusionner dans `main` ni pousser.
- Ne jamais commiter `.env`, `docs/diagrams/*.pdf`, `docs/taiga/`, `.superpowers/`, `apps/api/models/` ni aucune photo.

## Review Focus

1. **Photo de téléphone avec une orientation EXIF** (un portrait enregistré en paysage) : l'image est redressée avant l'analyse, sinon aucun visage n'est trouvé. Test dans la tâche 3.
2. **Fichier illisible déclaré `image/jpeg`** : jamais de 500. Un selfie illisible donne une 400 `NO_FACE_ON_SELFIE`, et un recto illisible donne `NO_FACE_ON_LICENSE`. Tests dans la tâche 3.
3. **Double appui du conducteur sur « Envoyer »** (deux envois simultanés) : un seul passe, l'autre reçoit une 409 `LICENSE_PENDING`, et aucun fichier ne reste orphelin. Test dans la tâche 4.
4. **Double appui de l'admin sur « Valider »** : une seule décision est enregistrée, la seconde reçoit une 409 `LICENSE_NOT_PENDING`. Test dans la tâche 5.
5. **Selfie avec un petit visage en arrière-plan** (une affiche, un passant au loin) : il n'est pas refusé. Une photo de 12 Mpx est analysée sur une image réduite. Tests dans la tâche 3.

---

### Task 1: Paquet partagé — motifs, indice, schéma de décision

**Files:**
- Modify: `packages/shared/src/enums.ts`
- Create: `packages/shared/src/face-match.ts`, exporté dans `packages/shared/src/index.ts`
- Modify: `packages/shared/src/schemas.ts` (`reviewLicenseSchema`)
- Test: `packages/shared/src/face-match.test.ts`

**Interfaces:**
- Produces :
  - `FaceCheck = { COMPUTED, NO_FACE_ON_LICENSE, UNAVAILABLE }` (un objet `as const` avec son type, comme `LicenseStatus`).
  - `LicenseRejectReason = { BLURRY, FACE_MISMATCH, INVALID_LICENSE }` et `licenseRejectReasonLabel: Record<LicenseRejectReason, string>`.
  - Dans `face-match.ts` :
    - `FACE_MATCH_THRESHOLD = 0.363`, `FACE_DOUBTFUL_THRESHOLD = 0.25`, `FACE_FULL_SCALE = 0.6` ;
    - `type FaceMatchLevel = 'STRONG' | 'DOUBTFUL' | 'WEAK'` ;
    - `faceMatchPercent(similarity: number): number` et `faceMatchLevel(similarity: number): FaceMatchLevel` ;
    - `faceMatchLevelLabel: Record<FaceMatchLevel, string>` et `FACE_MATCH_CAPTION` (la légende).
  - `reviewLicenseSchema` : une union discriminée sur `decision`, avec `{ decision: 'APPROVED' }` ou `{ decision: 'REJECTED', reason }`. Le motif manquant donne le message « Choisissez un motif de refus. ». On exporte aussi `ReviewLicenseInput = z.input<typeof reviewLicenseSchema>`.
- Les DTO changent dans les tâches 4 et 5, avec le code de l'API qui les remplit. Chaque tâche laisse ainsi tout le projet compiler.

- [ ] **Step 1: Write the failing tests** dans `packages/shared/src/face-match.test.ts` :

```ts
describe('indice de ressemblance', () => {
  it('ramène le seuil d’OpenCV à 61 %', () => {
    expect(faceMatchPercent(0.363)).toBe(61);
    expect(faceMatchPercent(0.3629)).toBe(60);
    expect(faceMatchPercent(0.05)).toBe(8);
    expect(faceMatchPercent(0.6)).toBe(100);
    expect(faceMatchPercent(0.9)).toBe(100);
    expect(faceMatchPercent(-0.2)).toBe(0);
  });
  it('classe la ressemblance en trois niveaux', () => {
    expect(faceMatchLevel(0.363)).toBe('STRONG');
    expect(faceMatchLevel(0.3629)).toBe('DOUBTFUL');
    expect(faceMatchLevel(0.25)).toBe('DOUBTFUL');
    expect(faceMatchLevel(0.2499)).toBe('WEAK');
  });
});

describe('décision sur un permis', () => {
  it('exige un motif connu pour un refus', () => {
    expect(reviewLicenseSchema.safeParse({ decision: 'APPROVED' }).success).toBe(true);
    expect(reviewLicenseSchema.safeParse({ decision: 'REJECTED', reason: 'FACE_MISMATCH' }).success).toBe(true);
    expect(reviewLicenseSchema.safeParse({ decision: 'REJECTED' }).success).toBe(false);
    expect(reviewLicenseSchema.safeParse({ decision: 'REJECTED', reason: 'AUTRE' }).success).toBe(false);
  });
});
```

- [ ] **Step 2: Run them to see them fail**

Run : `pnpm --filter @soussdrive/shared test`
Expected: échec, car `faceMatchPercent` n'est pas défini.

- [ ] **Step 3: Implement** les enums, `face-match.ts` et le schéma, avec les valeurs exactes des Global Constraints.

- [ ] **Step 4: Run the checks**

Run : `pnpm --filter @soussdrive/shared test`, puis `pnpm build:shared`, puis `pnpm typecheck`
Expected: tout passe. L'API compile toujours, car `AdminController` ne lit que `body.decision`.

- [ ] **Step 5: Commit**

---

### Task 2: Base de données — colonnes du dossier, dossiers en attente remis à zéro, seed

**Files:**
- Modify: `apps/api/prisma/schema.prisma`
- Create: `apps/api/prisma/migrations/<horodatage>_license_face_check/migration.sql` (générée, puis corrigée)
- Modify: `apps/api/prisma/seed.ts`
- Modify: `apps/api/src/users/users.service.ts` et `apps/api/src/admin/admin.service.ts` (renommage seulement, sans changer le comportement)

**Interfaces:**
- Produces :
  - `enum FaceCheck { COMPUTED NO_FACE_ON_LICENSE UNAVAILABLE }` ;
  - `enum LicenseRejectReason { BLURRY FACE_MISMATCH INVALID_LICENSE }` ;
  - dans `DriverProfile` : `licenseFrontPath String?` (l'ancien `licensePhotoUrl`), `licenseBackPath String?`, `selfiePath String?`, `faceCheck FaceCheck?`, `faceSimilarity Float?`, `licenseRejectReason LicenseRejectReason?` et `licenseSubmittedAt DateTime?`.

- [ ] **Step 1: Edit the schema** comme ci-dessus.

- [ ] **Step 2: Create the migration without applying it**

Run (dans `apps/api`) : `npx prisma migrate dev --create-only --name license_face_check`

- [ ] **Step 3: Fix the migration**
  - Remplacer le couple `DROP COLUMN "licensePhotoUrl"` / `ADD COLUMN "licenseFrontPath"` par `ALTER TABLE "DriverProfile" RENAME COLUMN "licensePhotoUrl" TO "licenseFrontPath";`.
  - Ajouter à la fin : `UPDATE "DriverProfile" SET "licenseStatus" = 'NONE' WHERE "licenseStatus" = 'PENDING';`. Ces dossiers n'ont ni verso ni selfie.

- [ ] **Step 4: Apply and regenerate**

Run (dans `apps/api`) : `npx prisma migrate dev`, puis `npx prisma generate`

- [ ] **Step 5: Rename the references.** Remplacer le champ Prisma `licensePhotoUrl` par `licenseFrontPath` dans `users.service.ts` et `admin.service.ts`. Le champ `licensePhotoUrl` du DTO `AdminUserDto` reste jusqu'à la tâche 5.

- [ ] **Step 6: Verify the data**

Run (à la racine) : `docker compose exec -T db psql -U soussdrive -d soussdrive -c "SELECT \"licenseStatus\", count(*) FROM \"DriverProfile\" GROUP BY 1;"`
Expected: aucune ligne `PENDING`. Hassan et Brahim restent `APPROVED`.

- [ ] **Step 7: Seed.** Karim est créé avec le statut `NONE`. Mettre à jour son commentaire d'en-tête : « Karim, voiture, permis non envoyé ».

Run : `pnpm --filter api db:seed`
Expected: succès.

- [ ] **Step 8: Run the checks**

Run : `pnpm --filter api typecheck`, `pnpm --filter api test` et `pnpm --filter api test:e2e`
Expected: tout passe.

- [ ] **Step 9: Commit**

---

### Task 3: Moteur de visage — FaceModule avec OpenCV

**Files:**
- Create: dans `apps/api/src/face/` : `face-matcher.ts`, `face-geometry.ts`, `image-decode.ts`, `opencv-face-matcher.ts` et `face.module.ts`
- Create: `apps/api/scripts/download-face-models.mjs` et `apps/api/scripts/face-compare.ts`
- Modify:
  - `apps/api/package.json` : dépendances `@techstark/opencv-js@5.0.0-release.1` et `sharp` ; scripts `models:download` (`node scripts/download-face-models.mjs`) et `face:compare` (`tsx scripts/face-compare.ts`) ;
  - `apps/api/src/config.ts` : `faceModelsDir: process.env.FACE_MODELS_DIR ?? 'models'` ;
  - `apps/api/.env.example` : ajouter `FACE_MODELS_DIR`, commenté ;
  - `.gitignore` : ajouter `apps/api/models/`.
- Test: dans `apps/api/src/face/` : `face-geometry.spec.ts`, `image-decode.spec.ts` et `opencv-face-matcher.spec.ts`

**Interfaces:**
- Produces :
  - **`face-matcher.ts`** : `export type FaceAnalysis` (les cinq variantes de la conception : `COMPUTED` avec `similarity`, `NO_FACE_ON_LICENSE`, `NO_FACE_ON_SELFIE`, `MULTIPLE_FACES_ON_SELFIE`, `UNAVAILABLE`) et `export abstract class FaceMatcher { abstract analyze(selfie: Buffer, front: Buffer): Promise<FaceAnalysis>; }`.
  - **`face-geometry.ts`** :
    - les types `Point = readonly [number, number]` et `DetectedFace { x: number; y: number; w: number; h: number; landmarks: Point[]; score: number }` ;
    - `SFACE_TEMPLATE`, les cinq points du modèle 112 × 112 donnés dans la conception ;
    - `similarityTransform(src: readonly Point[], dst: readonly Point[]): [number, number, number, number, number, number]`, qui renvoie la matrice 2 × 3 ligne par ligne, `[a, −b, tx, b, a, ty]` ;
    - `cosineSimilarity(a: ArrayLike<number>, b: ArrayLike<number>): number` ;
    - `pickFace(faces: DetectedFace[], kind: 'selfie' | 'license'): DetectedFace | 'NONE' | 'MULTIPLE'` ;
    - `SELFIE_MIN_SCORE = 0.8`, `LICENSE_MIN_SCORE = 0.6` et `SECOND_FACE_RATIO = 0.5`.
  - **`image-decode.ts`** : `class UnreadableImageError extends Error` et `decodeForAnalysis(buf: Buffer, maxSide = 1280): Promise<{ data: Uint8ClampedArray; width: number; height: number }>`. Le résultat est en RGBA.
  - **`opencv-face-matcher.ts`** : `class OpenCvFaceMatcher extends FaceMatcher`.
    - `constructor(modelsDir: string)` lance le chargement tout de suite et ne lève jamais d'erreur.
    - `ready(): Promise<boolean>` vaut `true` quand les modèles sont chargés.
    - Exporte aussi `YUNET_FILE` et `SFACE_FILE`.
  - **`face.module.ts`** : `FaceModule` fournit `{ provide: FaceMatcher, useFactory: () => new OpenCvFaceMatcher(resolve(config.faceModelsDir)) }` et exporte `FaceMatcher`.

- [ ] **Step 1: Install the dependencies**

Run : `pnpm --filter api add @techstark/opencv-js@5.0.0-release.1 sharp`, puis dans `apps/api` : `node -e "import('sharp').then(() => console.log('ok'))"`
Expected: `ok`. Les binaires précompilés de sharp n'ont pas besoin de script d'installation.

- [ ] **Step 2: Write the failing geometry tests** dans `face-geometry.spec.ts` :
  - `similarityTransform(SFACE_TEMPLATE, SFACE_TEMPLATE)` donne `[1, 0, 0, 0, 1, 0]` (avec `toBeCloseTo(…, 6)`).
  - Si les points sources sont le modèle agrandi deux fois puis déplacé de (+10, +20), la matrice vaut `[0.5, 0, −5, 0, 0.5, −10]`.
  - Si les points sources sont le modèle tourné de 90° (`(x, y) → (−y, x)`), la matrice vaut `[0, 1, 0, −1, 0, 0]`.
  - `cosineSimilarity` donne `1` pour `[1, 0]` et `[1, 0]`, `0` pour `[1, 0]` et `[0, 1]`, `−1` pour `[1, 0]` et `[−1, 0]`, et environ `1` pour `[1, 2, 3]` et `[2, 4, 6]`.
  - `pickFace` :
    - `[]` donne `'NONE'` ;
    - un selfie avec des visages de 100 × 100 et 60 × 60 donne le grand visage ;
    - un selfie avec des visages de 100 × 100 et 80 × 80 donne `'MULTIPLE'` ;
    - un recto avec des visages de 50 × 50 et 40 × 40, passés dans le désordre, donne le 50 × 50.

- [ ] **Step 3: Implement `face-geometry.ts`.** La similitude est celle des moindres carrés (rotation, échelle uniforme et translation). On centre les deux nuages de points, puis on calcule :

```
a = Σ(x'·u' + y'·v') / Σ(x'² + y'²)
b = Σ(x'·v' − y'·u') / Σ(x'² + y'²)
t = moyenne(dst) − [a −b; b a] · moyenne(src)
```

C'est le même optimum que l'algorithme d'Umeyama, qu'OpenCV utilise dans `getSimilarityTransformMatrix`.

Run : `pnpm --filter api test -- face-geometry`
Expected: PASS.

- [ ] **Step 4: Write the failing decode tests** dans `image-decode.spec.ts`. Les images sont créées en mémoire avec sharp, sans aucun fichier :
  - un JPEG de 2000 × 1000 donne 1280 × 640, avec `data.length === 1280 * 640 * 4` ;
  - un JPEG de 300 × 200 garde sa taille ;
  - un JPEG de 200 × 100 avec `.withMetadata({ orientation: 6 })` donne 100 × 200 ;
  - `Buffer.from('pas une image')` est rejeté avec une `UnreadableImageError`.

- [ ] **Step 5: Implement `image-decode.ts`** avec `sharp(buf).rotate().resize({ width: maxSide, height: maxSide, fit: 'inside', withoutEnlargement: true }).ensureAlpha().raw().toBuffer({ resolveWithObject: true })`. Toute erreur de sharp devient une `UnreadableImageError`.

Run : `pnpm --filter api test -- image-decode`
Expected: PASS.

- [ ] **Step 6: Write the engine tests** dans `opencv-face-matcher.spec.ts` :
  - **Toujours lancé** : avec un dossier de modèles inexistant, `ready()` vaut `false` et `analyze` renvoie `{ status: 'UNAVAILABLE' }`. OpenCV ne doit même pas être chargé.
  - **Seulement si les deux modèles sont dans `apps/api/models`** (`describe.skipIf(!modelsPresent)`, délai de 60 s) :
    - `ready()` vaut `true` ;
    - un JPEG gris uni de 640 × 480 en guise de selfie donne `NO_FACE_ON_SELFIE` ;
    - `Buffer.from('x')` en guise de selfie donne aussi `NO_FACE_ON_SELFIE` ;
    - un recto illisible avec un selfie gris donne `NO_FACE_ON_SELFIE` : le selfie est analysé en premier.

- [ ] **Step 7: Implement `opencv-face-matcher.ts`** en suivant les étapes 1 à 6 de « Analyse du visage, côté serveur » dans la conception.
  - **Vérifier d'abord que les deux fichiers existent.** Sinon, écrire l'avertissement et ne pas charger OpenCV.
  - **Charger OpenCV** par l'export par défaut du paquet, puis attendre le runtime comme dans son README. Si l'import par défaut échoue en ESM, utiliser `createRequire(import.meta.url)('@techstark/opencv-js')`.
  - **Les modèles** vont dans le système de fichiers d'Emscripten par `cv.FS_createDataFile`, puis on crée `new cv.FaceDetectorYN(YUNET_FILE, '', new cv.Size(320, 320), 0.6, 0.3, 5000)` et `cv.readNetFromONNX(SFACE_FILE)`.
  - **Pour chaque image**, on règle `setInputSize` à la taille de l'image, puis `setScoreThreshold` au seuil du rôle de l'image (selfie ou recto).
  - **Les colonnes 4 à 13** de chaque détection donnent les cinq points du visage.
  - **L'alignement** utilise `cv.warpAffine` avec `cv.matFromArray(2, 3, cv.CV_64F, similarityTransform(...))`, vers 112 × 112 en `INTER_LINEAR`.
  - **L'empreinte** utilise `cv.blobFromImage(aligned, 1, new cv.Size(112, 112), new cv.Scalar(0, 0, 0, 0), true, false)`, puis `net.setInput` et `net.forward()`.
  - **Erreurs** :
    - un selfie illisible donne `NO_FACE_ON_SELFIE`, et un recto illisible donne `NO_FACE_ON_LICENSE` ;
    - toute autre erreur d'OpenCV est journalisée et donne `UNAVAILABLE`.
  - **Toute la partie OpenCV est synchrone**, et chaque `Mat` est libérée dans un bloc `finally`.
  - **Journal**, avec `new Logger('FaceMatcher')` :
    - « Vérification du visage : modèles chargés. » ;
    - « Vérification du visage désactivée : modèles absents dans <dossier>. Lancez pnpm --filter api models:download. » ;
    - « Vérification du visage désactivée : <message de l'erreur> ».

- [ ] **Step 8: Wire the module and the configuration.** `face.module.ts`, la clé dans `config.ts`, la ligne dans `.env.example` et la ligne dans `.gitignore`.

- [ ] **Step 9: Write the download script** `scripts/download-face-models.mjs`. Il ne dépend que de Node.
  - Pour chaque modèle, si le fichier existe avec la bonne taille et le bon SHA-256, il affiche « déjà présent ».
  - Sinon, il le télécharge avec `fetch` (qui suit les redirections), vérifie la taille et le SHA-256, puis écrit le fichier.
  - En cas d'écart, il supprime le fichier et sort avec le code 1.

- [ ] **Step 10: Ask before downloading.** Demander l'accord d'Abdelouahed dans la conversation, en donnant les deux fichiers, la source (huggingface.co/opencv) et leurs tailles.
  - **S'il est d'accord** : lancer `pnpm --filter api models:download`. Les deux fichiers doivent être écrits, et un second lancement doit afficher « déjà présent » deux fois.
  - **Sinon** : passer cette étape. Les tests du moteur réel seront sautés.

- [ ] **Step 11: Write `scripts/face-compare.ts`** (`pnpm --filter api face:compare <selfie> <recto>`). Il affiche le statut, la similarité (3 décimales), le pourcentage et le libellé du niveau, avec les fonctions de `@soussdrive/shared`.

- [ ] **Step 12: Run the checks**

Run : `pnpm --filter api test`, `pnpm --filter api typecheck` et `pnpm --filter api lint`
Expected: tout passe. Les tests du moteur réel tournent si les modèles sont là.

- [ ] **Step 13: Commit**

---

### Task 4: Envoi du dossier par le conducteur

**Files:**
- Create: dans `apps/api/src/license/` : `license.module.ts`, `license.service.ts` et `license-uploads.ts`
- Modify:
  - `apps/api/src/users/users.controller.ts` (la route) et `users.module.ts` (importer `LicenseModule`) ;
  - `apps/api/src/users/users.service.ts` : retirer `submitLicense` ;
  - `apps/api/src/users/uploads.ts` : retirer `licenseUploadOptions` et garder `UPLOAD_ROOT` ;
  - `apps/api/src/common/mappers.ts` (`toMe`) ;
  - `packages/shared/src/types.ts` (`MeDto`).
- Test: `apps/api/test/license.e2e-spec.ts`

**Interfaces:**
- Consumes : `FaceMatcher` et `FaceAnalysis` (tâche 3), `FaceCheck` et `LicenseRejectReason` (tâches 1 et 2).
- Produces :
  - `MeDto.licenseRejectReason: LicenseRejectReason | null`, qui vaut `null` pour un compte qui n'est pas conducteur.
  - `LICENSE_FIELDS = [{ name: 'front', maxCount: 1 }, { name: 'back', maxCount: 1 }, { name: 'selfie', maxCount: 1 }]`.
  - `licenseUploadOptions` : multer `diskStorage` dans `UPLOAD_ROOT`.
    - Noms de fichiers : `license-front-<uuid><ext>`, `license-back-<uuid><ext>` et `selfie-<uuid><ext>`.
    - Limites : `fileSize` de 8 Mo et `files` à 3.
    - Formats : JPEG, PNG et WEBP.
  - `LicenseService.submit(userId: string, files: { front?: Express.Multer.File[]; back?: Express.Multer.File[]; selfie?: Express.Multer.File[] }): Promise<MeDto>`.
  - La route `POST /users/me/license`, avec `@Roles('DRIVER')`, `@Throttle({ default: { limit: 10, ttl: 60_000 } })` et `@UseInterceptors(FileFieldsInterceptor(LICENSE_FIELDS, licenseUploadOptions))`.

- [ ] **Step 1: Write the failing e2e tests** dans `license.e2e-spec.ts`. Ce fichier fait exactement 10 envois, soit la limite de 10 par minute. Le test 9 compte aussi, car la limite s'applique avant le contrôle du rôle. Ne pas en ajouter. Les tests 2 à 4 réutilisent le même conducteur, qui reste `NONE`. Les tests 1, 5, 6 et 8 ont chacun leur conducteur, et le test 7 reprend celui du test 1.

  **Mise en place :**
  - `Test.createTestingModule({ imports: [AppModule] }).overrideProvider(FaceMatcher).useValue(faceMatcher)`, avec `const faceMatcher = { analyze: vi.fn() }`. Chaque test règle la réponse avec `mockResolvedValueOnce`.
  - Numéros de téléphone : `+2126${run.slice(-6)}8${n}` (`email-verification` utilise 91 et 92).
  - Un assistant `submit(token, fields = ['front', 'back', 'selfie'])` joint `Buffer.from('photo de test')` en `image/jpeg`.
  - Un assistant `countUploads()` compte les fichiers de `UPLOAD_ROOT` qui commencent par `license-` ou `selfie-`.
  - À la fin, supprimer les utilisateurs créés et leurs fichiers.

  **Tests :**
  1. **Envoi complet** (le faux renvoie `{ status: 'COMPUTED', similarity: 0.52 }`) : 201, avec `licenseStatus: 'PENDING'` et `licenseRejectReason: null`. En base : les trois chemins, `faceCheck = COMPUTED`, `faceSimilarity = 0.52` et `licenseSubmittedAt` remplis. `analyze` est appelé une fois, avec deux `Buffer`, le selfie en premier.
  2. **Selfie sans visage** (le faux renvoie `NO_FACE_ON_SELFIE`) : 400, avec le code et le message exacts. Le statut reste `NONE`, les chemins restent vides, et `countUploads()` ne change pas.
  3. **Plusieurs personnes sur le selfie** (`MULTIPLE_FACES_ON_SELFIE`) : 400, avec le code et le message exacts.
  4. **Verso manquant** : 400 avec le message exact, `countUploads()` ne change pas, et `analyze` n'est pas appelé.
  5. **Recto sans visage** (`NO_FACE_ON_LICENSE`) : 201, avec `faceCheck = NO_FACE_ON_LICENSE` et `faceSimilarity = null`.
  6. **Moteur indisponible** (`UNAVAILABLE`) : 201, avec `faceCheck = UNAVAILABLE`.
  7. **Deuxième envoi pendant `PENDING`** : 409 `LICENSE_PENDING`, et les fichiers reçus sont supprimés.
  8. **Deux envois simultanés** d'un conducteur `NONE` (`Promise.all`) : une 201 et une 409 `LICENSE_PENDING`. Les chemins en base désignent des fichiers qui existent, et `countUploads()` augmente d'exactement 3.
  9. **Un client qui envoie** : 403.

- [ ] **Step 2: Run them to see them fail**

Run : `pnpm --filter api test:e2e -- license.e2e`
Expected: échec. Avec un seul champ, la route actuelle refuse les trois.

- [ ] **Step 3: Implement.** Dans `LicenseService.submit` :
  1. **Rassembler les fichiers reçus.** Toute erreur de la suite supprime ces fichiers avant de remonter.
  2. **Vérifier qu'il y a trois fichiers**, sinon c'est la 400 du message exact.
  3. **Lire le profil.** S'il n'y en a pas : 400 « Complétez d’abord votre profil conducteur. ». Avec `PENDING` : 409 `LICENSE_PENDING`. Avec `APPROVED` : 409 `LICENSE_ALREADY_APPROVED`.
  4. **Appeler `analyze`** avec le selfie puis le recto (`readFile`). `NO_FACE_ON_SELFIE` et `MULTIPLE_FACES_ON_SELFIE` donnent une 400 avec leur code.
  5. **Mettre à jour la base avec `updateMany`**, sous la condition `{ userId, licenseStatus: { in: ['NONE', 'REJECTED'] } }`. Si aucune ligne ne change, c'est une 409 `LICENSE_PENDING` (l'autre envoi a gagné).
  6. **Après la mise à jour seulement**, supprimer les anciens fichiers lus à l'étape 3.
  7. **Renvoyer `me`.**

  Ajouter aussi `licenseRejectReason` au `MeDto` partagé et à `toMe`. `LicenseModule` importe `FaceModule` et exporte `LicenseService`.

- [ ] **Step 4: Run the checks**

Run : `pnpm build:shared`, `pnpm --filter api typecheck`, `pnpm --filter api test:e2e` et `pnpm --filter mobile typecheck`
Expected: tout passe. Le profil de l'app envoie encore l'ancien champ `photo` jusqu'à la tâche 6, ce qui compile mais échoue à l'exécution.

- [ ] **Step 5: Commit**

---

### Task 5: Décision de l'admin et photos du dossier

**Files:**
- Modify:
  - `apps/api/src/license/license.service.ts` ;
  - `apps/api/src/admin/admin.controller.ts`, `admin.module.ts` (importer `LicenseModule`) et `admin.service.ts` (mapping de `users()` ; retirer `reviewLicense` et `licensePath`) ;
  - `packages/shared/src/types.ts` (`AdminUserDto`) ;
  - `apps/mobile/src/app/admin/index.tsx` : une seule ligne, l'image lit `user.licensePhotos?.front` au lieu de `user.licensePhotoUrl`. La vraie carte vient à la tâche 7.
- Test: `apps/api/test/license-review.e2e-spec.ts`. C'est un fichier séparé, donc avec sa propre limite d'envois.

**Interfaces:**
- Produces :
  - `AdminUserDto extends MeDto` avec :
    - `licensePhotos: { front: string | null; back: string | null; selfie: string | null } | null`, qui vaut `null` sans profil conducteur. Chaque URL vaut `/admin/users/<id>/license/<front|back|selfie>` quand le fichier existe.
    - `faceCheck: FaceCheck | null`, `faceSimilarity: number | null` et `licenseSubmittedAt: string | null`.
    - `licensePhotoUrl` disparaît.
  - `LicenseService.review(userId: string, input: ReviewLicenseInput): Promise<void>`.
    - Il fait un `updateMany` conditionnel `{ userId, licenseStatus: 'PENDING' }`, qui écrit le statut et `licenseRejectReason` (`null` pour une validation).
    - Si aucune ligne ne change : 404 « Ce conducteur n’existe pas. » s'il n'y a pas de profil, sinon 409 `LICENSE_NOT_PENDING`.
  - `LicenseService.photoPath(userId: string, photo: 'front' | 'back' | 'selfie'): Promise<string>`, avec une 404 « Aucune photo pour ce conducteur. » si la photo manque.
  - Les routes `POST /admin/users/:id/license` (corps `reviewLicenseSchema`, réponse 204) et `GET /admin/users/:id/license/:photo`. `:photo` est validé par `z.enum(['front', 'back', 'selfie'])` ; une autre valeur donne une 400. L'ancienne route sans `:photo` disparaît.

- [ ] **Step 1: Write the failing e2e tests** dans `license-review.e2e-spec.ts`.

  **Mise en place :**
  - Un faux `FaceMatcher`, comme à la tâche 4.
  - Numéros de téléphone : `+2126${run.slice(-6)}7${n}`.
  - L'admin s'obtient comme dans `wallet.e2e-spec.ts` : inscription, rôle `ADMIN` par Prisma, puis reconnexion.

  **Tests :**
  1. **L'admin voit le dossier.** Après un envoi complet de d1, `GET /admin/users?pendingLicense=true` renvoie d1 avec ses trois URL, `faceCheck`, `faceSimilarity` et `licenseSubmittedAt`. Chaque URL renvoie une 200 avec les octets envoyés, et `/license/passport` renvoie une 400.
  2. **TS13** : un client, ou un autre conducteur, qui demande une photo reçoit une 403.
  3. **Le refus** :
     - un refus sans motif donne une 400 ;
     - un refus avec `FACE_MISMATCH` donne une 204, et `GET /users/me` de d1 renvoie `REJECTED` avec `FACE_MISMATCH` ;
     - un deuxième refus donne une 409 `LICENSE_NOT_PENDING`.
  4. **Le nouvel envoi** de d1 : 201 et `PENDING`, avec le motif à `null`. Les anciens fichiers n'existent plus sur le disque, et les nouveaux chemins sont enregistrés.
  5. **La double validation** (deux validations simultanées) : une 204 et une 409 `LICENSE_NOT_PENDING`. Le statut est `APPROVED` et le motif `null`. Un nouvel envoi de d1 donne ensuite une 409 `LICENSE_ALREADY_APPROVED`.
  6. **Une décision sur un identifiant inconnu** donne une 404.

- [ ] **Step 2: Run them to see them fail**

Run : `pnpm --filter api test:e2e -- license-review`

- [ ] **Step 3: Implement** le service, les routes, le mapping des DTO et la ligne de l'app mobile.

- [ ] **Step 4: Run the checks**

Run : `pnpm build:shared`, `pnpm --filter api typecheck`, `pnpm --filter api test:e2e`, `pnpm --filter api lint`, `pnpm --filter mobile typecheck` et `pnpm --filter mobile lint`
Expected: tout passe.

- [ ] **Step 5: Commit**

---

### Task 6: App — écran « Vérifier mon permis » et profil du conducteur

**Files:**
- Modify: `apps/mobile/package.json`, avec `npx expo install expo-image-manipulator` (dans `apps/mobile`)
- Create: `apps/mobile/src/lib/license-photos.ts` et `apps/mobile/src/app/license.tsx`
- Modify: `apps/mobile/src/app/_layout.tsx`, `apps/mobile/src/components/profile.tsx`, `apps/mobile/src/app/(auth)/register.tsx` et `apps/mobile/src/app/driver/index.tsx`

**Interfaces:**
- Consumes : `POST /users/me/license` (tâche 4), `MeDto.licenseRejectReason`, `licenseRejectReasonLabel` et `ApiError.code`.
- Produces :
  - `type PreparedPhoto = { uri: string }`.
  - `preparePhoto(asset: ImagePicker.ImagePickerAsset): Promise<PreparedPhoto>` : redimensionne seulement si le plus grand côté dépasse 1600 px. Il utilise `ImageManipulator.manipulate(uri)`, puis `.renderAsync()`, puis `saveAsync({ format: SaveFormat.JPEG, compress: 0.8 })`.
  - `appendJpeg(form: FormData, field: 'front' | 'back' | 'selfie', photo: PreparedPhoto): Promise<void>` : sur le web, il passe un blob obtenu par `fetch(uri)` ; ailleurs, `{ uri, name: '<field>.jpg', type: 'image/jpeg' }`. C'est le même procédé que l'envoi actuel du profil.
  - L'écran `license` est déclaré dans le `Stack.Protected` du rôle `DRIVER`, avec le titre « Vérifier mon permis ».

- [ ] **Step 1: Install** : `npx expo install expo-image-manipulator` (dans `apps/mobile`).

- [ ] **Step 2: Write `license-photos.ts`.**

- [ ] **Step 3: Write `license.tsx`** selon le croquis de la conception.
  - **Trois cartes** : « 1. Recto du permis », « 2. Verso du permis » et « 3. Selfie », avec l'aide « De face, sans lunettes, bien éclairé » sous le selfie. Une fois la photo prise, une vignette `expo-image` de 72 × 72 et le bouton « Reprendre » s'affichent.
  - **Recto et verso** : « Prendre une photo » (`launchCameraAsync`) et « Galerie » (`launchImageLibraryAsync`), avec `mediaTypes: ['images']`.
  - **Selfie** : seulement « Prendre le selfie » (`launchCameraAsync` avec `cameraType: ImagePicker.CameraType.front`).
  - **Permission de l'appareil photo** : on la demande avant d'ouvrir la caméra. Si elle est refusée, l'écran affiche « Autorisez l’appareil photo dans les réglages du téléphone. ».
  - **« Envoyer pour vérification »** est désactivé tant que les trois photos ne sont pas prêtes, et affiche un chargement pendant l'envoi.
  - **Après l'envoi** :
    - en cas de succès : `setUser(me)`, invalidation de `['me']` et `['requests']`, puis `router.back()` ;
    - avec le code `NO_FACE_ON_SELFIE` ou `MULTIPLE_FACES_ON_SELFIE` : le message de l'API s'affiche sous l'étape 3 et le selfie est effacé ;
    - avec une autre erreur : `ErrorText` en bas, avec le message de l'API ou « L’envoi a échoué. Réessayez. ».
  - **Si le statut n'est ni `NONE` ni `REJECTED`**, l'écran affiche le statut et le bouton « Retour au profil ».

- [ ] **Step 4: Register the screen** dans `_layout.tsx`.

- [ ] **Step 5: Update `DriverSection`** (`profile.tsx`) : retirer l'ancien envoi et l'import d'`ImagePicker`. Garder la pastille de statut.

  | Statut | Texte | Bouton vers `/license` |
  |---|---|---|
  | `NONE` | « Vérifiez votre permis (recto, verso et selfie) pour pouvoir répondre aux demandes. » | « Vérifier mon permis » |
  | `PENDING` | « Votre dossier est en cours de vérification par l’équipe SoussDrive. » | aucun |
  | `REJECTED` avec un motif | « Refusé : <libellé du motif, première lettre en minuscule>. Refaites la vérification. » | « Refaire la vérification » |
  | `REJECTED` sans motif | « Votre vérification a été refusée. Refaites-la avec des photos nettes. » | « Refaire la vérification » |

- [ ] **Step 6: Update the texts.**
  - `register.tsx` : « Après l’inscription, vérifiez votre permis (recto, verso et selfie) depuis votre profil. Vous pourrez répondre aux demandes une fois le permis vérifié. »
  - Le bandeau de `driver/index.tsx` : « Vous pouvez consulter les demandes, mais pas y répondre. Vérifiez votre permis (recto, verso et selfie) depuis votre profil. »

- [ ] **Step 7: Run the checks**

Run : `pnpm --filter mobile typecheck`, puis `pnpm --filter mobile lint`
Expected: aucune erreur. Si `tsc` ne connaît pas encore `/license`, relancer l'aperçu `mobile-web` pour qu'Expo régénère les types des routes, puis relancer `tsc`.

- [ ] **Step 8: Commit**

---

### Task 7: App — carte admin « Permis à vérifier »

**Files:**
- Modify: `apps/mobile/src/app/admin/index.tsx` (`LicenseCard`)

**Interfaces:**
- Consumes : `AdminUserDto` (tâche 5), `faceMatchPercent`, `faceMatchLevel`, `faceMatchLevelLabel`, `FACE_MATCH_CAPTION`, `licenseRejectReasonLabel`, `LicenseRejectReason` et `formatShortDate`.

- [ ] **Step 1: Header and photos.**
  - **En-tête** : nom, téléphone, véhicule, puis « envoyé le » suivi de `formatShortDate(licenseSubmittedAt)`.
  - **Les trois vignettes** sont des `Pressable` en ligne, nommées « Recto », « Verso » et « Selfie ». Elles utilisent `expo-image` avec l'en-tête `Authorization`, comme aujourd'hui. Une photo manquante affiche « Absente ».
  - **Toucher une vignette** ouvre un `Modal` plein écran, avec l'image en `contentFit="contain"` et un bouton « Fermer ».

- [ ] **Step 2: Similarity line.**
  - `COMPUTED` : `Ressemblance du visage : X %`, avec une `Pill` qui porte le libellé du niveau. Le ton est `argan` pour `STRONG`, `saffron` pour `DOUBTFUL` et `danger` pour `WEAK`.
  - `NO_FACE_ON_LICENSE` : une `Pill` neutre « Visage du permis non détecté ».
  - `UNAVAILABLE` : une `Pill` neutre « Indice non calculé ».
  - Dès que `faceCheck` n'est pas nul, afficher en dessous `FACE_MATCH_CAPTION` (variante `caption`, couleur `stone`).

- [ ] **Step 3: Decision.**
  - « Refuser » (`danger`) fait apparaître les trois motifs en boutons `secondary`, avec « Annuler » (`ghost`). Toucher un motif envoie `{ decision: 'REJECTED', reason }`.
  - « Valider » (`success`) envoie `{ decision: 'APPROVED' }`.
  - Avec le code `LICENSE_NOT_PENDING` : afficher le message, puis invalider `['admin']`. La carte disparaît alors.

- [ ] **Step 4: Run the checks**

Run : `pnpm --filter mobile typecheck`, puis `pnpm --filter mobile lint`
Expected: aucune erreur.

- [ ] **Step 5: Commit**

---

### Task 8: Documentation et vérification complète

**Files:**
- Modify: `README.md`

- [ ] **Step 1: Update the README.**
  - **« Démarrer en local »** : l'étape `pnpm --filter api models:download`, avec une phrase sur l'indice « non calculé » sans les modèles.
  - **Le tableau des comptes de démonstration** : « Karim, permis non envoyé ».
  - **« Correspondance avec le cahier des charges »** :
    - la ligne F8 devient « recto, verso et selfie ; indice de ressemblance calculé par OpenCV (YuNet + SFace) dans l'API ; décision de l'admin avec motif » ;
    - la ligne BNF2 ajoute « selfies non publics, empreintes de visage jamais enregistrées ».
  - **« Tests »** : les deux nouveaux fichiers e2e et `face:compare`.

- [ ] **Step 2: Run every check**

Run : `pnpm --filter @soussdrive/shared test`, `pnpm typecheck`, `pnpm --filter api test`, `pnpm --filter api test:e2e`, `pnpm --filter api lint` et `pnpm --filter mobile lint`
Expected: tout passe.

- [ ] **Step 3: Check the real engine**, si les modèles sont téléchargés.
  - Demander à Abdelouahed deux photos de lui (par exemple le recto de son permis et un selfie) et une photo d'une autre personne, déposées dans `tmp/face/` (ignoré par git). Il peut aussi passer cette étape.
  - Lancer `pnpm --filter api face:compare <selfie> <recto>` : on attend `COMPUTED` avec le niveau forte ou douteuse. Avec la photo de l'autre personne, on attend « faible ».
  - Lui donner les chiffres. Ne jamais commiter ces photos, et les supprimer s'il le souhaite.

- [ ] **Step 4: Check in the app** (aperçus `api` et `mobile-web`, format mobile 375 × 812).
  1. **Karim** (06 00 00 00 12) : le profil affiche « Vérifier mon permis », et l'écran `/license` montre les trois étapes.
  2. **Envoi des trois photos** par le sélecteur de fichiers du web. Si l'outil du navigateur ne peut pas choisir de fichier, envoyer le dossier avec `curl` et le jeton de Karim. Le profil affiche ensuite « en cours de vérification ».
  3. **Admin** (06 00 00 00 01) : la carte montre les trois photos, l'indice et la légende. Refuser avec le motif « Photo floue ou illisible ».
  4. **Karim** voit « Refusé : photo floue ou illisible. Refaites la vérification. » et renvoie son dossier.
  5. **L'admin valide**, et le bandeau de Karim disparaît.
  6. **Revenir au format bureau** à la fin, et proposer à Abdelouahed un essai sur son téléphone avec Expo Go, pour la vraie caméra.

- [ ] **Step 5: Ask before merging.** Montrer le résumé à Abdelouahed, et demander son accord avant de fusionner `verification-visage` dans `main` et de pousser.
