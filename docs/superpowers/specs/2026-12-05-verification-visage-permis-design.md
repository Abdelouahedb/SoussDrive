# Vérification du visage avec le permis marocain — conception

Date : 5 décembre 2026. Fonction F8 du cahier des charges.

## Pourquoi

Le cahier des charges prévoit F8, « Vérification du permis de conduire sous réserve de faisabilité » (priorité moyenne). Son risque R6 demande d'étudier la faisabilité et de prévoir une solution simplifiée si nécessaire. Aujourd'hui, le conducteur envoie **une seule photo**, choisie dans la galerie, et l'admin clique Valider ou Refuser. Rien ne prouve que la personne qui conduit est bien le titulaire du permis.

On veut faire comme les vraies applications. InDrive demande le permis recto et verso, plus un selfie. Avec son Real-Time ID Check, Uber compare automatiquement un selfie à une photo de référence et obtient un score de confiance. C'est un projet d'école : on veut montrer au jury une vraie vérification du visage par IA. L'admin garde le dernier mot, pour qu'aucun refus injuste ne tombe en pleine démo.

## Objectifs

1. Le conducteur envoie trois photos : le recto et le verso de son permis marocain, puis un selfie pris en direct avec la caméra avant.
2. Le serveur calcule un **indice de ressemblance** entre le visage du selfie et celui du recto. Le calcul tourne sur la machine du serveur, avec OpenCV (modèles YuNet et SFace). C'est gratuit et rien ne sort du serveur.
3. Un selfie sans visage, ou avec plusieurs personnes, est refusé tout de suite, avec un message qui demande de le reprendre.
4. Si aucun visage n'est trouvé sur le recto, le dossier part quand même. Il porte la mention « visage du permis non détecté ».
5. L'admin voit le recto, le verso, le selfie, l'indice et son niveau. Il valide, ou refuse avec l'un des trois motifs. Le conducteur voit ce motif.
6. Les photos restent privées : seul l'admin les voit. Un nouvel envoi remplace les anciennes.

## Non-objectifs

- La validation automatique sans admin (option C, écartée par l'utilisateur).
- La lecture automatique du texte du permis : numéro, catégories, dates. C'est l'admin qui lit le verso.
- La détection du vivant : clignement des yeux, mouvement de tête, anti-fraude par photo d'écran.
- Les contrôles surprises périodiques, comme les selfies demandés au hasard par Uber.
- Les services en ligne (AWS, Azure, Face++) : les photos ne quittent jamais le serveur.
- Une nouvelle vérification imposée aux conducteurs déjà validés (Hassan et Brahim restent validés).
- Une notification push pour la décision. Le profil du conducteur est déjà relu régulièrement.

## Anti-objectifs

Voici ce qui serait un échec, même si tout fonctionne techniquement :

- **Un vrai conducteur bloqué par une erreur de l'IA.** C'est pour ça qu'un recto sans visage détecté est accepté, et que l'admin décide toujours.
- **Des photos de visage ou de permis visibles par quelqu'un d'autre que l'admin**, ou envoyées à un service tiers.
- **Une installation qui casse sur le PC de démo (Windows).** Si les modèles manquent, l'app continue de fonctionner : l'indice est « non calculé » et l'admin juge à l'œil.
- **Un indice présenté comme une certitude.** L'écran dit clairement que c'est un indice et que l'admin décide.
- **Un serveur bloqué longtemps.** L'analyse d'un envoi prend au plus quelques centaines de millisecondes.

## Contraintes

- **Mobile.** Expo SDK 58, utilisable dans Expo Go. Il n'y a plus de détection de visage sur le téléphone : `expo-face-detector` a été retiré au SDK 51. L'analyse se fait donc dans l'API.
- **API.** NestJS en ESM sous Node 24, avec Windows comme poste de développement. Aucune dépendance ne doit être compilée sur la machine.
  - OpenCV vient de `@techstark/opencv-js` (5.0.0-release.1, OpenCV en WebAssembly). Ce paquet expose `FaceDetectorYN`, `readNetFromONNX`, `blobFromImage`, `warpAffine`, `matFromImageData` et `FS_createDataFile`. Il ne contient pas de classe `FaceRecognizerSF`.
  - Le décodage des images utilise `sharp` (binaires précompilés).
- **Modèles.** Ils viennent d'OpenCV Zoo, publiés sur Hugging Face par OpenCV. Un script les télécharge, et ils ne sont pas commités. Claude demande l'accord de l'utilisateur avant le premier téléchargement.

  | Fichier | Source | Taille | Licence | SHA-256 |
  |---|---|---|---|---|
  | `face_detection_yunet_2023mar.onnx` | `opencv/face_detection_yunet` | 232 589 octets | MIT | `8f2383e4dd3cfbb4553ea8718107fc0423210dc964f9f4280604804ed2552fa4` |
  | `face_recognition_sface_2021dec.onnx` | `opencv/face_recognition_sface` | 38 696 353 octets | Apache 2.0 | `0ba9fbfa01b5270c96627c4ef784da859931e02f04419c829e83484087c34e79` |

- **Seuils de SFace publiés par OpenCV.** En similarité cosinus, un score supérieur ou égal à **0,363** signifie « même personne », avec 99,60 % de bonnes réponses sur le jeu de test LFW. Sur des jeux plus difficiles, OpenCV donne 0,340 (CALFW) et 0,275 (CPLFW). La photo imprimée du permis rendra les scores plus bas que sur LFW.
- **Format des images.** Le `sharp` précompilé ne lit pas le HEIC. L'app convertit donc chaque photo en JPEG avant l'envoi, avec `expo-image-manipulator` (inclus dans Expo Go). Pour ces photos, le serveur n'accepte que le JPEG, le PNG et le WEBP.
- **Ce qui existe déjà, et qu'on garde :**
  - le stockage par multer, hors du dossier public, sous des noms aléatoires, avec 8 Mo au plus par fichier ;
  - les photos servies uniquement à l'admin (cas de test TS13 : un client ne peut pas ouvrir la photo d'un permis) ;
  - les offres refusées tant que le permis n'est pas `APPROVED`.
- **Tests e2e.** Ils tournent sur une vraie base PostgreSQL. Le moteur de visage est un fournisseur Nest, que les tests remplacent par un faux avec `overrideProvider`.

## Approches envisagées

1. **OpenCV dans l'API : OpenCV.js avec YuNet et SFace. Choisie.**
   - Pour : tout reste dans l'API, en TypeScript, et la démo se lance comme aujourd'hui, sans service en plus. Rien n'est compilé sous Windows. L'analyse est rapide, les modèles sont libres et le seuil est documenté par OpenCV.
   - Contre : environ 39 Mo de modèles à télécharger une fois. Il faut écrire un peu de code pour redresser le visage, et libérer la mémoire d'OpenCV.js à la main.
2. **Un service DeepFace en Python, dans Docker.** Il demande presque aucun code de visage et la bibliothèque est très utilisée. Écartée : une image d'environ 230 Mo plus des modèles téléchargés au premier lancement, une deuxième langue dans le projet et un service de plus à démarrer.
3. **Human, une bibliothèque JavaScript basée sur TensorFlow.js.** Écartée : TensorFlow.js n'a pas eu de nouvelle version depuis janvier 2025, et son installation sous Node 24 est risquée.
4. **onnxruntime-node avec les mêmes modèles.** Écartée : il faudrait réécrire à la main le décodage des sorties du détecteur, alors qu'OpenCV.js le fait déjà.
5. **Les services en ligne.** Écartés : les photos ne doivent pas quitter le serveur.

L'utilisateur a choisi l'approche 1. Pour la décision, il a choisi **B** : un score automatique, avec la décision finale à l'admin. Il a écarté A, où l'admin compare à l'œil sans score, et C, où tout est automatique.

## Conception

### Parcours du conducteur

Dans le profil conducteur, le bouton dépend du statut :

| Statut | Ce que voit le conducteur |
|---|---|
| `NONE` | Le bouton « Vérifier mon permis » |
| `REJECTED` | Le motif du refus et le bouton « Refaire la vérification » |
| `PENDING` | « En cours de vérification », sans bouton |
| `APPROVED` | Rien |

Le bouton ouvre l'écran `/license`, intitulé « Vérifier mon permis ». C'est une route de premier niveau réservée au rôle `DRIVER`, comme `wallet/*`.

```
Vérifier mon permis
1. Recto du permis         [vignette] ✓   [ Reprendre ]
2. Verso du permis         [ Prendre une photo ]  [ Galerie ]
3. Selfie                  [ Prendre le selfie ]
   De face, sans lunettes, bien éclairé
[ Envoyer pour vérification ]
```

- **Recto et verso** : soit l'appareil photo arrière (`launchCameraAsync`), soit la galerie (`launchImageLibraryAsync`).
- **Selfie** : l'appareil photo avant uniquement (`launchCameraAsync` avec `cameraType: CameraType.front`), jamais la galerie. Sur Android, le choix de la caméra dépend de l'application photo installée ; c'est une limite connue.
- **Avant l'envoi**, chaque photo est réduite (1600 px au plus sur le plus grand côté) et convertie en JPEG de qualité 0,8 avec `expo-image-manipulator`.
- **« Envoyer pour vérification »** ne s'active que lorsque les trois photos sont prêtes.
  - En cas de succès, l'app revient au profil, qui affiche « en cours de vérification ».
  - Si le selfie est refusé (pas de visage, ou plusieurs personnes), le message s'affiche sous l'étape 3. Le selfie est effacé, et les deux photos du permis restent.
- **Sur ordinateur**, le navigateur ouvre un sélecteur de fichiers à la place de la caméra. C'est une limite acceptée.

### Analyse du visage, côté serveur

Un fournisseur Nest, `FaceMatcher`, expose cette méthode :

```ts
analyze(selfie: Buffer, front: Buffer): Promise<FaceAnalysis>

type FaceAnalysis =
  | { status: 'COMPUTED'; similarity: number }   // cosinus entre −1 et 1
  | { status: 'NO_FACE_ON_LICENSE' }
  | { status: 'NO_FACE_ON_SELFIE' }
  | { status: 'MULTIPLE_FACES_ON_SELFIE' }
  | { status: 'UNAVAILABLE' };
```

**1. Chargement.** Il initialise OpenCV.js, puis lit les deux modèles dans `FACE_MODELS_DIR` (par défaut `models/`, relatif à `apps/api`) et les place dans le système de fichiers d'Emscripten (`cv.FS_createDataFile`). Il crée ensuite un `FaceDetectorYN` et le réseau SFace (`cv.readNetFromONNX`). Ce chargement ne doit jamais bloquer le démarrage de l'API. Si un modèle manque ou si l'initialisation échoue, il écrit un avertissement une seule fois et `analyze` renvoie `UNAVAILABLE`. L'envoi du dossier reste alors possible.

**2. Décodage.** Avec `sharp`, on redresse d'abord l'image selon l'orientation EXIF (`.rotate()`). On la réduit ensuite à 1280 px au plus sur le plus grand côté, puis on la passe en `.ensureAlpha().raw()`. Enfin, `cv.matFromImageData` puis `cv.cvtColor(..., COLOR_RGBA2BGR)` donnent l'image utilisable par OpenCV. Ce décodage est asynchrone. Tout ce qui suit est synchrone, sans aucun `await` entre deux appels à OpenCV : deux analyses ne peuvent donc jamais s'entremêler.

**3. Détection.** `FaceDetectorYN` reçoit la taille de l'image comme taille d'entrée. Chaque ligne du résultat a 15 colonnes : `x, y, w, h`, puis les cinq points du visage (œil droit, œil gauche, bout du nez, coin droit de la bouche, coin gauche de la bouche), puis le score.
- **Sur le selfie :**
  - aucun visage donne `NO_FACE_ON_SELFIE` ;
  - si un deuxième visage fait au moins la moitié de la surface du plus grand, on renvoie `MULTIPLE_FACES_ON_SELFIE` ;
  - sinon, on garde le plus grand visage.
- **Sur le recto :**
  - aucun visage donne `NO_FACE_ON_LICENSE` ;
  - s'il y en a plusieurs, on garde le plus grand, car la carte peut porter un second portrait plus petit.
- **Seuils de score de départ** : 0,8 pour le selfie et 0,6 pour le recto (voir « Laissé au développeur »).

**4. Alignement.** On reproduit `FaceRecognizerSF::alignCrop` du fichier `modules/objdetect/src/face_recognize.cpp` d'OpenCV (branche 4.x).
- On calcule la transformation de similitude (méthode d'Umeyama, comme `getSimilarityTransformMatrix`) qui amène les cinq points du visage sur ce modèle 112 × 112 : (38.2946, 51.6963), (73.5318, 51.5014), (56.0252, 71.7366), (41.5493, 92.3655), (70.7299, 92.2041).
- On applique ensuite `cv.warpAffine` vers une image de 112 × 112, en interpolation linéaire (`INTER_LINEAR`).

**5. Empreinte.** `cv.blobFromImage(aligned, 1, Size(112, 112), Scalar(0, 0, 0), swapRB = true, crop = false)`, puis `net.setInput` et `net.forward()`, donnent 128 nombres.

**6. Comparaison.** On normalise les deux vecteurs, puis on calcule leur produit scalaire. Le résultat est la similarité cosinus, exactement comme le `FR_COSINE` d'OpenCV.

**Règles communes :**
- Chaque `cv.Mat` est libérée dans un bloc `finally`.
- On ne garde jamais l'empreinte du visage : seuls le statut et la similarité sont enregistrés.

### Indice et niveau affichés

Ce sont des fonctions pures, placées dans `packages/shared` pour que l'API et l'app soient d'accord :

- `faceMatchPercent(similarity) = round(clamp(similarity / 0.6, 0, 1) × 100)`. Le seuil d'OpenCV (0,363) tombe à **61 %**. Deux personnes différentes (cosinus proche de 0,05) donnent environ 8 %.
- `faceMatchLevel(similarity)` :
  - `STRONG` (« forte ») au-dessus de 0,363 ;
  - `DOUBTFUL` (« douteuse ») entre 0,25 et 0,363 ;
  - `WEAK` (« faible ») en dessous de 0,25.
- Sous l'indice, l'admin lit : « Indice calculé par OpenCV. À partir de 61 %, c'est probablement la même personne. C'est vous qui décidez. »

Cette échelle est un choix de lisibilité. Ce n'est pas une probabilité.

### Données (Prisma, modèle `DriverProfile`)

| Champ | Type | Rôle |
|---|---|---|
| `licenseFrontPath` | `String?` | Le recto. C'est l'ancien `licensePhotoUrl`, renommé par `RENAME COLUMN` pour garder les données. |
| `licenseBackPath` | `String?` | Le verso |
| `selfiePath` | `String?` | Le selfie |
| `faceCheck` | `FaceCheck?` | Enum : `COMPUTED`, `NO_FACE_ON_LICENSE`, `UNAVAILABLE`. Il vaut `null` s'il n'y a pas encore eu d'envoi complet. |
| `faceSimilarity` | `Float?` | Rempli seulement si `faceCheck = COMPUTED` |
| `licenseRejectReason` | `LicenseRejectReason?` | Enum : `BLURRY`, `FACE_MISMATCH`, `INVALID_LICENSE` |
| `licenseSubmittedAt` | `DateTime?` | Affiché sur la carte de l'admin |

Les fichiers sont rangés dans `UPLOAD_ROOT` sous des noms aléatoires : `license-front-<uuid>.jpg`, `license-back-<uuid>.jpg` et `selfie-<uuid>.jpg`.

### Règles

- **Statuts qui permettent un envoi.** On ne peut envoyer qu'avec les statuts `NONE` et `REJECTED`.
  - Avec `PENDING`, la réponse est 409 `LICENSE_PENDING`. Sinon, l'admin pourrait valider d'anciennes photos au moment même où le conducteur les remplace. Un envoi raté se corrige par un refus avec motif, puis un nouvel envoi.
  - Avec `APPROVED`, la réponse est 409 `LICENSE_ALREADY_APPROVED`. Aujourd'hui, un conducteur validé pouvait renvoyer une photo et retomber en `PENDING`.
- **Selfie refusé.** Avec `NO_FACE_ON_SELFIE` ou `MULTIPLE_FACES_ON_SELFIE`, la réponse est 400 avec ce code. Les trois fichiers reçus sont supprimés, et la base ne change pas.
- **Envoi accepté.** On enregistre :
  - le statut `PENDING` ;
  - les trois chemins ;
  - `faceCheck`, et `faceSimilarity` si le calcul a eu lieu ;
  - `licenseRejectReason = null` ;
  - `licenseSubmittedAt` à l'heure de l'envoi.

  Les anciens fichiers ne sont supprimés qu'**après** la mise à jour réussie de la base.
- **Décision de l'admin.** Elle n'est possible que sur un dossier `PENDING`. Sinon, la réponse est 409 `LICENSE_NOT_PENDING`.
  - `APPROVED` remet le motif à `null`.
  - `REJECTED` exige un motif.
  - Les fichiers restent jusqu'au prochain envoi.
- **Offres.** Rien ne change : il faut toujours le statut `APPROVED`.
- **Limite d'envois.** `POST /users/me/license` est limité à 10 appels par minute et par IP, à cause du coût de l'analyse.

### API

**`POST /users/me/license`** (rôle `DRIVER`)

- La requête est un multipart avec trois champs : `front`, `back` et `selfie`. Chaque champ porte un seul fichier JPEG, PNG ou WEBP de 8 Mo au plus. L'ancien champ `photo` disparaît.
- La réponse est un `MeDto`.
- Erreurs :

| Code HTTP | Code d'erreur | Message |
|---|---|---|
| 400 | — | « Ajoutez les trois photos : recto, verso et selfie. » |
| 400 | `NO_FACE_ON_SELFIE` | « Aucun visage sur le selfie. Reprenez-le de face, bien éclairé, sans lunettes. » |
| 400 | `MULTIPLE_FACES_ON_SELFIE` | « Une seule personne doit apparaître sur le selfie. » |
| 409 | `LICENSE_PENDING` | « Votre permis est déjà en cours de vérification. » |
| 409 | `LICENSE_ALREADY_APPROVED` | « Votre permis est déjà vérifié. » |

Les codes d'erreur suivent la forme déjà utilisée pour `INSUFFICIENT_BALANCE`.

**`GET /admin/users/:id/license/:photo`** (rôle `ADMIN`)

- `:photo` vaut `front`, `back` ou `selfie`.
- Renvoie le fichier, ou une 404 s'il n'existe pas.
- L'ancienne route `GET /admin/users/:id/license` disparaît.

**`POST /admin/users/:id/license`** (rôle `ADMIN`)

- Corps : `{ decision: 'APPROVED' }` ou `{ decision: 'REJECTED', reason }`.
- Réponses : 204, ou 409 `LICENSE_NOT_PENDING`.

**Changements dans `packages/shared` :**

- `MeDto` gagne `licenseRejectReason: LicenseRejectReason | null`. Ce champ est privé : `PublicUserDto` ne change pas.
- Dans `AdminUserDto`, `licensePhotoUrl` est remplacé par :
  - `licensePhotos: { front: string | null; back: string | null; selfie: string | null }` (des URL relatives) ;
  - `faceCheck` ;
  - `faceSimilarity` ;
  - `licenseSubmittedAt`.
- Nouveaux enums `FaceCheck` et `LicenseRejectReason`, avec le libellé de chaque motif :
  - `BLURRY` : « Photo floue ou illisible » ;
  - `FACE_MISMATCH` : « Le visage ne correspond pas » ;
  - `INVALID_LICENSE` : « Permis non valable ».
- `reviewLicenseSchema` devient une union discriminée sur `decision`.
- `faceMatchPercent`, `faceMatchLevel` et le libellé de chaque niveau.

### Écrans

**Profil conducteur** (`DriverSection` dans `components/profile.tsx`)
- La pastille de statut reste comme aujourd'hui.
- Avec `REJECTED`, il affiche par exemple « Refusé : le visage ne correspond pas. Refaites la vérification. »
- Le bouton mène à `/license`.

**Nouvel écran** `apps/mobile/src/app/license.tsx`
- Déclaré dans le groupe `Stack.Protected` du rôle `DRIVER` du `_layout` racine.

**Textes à mettre à jour.** Ils parlent aujourd'hui d'envoyer « la photo de votre permis » :
- l'inscription (`(auth)/register.tsx`) ;
- le bandeau de l'accueil conducteur (`driver/index.tsx`) ;
- la page d'une course (`request/[id].tsx`).

Ils disent désormais « vérifiez votre permis (recto, verso et selfie) depuis votre profil ».

**Carte admin « Permis à vérifier »**

```
Karim · Renault Clio, 24680-D-40 · envoyé le 5 déc. à 09:15
[ recto ]  [ verso ]  [ selfie ]
Ressemblance du visage : 82 %  ● forte
Indice calculé par OpenCV. À partir de 61 %, c'est probablement la même personne. C'est vous qui décidez.
[ Refuser ▾ motif ]        [ Valider ]
```

- Toucher une vignette l'ouvre en grand.
- À la place de l'indice, la carte peut afficher :
  - « Visage du permis non détecté » ;
  - « Indice non calculé » (moteur indisponible).
- La couleur suit le niveau : vert pour forte, safran pour douteuse, grenade pour faible.
- « Refuser » fait apparaître les trois motifs. Toucher un motif envoie le refus.

### Confidentialité

- Les photos restent dans `UPLOAD_ROOT`, hors du dossier public, sous des noms aléatoires. Elles ne sont servies que par les routes admin, avec le jeton (`Image` avec l'en-tête `Authorization`, comme aujourd'hui).
- Les empreintes de visage ne sont jamais enregistrées.
- Un nouvel envoi supprime les anciennes photos.
- Les modèles tournent sur le serveur, et aucune photo n'est envoyée à l'extérieur.
- Dans le README, mettre à jour les lignes F8 et BNF2 de « Correspondance avec le cahier des charges ».

### Installation des modèles

- Le script `pnpm --filter api models:download` (`apps/api/scripts/download-face-models.mjs`) télécharge les deux fichiers :
  - `https://huggingface.co/opencv/face_detection_yunet/resolve/main/face_detection_yunet_2023mar.onnx` ;
  - `https://huggingface.co/opencv/face_recognition_sface/resolve/main/face_recognition_sface_2021dec.onnx`.
- Il vérifie le SHA-256 de chaque fichier et les écrit dans `apps/api/models/`, un dossier ignoré par git. Si un fichier est déjà là et valide, il le saute.
- Le README ajoute cette étape dans « Démarrer en local ». Sans elle, l'app fonctionne quand même, avec un indice « non calculé ».

### Migration et données de démonstration

- Une migration Prisma renomme la colonne, ajoute les nouvelles colonnes et crée les deux enums.
- La même migration remet à `NONE` les dossiers `PENDING` existants. Aucun n'a de verso ni de selfie, et ces conducteurs refont la vérification complète. Le chemin de l'ancien recto est gardé : le prochain envoi supprimera ce fichier. Les dossiers `APPROVED` et `REJECTED` ne changent pas.
- Le seed crée Karim avec le statut `NONE` au lieu de `PENDING`. La démo peut ainsi montrer tout le parcours. Les bases existantes ne changent pas, puisque l'upsert fait `update: {}`. Mettre à jour le tableau des comptes de démonstration du README.
- Pour la démo, l'utilisateur prend ses propres photos. Aucune photo de visage n'est commitée.

### Tests

**`packages/shared`**
- Les bornes de l'indice :
  - 0,363 donne 61 % et `STRONG` ;
  - 0,25 donne `DOUBTFUL`, et 0,2499 donne `WEAK` ;
  - une valeur négative donne 0 %, et une valeur supérieure ou égale à 0,6 donne 100 %.
- `reviewLicenseSchema` : `REJECTED` sans motif est refusé, et `APPROVED` est accepté.

**API, tests unitaires**
- La transformation de similitude :
  - des points égaux au modèle donnent l'identité ;
  - le modèle agrandi deux fois et déplacé est bien ramené sur le modèle.
- La similarité cosinus.
- Le choix du plus grand visage, et la règle du deuxième visage sur le selfie.

**API, tests e2e** (avec un faux `FaceMatcher`, au plus 10 envois par fichier de test et par minute)
1. Un envoi complet donne une 201 et le statut `PENDING`, avec `faceCheck` et `faceSimilarity` enregistrés. L'admin voit les trois URL et récupère chaque photo (200).
2. Un selfie sans visage donne une 400 `NO_FACE_ON_SELFIE`. La base ne change pas, et aucun nouveau fichier ne reste dans `UPLOAD_ROOT`. Pour le vérifier, on compte les fichiers `license-*` et `selfie-*` avant et après. Seul ce fichier de test envoie des permis, et les médias de la messagerie vont dans `uploads/chat`.
3. Un verso manquant donne une 400.
4. Un client, ou un autre conducteur, qui demande une photo reçoit une 403 (TS13).
5. Un refus sans motif donne une 400. Un refus avec `FACE_MISMATCH` fait apparaître `REJECTED` et le motif dans `/users/me`. Un nouvel envoi remet le statut à `PENDING`, efface le motif et supprime les anciens fichiers.
6. Un deuxième envoi pendant `PENDING` donne une 409 `LICENSE_PENDING`. Une validation donne `APPROVED` et un motif à `null`. Un nouvel envoi donne alors une 409 `LICENSE_ALREADY_APPROVED`, et une décision sur un dossier qui n'est pas `PENDING` donne une 409 `LICENSE_NOT_PENDING`.
7. Si le moteur renvoie `UNAVAILABLE`, l'envoi est accepté avec `faceCheck = UNAVAILABLE`.

**Moteur réel**
- Le script `pnpm --filter api face:compare <photo1> <photo2>` affiche les visages trouvés, la similarité, le pourcentage et le niveau.
- On le lance à la main sur des photos de l'utilisateur, jamais commitées. Au démarrage, l'API écrit dans le journal « Vérification du visage : modèles chargés », ou l'avertissement.

**Mobile**
- Lint et vérification des types.
- Une vérification des écrans dans le navigateur (où un sélecteur de fichiers remplace la caméra).

## Laissé au développeur

- **Écrans** : la mise en page exacte et l'affichage d'une photo en grand, en respectant les croquis.
- **Seuils de détection** : rester entre 0,6 et 0,9. La règle du deuxième visage (la moitié de la surface) peut être ajustée sur de vraies photos.
- **Chargement d'OpenCV** : au démarrage ou au premier appel, à condition de ne jamais bloquer le démarrage de l'API.
- **Taille d'analyse** (environ 1280 px) et réglages de compression de l'app.
- **Textes des messages** non fixés ici.
- **Rangement du code** : un module `license/` ou une extension de `users/`, et le nom des fichiers.
