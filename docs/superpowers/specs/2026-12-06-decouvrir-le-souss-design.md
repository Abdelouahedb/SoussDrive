# Découvrir le Souss et excursions aller-retour — conception

Date : 6 décembre 2026. Statut : validée par Abdelouahed le 6 décembre 2026.

## Pourquoi

Beaucoup de lieux touristiques du Souss-Massa sont difficiles à atteindre sans voiture : Paradise
Valley, Taghazout, Imsouane, Tafraout… SoussDrive veut s'en servir pour se démarquer (image de
marque) et attirer deux publics : les touristes et les étudiants qui sortent le week-end.

Le client trouve dans l'app un onglet **Découvrir** : une vingtaine de lieux en photos, classés par
popularité ou par distance, chacun avec la distance et le prix minimum depuis là où il se trouve
(« 37 km, dès 36 MAD »). Un appui sur un lieu ouvre sa page (photos, affluence, description), où
il choisit **aller simple** ou **aller-retour**, puis « Y aller » ouvre l'écran Demander déjà rempli.

L'aller-retour n'existe pas aujourd'hui : une demande, c'est un trajet et un conducteur. Pour un
lieu isolé, deux courses séparées laisseraient le client sans conducteur pour rentrer. On ajoute
donc l'**excursion** : une seule course, un seul conducteur, qui fait l'aller et le retour.

## Objectifs

- Un onglet **Découvrir** côté client, avec les lieux publiés en fil de photos, triés par
  « Populaires » (ordre choisi par l'admin) ou « Près de moi » (distance par la route).
- Sur chaque lieu : la distance par la route, la durée, et le prix minimum en voiture depuis la
  position du client, calculés avec la même formule que l'écran Demander.
- Une page par lieu : plusieurs photos avec leur crédit, une note d'affluence écrite, une
  description, le choix aller simple / aller-retour avec les deux prix minimum, et « Y aller ».
- Sur l'écran Demander, pour n'importe quelle destination : le choix aller simple / aller-retour
  et une heure de retour.
- L'excursion : un conducteur accepte l'aller et le retour, signale son arrivée sur place, revient
  chercher le client, puis termine la course. Une seule commission, sur le prix final.
- Pendant une excursion, le conducteur ne peut pas prendre d'autre course SoussDrive.
- Côté admin, un onglet **Lieux** : créer, modifier, masquer, supprimer et ordonner les lieux,
  ajouter et retirer des photos, sans publier de nouvelle version de l'app.
- Une vingtaine de lieux de démonstration, avec de vraies photos, dès l'installation.

## Non-objectifs

- Pas d'affluence en direct (ni données Google, ni comptage des courses) : la note d'affluence est
  un texte écrit par l'admin.
- Pas de popularité calculée à partir des courses : l'ordre « Populaires » est celui de l'admin.
- Pas de traduction : l'app reste en français, comme aujourd'hui.
- Pas de séjour de plusieurs jours : le retour a lieu au plus tard 14 h après le départ.
- Pas de tarif d'attente calculé : l'attente se négocie avec le prix proposé et les contre-offres.
- Pas d'étapes multiples, pas de retour vers un autre point que le départ.
- Pas d'avis, de favoris, de partage, de catégories (plages, montagnes) ni de carte des lieux.
- Pas d'hôtels, de restaurants ou de lieux sponsorisés.
- Rien ne change pour les courses aller simple existantes.

## Anti-objectifs

Ce qui ferait échouer la fonctionnalité, même si elle « marche » :

- **Un client bloqué sur un lieu isolé.** Un conducteur qui accepte une excursion s'engage sur le
  retour ; il reçoit un rappel avant l'heure du retour, et le client le voit revenir.
- **Un prix affiché sur la carte du lieu qui ne correspond pas au minimum de l'écran Demander.**
  Les deux viennent de la même formule (`computeMinPrice`) et du même service d'itinéraire.
- **Un lieu publié que le serveur refusera ensuite de desservir** (Legzira, par exemple, est dans
  la province de Sidi Ifni, région Guelmim-Oued Noun, et hors du rectangle de l'app). L'admin ne
  peut enregistrer un lieu que s'il passe le même contrôle de région que les demandes.
- **Des photos qui exposent quelqu'un** : position GPS du téléphone de l'admin restée dans les
  données EXIF, ou photo d'un tiers utilisée sans crédit ni licence.
- **Un catalogue qui ressemble à de la publicité** : pas de texte vendeur, des informations utiles
  (affluence, marche depuis le parking, saison).

## Contraintes

- Pile existante : NestJS 12 + Prisma 7 + Postgres, app Expo SDK 58 (Expo Go et web),
  TanStack Query, Socket.IO, notifications Expo Push.
- Région Souss-Massa : le rectangle `SOUSS_MASSA_BOUNDS` puis la région réelle d'OpenStreetMap
  (`GeoService.reverse`), comme pour la publication d'une demande (`requests.service.ts`).
- Prix minimum : `computeMinPrice` (`packages/shared/src/pricing.ts`), réglages de l'admin.
- Itinéraires : OSRM public, fait pour un usage léger. `RoutingService.fromOneToMany` sait déjà
  calculer les distances vers plusieurs destinations en un seul appel (service « table »).
- Fichiers envoyés : `UPLOAD_ROOT`, noms aléatoires, extension tirée du type d'image (voir
  `license-uploads.ts`). `sharp` est déjà installé dans l'API.
- Interface en français, composants et jetons existants (`components/ui`, `theme/tokens`), police
  Uber Move, icônes Ionicons.
- Photos de Wikimedia Commons : licences CC BY / CC BY-SA, qui demandent de créditer l'auteur et
  la licence.

## Approches envisagées

Le stockage des lieux a été tranché avec Abdelouahed : **en base, gérés par l'admin dans l'app**
(plutôt qu'une liste écrite dans le code comme `SOUSS_PLACES`, qui obligerait à republier l'app
pour changer une note ou une photo).

Pour l'excursion, trois façons de la représenter :

1. **Une seule course avec quelques champs de plus — choisie.** La demande porte un type de trajet
   (`ONE_WAY` ou `ROUND_TRIP`), une heure de retour, et deux horodatages : arrivée sur place et
   départ du retour. Le statut reste `IN_PROGRESS` pendant toute l'excursion ; l'étape (aller,
   sur place, retour) se déduit des horodatages. Offres, choix du conducteur, expiration,
   commission et confirmation ne changent pas.
2. **De nouveaux statuts** (`AT_SPOT`, `RETURNING`). Plus explicite, mais chaque endroit qui
   traite les statuts devrait les connaître : pastilles, libellés, filtres, expiration,
   `CLOSED_STATUSES`, transitions de l'API et de l'app. Beaucoup de risque pour le même résultat.
3. **Deux courses liées** (aller et retour) réservées au même conducteur. Chaque moitié réutilise le
   parcours actuel, mais offres, prix, annulation et commission portent alors sur deux lignes à
   garder synchronisées : c'est là que naîtraient les bugs.

Pour l'aller-retour lui-même, Abdelouahed a choisi l'excursion avec un seul conducteur plutôt que
deux courses indépendantes, à cause du risque de rester bloqué sur place.

Pendant l'excursion, il a choisi d'**interdire les autres courses** au conducteur, plutôt que de
les autoriser pendant l'attente si elles finissent avant le retour : le retour est garanti, le
partage de position reste celui d'aujourd'hui, et le conducteur fait payer l'attente par ses
contre-offres. Si les conducteurs refusent les longues excursions en pratique, on pourra assouplir.

Pour l'affluence, il a choisi la note écrite par lieu, plutôt que le comptage des demandes ou des
données en direct (Google n'offre pas d'accès public à ses « heures d'affluence »).

Pour la liste, il a choisi le **fil de photos** (grande photo avec le nom du lieu dessus, environ
deux lieux par écran) plutôt que la liste compacte.

## Conception

### Parcours du client

1. Il ouvre l'onglet **Découvrir** (entre « Demander » et « Mes demandes », icône `compass`).
2. L'app demande sa position (la permission n'est demandée qu'ici, comme ailleurs dans l'app).
   L'en-tête affiche « Depuis Talborjt, Agadir » (adresse obtenue par `/geo/reverse`). S'il refuse,
   ou si sa position est hors du Souss-Massa (un touriste encore à Marrakech), les distances partent
   du centre d'Agadir et l'en-tête l'indique : « Depuis Agadir (centre) ».
   Un appui sur cette ligne ouvre la recherche de lieu (`PlaceField`) pour choisir un autre point
   de départ.
3. Il choisit « Populaires » ou « Près de moi » et fait défiler les lieux.
4. Il touche un lieu : la page du lieu s'ouvre.
5. Il choisit aller simple ou aller-retour (aller-retour présélectionné) et touche **Y aller**.
6. L'onglet Demander s'ouvre avec : le départ (le point exact renvoyé par l'API dans `origin`, pour
   que le prix minimum soit le même), la destination
   (le lieu), le type de trajet. Il règle l'heure de départ, l'heure de retour s'il y a lieu, le
   prix et le message, puis publie, comme aujourd'hui.

La suite (offres, choix du conducteur, messagerie, suivi en direct, confirmation, note) ne change
pas, sauf l'étape « sur place » décrite plus bas.

### Fil Découvrir

```
 Découvrir le Souss
 (navigate) Depuis Talborjt, Agadir
 [ Populaires | Près de moi ]
 ┌─────────────────────────────┐
 │  photo du lieu              │
 │                             │
 │  Paradise Valley            │
 │  Aourir, Agadir Ida-Outanane│
 └─────────────────────────────┘
  37 km, 50 min de route   dès 36 MAD
```

- Photo de couverture (la première photo du lieu), coins arrondis `radius.lg`, dégradé indigo en
  bas, nom du lieu en grand (Uber Move Bold, blanc) et ville sous le nom.
- Sous la photo : « 37 km, 50 min de route » à gauche, « dès 36 MAD » à droite (style `Price`).
- « dès » = prix minimum en **voiture**, **aller simple**, depuis le point de départ affiché.
- « Populaires » : ordre `rank` de l'admin. « Près de moi » : distance routière croissante.
- Seuls les lieux publiés apparaissent.
- Tirer vers le bas recharge la liste (`Screen` avec `onRefresh`).
- Sans connexion ou si l'API échoue : message d'erreur avec « Réessayer ».
- Si OSRM ne répond pas, les distances viennent de l'estimation (`estimateRoadKm`) et la carte
  l'indique (« environ 37 km »), comme le fait déjà l'écran Demander.

Les maquettes validées sont dans `.superpowers/brainstorm/` (fichier `discover-layout-v3.html`,
option A et page du lieu).

### Page d'un lieu

```
 ┌─────────────────────────────┐
 │ ‹            photo 1/5      │   photos à faire glisser
 └─────────────────────────────┘
 Paradise Valley
 Aourir, Agadir Ida-Outanane
 (car-outline)     37 km de vous, environ 50 min de route
 (people-outline)  Beaucoup de monde les week-ends d'été. Calme en semaine le matin.
 Des bassins d'eau naturels entre les palmiers…
 Photo : <auteur>, CC BY-SA 4.0, Wikimedia Commons
 ─────────────────────────────
 [ Aller simple | Aller-retour ]
 72 MAD                    [ Y aller ]
 minimum, aller et retour
```

- Photos en plein écran en haut, à faire glisser, compteur « 1 / 5 », bouton retour.
- Crédit de la photo affichée, en petit, sous la description (ou sur la photo).
- Faits sous forme de phrases avec une icône Ionicons : distance et durée, puis note d'affluence.
- Barre fixe en bas : contrôle `Segmented` aller simple / aller-retour, prix minimum de l'option
  choisie, bouton principal safran « Y aller ».

### Demande aller-retour (écran Demander)

- Sous la destination, un contrôle `Segmented` : « Aller simple » / « Aller-retour ».
- En aller-retour, un champ **Retour** apparaît sous le départ, avec le même sélecteur que
  `DepartureField`. C'est l'heure à laquelle le conducteur **reprend le client sur le lieu** (pas
  l'heure d'arrivée chez lui). Valeur par défaut : arrivée estimée + 3 h, arrondie au quart d'heure
  et ramenée à la plage permise. Sous le champ : « 7 h sur place » (retour − arrivée estimée).
  Si le client change l'heure de départ, l'heure de retour garde le même temps sur place.
- Prix minimum : `computeMinPrice(distance aller × 2)`. Le texte sous le prix le dit :
  « 74 km aller et retour : 4,8 L de carburant… ». L'attente n'a pas de prix imposé ; le texte
  rappelle « Le conducteur vous attend ou revient vous chercher : proposer plus l'aide à accepter. »
- Si le client change la destination après être venu de Découvrir, le type de trajet reste celui
  qu'il a choisi.

### Parcours du conducteur

- **Fil des demandes** : une excursion affiche « Aller-retour, retour à 16:00 (7 h sur place) »
  sous le trajet ; le temps sur place est calculé depuis l'arrivée estimée. Le prix affiché est le
  prix total. Accepter, proposer plus ou refuser : rien ne change, y compris le contrôle du solde
  (commission sur le prix proposé), sauf la règle de non-chevauchement plus bas.
- **Pendant l'excursion** (`IN_PROGRESS`), l'écran de la course montre l'étape en cours :

| Étape | Condition | Bouton principal | Le client voit |
|---|---|---|---|
| Aller | `arrivedAt` vide | « Arrivé sur place » | position du conducteur, cible : le lieu |
| Sur place | `arrivedAt` rempli, `returnStartedAt` vide | « Repartir avec le client » | « Retour prévu à 16:00 » ; la position du conducteur n'apparaît qu'à partir de 30 min avant l'heure du retour, cible : le lieu |
| Retour | `returnStartedAt` rempli | « Terminer la course » | position du conducteur, cible : le point de départ |

- « Repartir avec le client » est possible à tout moment de l'étape sur place (le client peut
  vouloir rentrer plus tôt ; ils se mettent d'accord par la messagerie ou par téléphone).
- Pendant l'étape sur place, un lien discret « Le client ne rentre pas avec vous ? Terminer ici »
  termine la course, après confirmation. Le prix reste celui convenu.
- **Rappels**, chacun envoyé une seule fois et seulement si le retour n'a pas commencé :
  - au conducteur, 45 min avant l'heure du retour : « Retour de Salma à Paradise Valley à 16:00 » ;
  - au client, 30 min avant : « Votre conducteur revient vous chercher à 16:00. »
  Chaque rappel part par trois voies : un événement Socket.IO, affiché par un bandeau dans l'app
  (le `MessageBanner` actuel, étendu à ce type), une notification push, et l'écran de la course.
  Un appui sur le bandeau ou la notification ouvre la course. Attention : aujourd'hui le push
  n'arrive pas dans Expo Go ni sur le web, faute de `projectId` EAS dans `app.json` ; le bandeau
  fonctionne dès que l'app est ouverte, et le push fonctionnera dès que le projet EAS sera configuré
  (hors de ce chantier).
- **Pas d'autre course pendant l'excursion** (voir la règle plus bas). Pendant une excursion en
  cours, le fil des demandes affiche en haut « Excursion en cours jusqu'à 17:00 : les demandes
  reprennent après. » et masque les demandes qui chevauchent l'excursion. Le conducteur reste libre
  d'aller où il veut pendant l'attente, hors de l'app.
- Une course aller simple garde exactement le parcours actuel (pas de bouton « Arrivé sur place »).

### Administration des lieux

Nouvel onglet admin **Lieux** (icône `images`), après « Tarifs ».

- **Liste** : les lieux dans l'ordre « Populaires », avec la photo de couverture, le nom, la ville,
  un interrupteur « Publié », et des flèches haut / bas pour changer l'ordre. Un bouton
  « Ajouter un lieu ».
- **Fiche d'un lieu** (création et modification) :
  - nom (2 à 60 caractères), ville (2 à 60), province (liste des provinces du Souss-Massa) ;
  - position : choisie sur la carte ou par recherche, avec le composant de lieu existant ;
  - note d'affluence (10 à 160 caractères), description (20 à 600 caractères) ;
  - photos : ajouter (appareil photo ou galerie, converties en JPEG comme celles du permis),
    retirer, changer l'ordre (la première est la couverture), crédit de chaque photo (facultatif
    pour une photo prise par SoussDrive, obligatoire pour une photo d'un tiers : à l'admin de le
    remplir) ;
  - « Supprimer le lieu », avec confirmation. Masquer suffit dans la plupart des cas.
- Un lieu ne peut être publié que s'il a au moins une photo.
- Un lieu hors de la région est refusé à l'enregistrement, avec `OUT_OF_REGION_MESSAGE`.

### Données (Prisma)

```prisma
enum TripType {
  ONE_WAY
  ROUND_TRIP
}

model Spot {
  id          String      @id @default(uuid()) @db.Uuid
  name        String
  city        String
  province    String
  lat         Float
  lng         Float
  crowdNote   String
  description String
  /// Ordre « Populaires » : 1 = premier.
  rank        Int
  published   Boolean     @default(false)
  createdAt   DateTime    @default(now())
  updatedAt   DateTime    @updatedAt
  photos      SpotPhoto[]

  @@index([published, rank])
}

model SpotPhoto {
  id        String   @id @default(uuid()) @db.Uuid
  spotId    String   @db.Uuid
  /// Nom de base des fichiers dans UPLOAD_ROOT/spots (une taille 1600 px et une taille 800 px).
  file      String
  position  Int
  /// Crédit affiché sous la photo, par exemple « Photo : X, CC BY-SA 4.0, Wikimedia Commons ».
  credit    String?
  createdAt DateTime @default(now())
  spot      Spot     @relation(fields: [spotId], references: [id], onDelete: Cascade)

  @@index([spotId, position])
}
```

Ajouts au modèle `RideRequest` :

```prisma
  tripType        TripType  @default(ONE_WAY)
  /// Heure de retour prévue (aller-retour uniquement).
  returnAt        DateTime?
  /// Le conducteur est arrivé sur le lieu (aller-retour uniquement).
  arrivedAt       DateTime?
  /// Le conducteur est reparti avec le client (aller-retour uniquement).
  returnStartedAt DateTime?
  /// Durée d'un trajet simple en minutes (OSRM, ou estimation), enregistrée à la publication.
  /// Sert à la fenêtre de retour et aux plages d'occupation du conducteur.
  durationMin     Int?
  /// Rappels du retour envoyés au conducteur et au client.
  driverReminderSentAt DateTime?
  clientReminderSentAt DateTime?
```

`distanceKm` reste la distance d'un trajet simple (départ → destination). Le prix minimum stocké
(`minPriceMad`) est celui du type de trajet choisi.

### Règles (`packages/shared`)

- `TRIP_LEGS = { ONE_WAY: 1, ROUND_TRIP: 2 }` ; prix minimum = `computeMinPrice(distanceKm ×
  TRIP_LEGS[tripType], vehicleType, settings)`.
- Heure de retour (aller-retour uniquement, obligatoire) = heure de reprise du client sur le lieu.
  Au plus tôt : départ + durée du trajet (OSRM, ou estimation à 50 km/h si OSRM ne répond pas)
  + **30 min** sur place. Au plus tard : départ + **14 h**. Constantes
  `RETURN_MIN_ON_SITE_MIN = 30`, `RETURN_MAX_AFTER_MIN = 14 * 60`, fonction
  `returnWindow(departureAt, durationMin)` → `{ earliest, latest }`. L'API vérifie avec sa propre
  durée, jamais celle envoyée par l'app.
- En aller simple, `returnAt` doit être absent.
- `excursionStep(ride)` → `'outbound' | 'atSpot' | 'return'` (ou `null` hors excursion en cours),
  utilisée par l'API et l'app.
- `RETURN_LOCATION_VISIBLE_BEFORE_MIN = 30` : pendant l'étape sur place, la position du conducteur
  n'est envoyée au client qu'à partir de `returnAt - 30 min`.
- `DRIVER_REMINDER_BEFORE_MIN = 45`, `CLIENT_REMINDER_BEFORE_MIN = 30`. Les rappels sont envoyés
  par la boucle de `expiry.service.ts` (qui tourne déjà à intervalle régulier).
- Transitions (toutes conditionnelles, dans une transaction, comme `transition()` aujourd'hui) :
  - `arrive` : conducteur de la course, `ROUND_TRIP`, `IN_PROGRESS`, `arrivedAt` vide.
  - `return` : conducteur de la course, `ROUND_TRIP`, `IN_PROGRESS`, `arrivedAt` rempli,
    `returnStartedAt` vide.
  - `complete` : inchangé (`IN_PROGRESS`), donc possible à toutes les étapes côté API ; c'est l'app
    qui ne propose « Terminer » qu'au retour, ou via le lien « Terminer ici » sur place.
- Expiration et confirmation automatique : inchangées. Une excursion en cours n'expire pas.
- **Plage d'occupation** d'une course : de `departureAt - START_EARLY_MIN` (le conducteur peut
  démarrer 1 h avant) à la fin estimée. Fin estimée d'un aller simple : `departureAt + durationMin`.
  Fin estimée d'une excursion : `returnAt + durationMin`. Pour les anciennes demandes sans
  `durationMin`, estimation à 50 km/h depuis `distanceKm`. Fonction partagée `busyWindow(ride)`.
- **Pas de chevauchement avec une excursion** : un conducteur ne peut pas avoir, en `MATCHED` ou
  `IN_PROGRESS`, deux courses dont les plages se chevauchent si l'une des deux est une excursion.
  Deux allers simples qui se chevauchent restent permis, comme aujourd'hui. Contrôlé :
  - à l'offre (`offers.submit`) : « Vous avez une excursion de 09:00 à 17:00 : vous ne pouvez pas
    prendre de course pendant ce temps. » (et l'inverse pour une offre sur une excursion) ;
  - à l'acceptation par le client (`offers.accept`), dans la transaction, car le conducteur a pu
    s'engager ailleurs entre-temps : « Ce conducteur n'est plus disponible à cette heure-là.
    Choisissez une autre offre. » ;
  - au démarrage (`lifecycle.start`) : refus si le conducteur a une autre excursion `IN_PROGRESS`.
  - Une excursion terminée plus tôt que prévu (`COMPLETED`) libère aussitôt le conducteur.
- Fil conducteur : les demandes qui chevauchent une excursion du conducteur (`MATCHED` ou
  `IN_PROGRESS`) n'y apparaissent pas.
- Cible de la position du conducteur (`DriverLocationDto.target`) : `pickup` (vers le client,
  avant le départ), `destination` (vers le lieu, à l'aller), `returnPickup` (vers le lieu, sur
  place), `home` (vers le point de départ, au retour).
- Lieux : prix « dès » = `computeMinPrice(distance, 'CAR', settings)` ; prix aller-retour =
  `computeMinPrice(distance × 2, 'CAR', settings)`.

### API

Client et conducteur (connectés) :

- `GET /spots?lat=&lng=&sort=popular|near` → lieux publiés : `id`, `name`, `city`, `province`,
  `coverUrl`, `distanceKm`, `durationMin`, `distanceSource`, `oneWayMinMad`, et l'origine utilisée
  (`origin: { lat, lng, isDefault }`). Sans `lat`/`lng` : depuis le centre d'Agadir. Une seule
  requête OSRM « table » (`fromOneToMany`) ; résultat gardé en mémoire 10 min par position arrondie
  à 0,001° (environ 100 m) et par version de la liste des lieux. `origin` renvoie le point arrondi
  réellement utilisé : l'app le passe tel quel à l'écran Demander, qui obtient donc le même prix
  minimum. Position hors région (rectangle) : calcul depuis le centre d'Agadir, `isDefault: true`.
- `GET /spots/:id?lat=&lng=` → le lieu publié avec `photos: [{ url, credit }]`, `crowdNote`,
  `description`, `distanceKm`, `durationMin`, `distanceSource`, `oneWayMinMad`, `roundTripMinMad`.
  404 si le lieu est masqué ou n'existe pas.
- `GET /spots/photos/:file` → **public** (`@Public()`), images JPEG, `Cache-Control: public,
  max-age=604800, immutable` (les noms sont aléatoires et ne changent jamais). Le nom est vérifié
  (format attendu, pas de chemin) avant lecture.
- `POST /pricing/quote` : accepte `tripType` (par défaut `ONE_WAY`) ; la réponse ajoute `tripType`,
  `totalKm` et `durationMin` (trajet simple, pour la fenêtre de retour), et `minPriceMad` couvre
  l'aller-retour.
- `POST /requests` : accepte `tripType` et `returnAt`, applique les règles de retour ; le prix
  minimum est recalculé avec le type de trajet.
- `POST /requests/:id/offers` et `POST /offers/:id/accept` : refus 409 en cas de chevauchement
  avec une excursion (messages ci-dessus). `GET /requests/feed` : demandes chevauchantes retirées.
- `POST /requests/:id/arrive` et `POST /requests/:id/return` (conducteur), qui envoient
  `REQUEST_UPDATED` aux deux participants comme les transitions actuelles.
- `RideRequestDto` ajoute `tripType`, `returnAt`, `arrivedAt`, `returnStartedAt`.

Admin (`@Roles('ADMIN')`, dans `admin.controller.ts` ou un contrôleur `admin/spots` séparé) :

- `GET /admin/spots` (tous, publiés ou non), `POST /admin/spots`, `PATCH /admin/spots/:id`,
  `DELETE /admin/spots/:id` (supprime aussi les fichiers).
- `PUT /admin/spots/order` (liste ordonnée des identifiants → `rank`).
- `POST /admin/spots/:id/photos` (un fichier, champ `photo`, plus `credit`), `PATCH
  /admin/spots/:id/photos/:photoId` (crédit), `DELETE /admin/spots/:id/photos/:photoId`,
  `PUT /admin/spots/:id/photos/order`.
- Création et modification de la position : contrôle de région (rectangle puis `GeoService.reverse`).
- Passer `published` à `true` sans photo : 400 « Ajoutez au moins une photo avant de publier ce
  lieu. ». Retirer la dernière photo d'un lieu publié le masque.

### Photos

- À l'envoi : JPEG, PNG ou WEBP, 10 Mo au plus. `sharp` fait pivoter selon l'EXIF, supprime toutes
  les métadonnées (dont le GPS), et enregistre deux JPEG (qualité 80) : 1600 px et 800 px sur le
  plus grand côté, dans `UPLOAD_ROOT/spots`, sous un nom aléatoire. Le fichier d'origine n'est pas
  gardé.
- Le fil utilise la taille 800 px, la page du lieu la taille 1600 px.
- Contrairement au permis et aux médias de la messagerie, ces photos sont publiques.

### Écrans

- `app/client/_layout.tsx` : onglet `discover` (« Découvrir », icône `compass`) entre `index` et
  `requests`.
- `app/client/discover.tsx` : le fil.
- `app/spot/[id].tsx` : la page d'un lieu (hors des onglets, comme `request/[id]`).
- `app/client/index.tsx` : contrôle aller simple / aller-retour, champ Retour, lecture des
  paramètres envoyés par « Y aller » (départ, destination, type de trajet), une seule fois à
  l'arrivée sur l'écran.
- `app/request/[id].tsx` : étapes de l'excursion côté conducteur et côté client (texte d'étape,
  boutons, heure de retour).
- `app/driver/index.tsx` : mention aller-retour et heure de retour sur les demandes du fil, et
  bandeau « Excursion en cours jusqu'à… » pendant une excursion.
- `app/driver/_layout.tsx` : le partage de position choisit la course `IN_PROGRESS` d'abord, sinon
  la course `MATCHED` au départ le plus proche (aujourd'hui, c'est la première de la liste, triée
  du départ le plus lointain au plus proche, ce qui peut viser la mauvaise course).
- `app/admin/_layout.tsx` : onglet `spots` (« Lieux »). `app/admin/spots.tsx` (liste) et
  `app/admin/spot/[id].tsx` (fiche, `id = new` pour la création).
- Composants existants : `Screen`, `Segmented`, `Button`, `Price`, `PlaceField`, `DepartureField`,
  `RoleTabs`, `expo-image` pour les photos. Copie des maquettes : voir le fichier cité plus haut.

### Lieux de démonstration

Proposition de 20 lieux, tous dans le Souss-Massa (à valider, et à vérifier un par un avec le
contrôle de région au moment du seed) :

| Province | Lieux |
|---|---|
| Agadir Ida-Outanane | Paradise Valley, Taghazout, Imsouane, Cap Ghir, Agadir Oufella, cascades d'Imouzzer, plage de Tamraght, empreintes de dinosaures d'Anza |
| Chtouka-Aït Baha | Parc national Souss-Massa (embouchure de l'oued Massa), plage de Tifnit, kasbah de Tizourgane |
| Tiznit | Tafraout, vallée des Ameln, pierres peintes de Tafraout, gorges d'Aït Mansour, Aglou Plage, médina de Tiznit |
| Taroudant | remparts de Taroudant, Tiout, Taliouine |

Legzira, Sidi Ifni et Mirleft ne sont pas dans la liste : ils sont dans la province de Sidi Ifni,
région Guelmim-Oued Noun, et le contrôle de région les refuserait.

### Migration et données de démonstration

- Une migration Prisma : enum `TripType`, tables `Spot` et `SpotPhoto`, colonnes de `RideRequest`.
  Les demandes existantes deviennent `ONE_WAY`.
- Le seed crée les lieux (textes, position, rang), non publiés.
- Un script `pnpm --filter api spots:photos` (sur le modèle de `models:download`) télécharge, pour
  chaque lieu, une à cinq photos depuis Wikimedia Commons, lit l'auteur et la licence dans les
  métadonnées de Commons pour remplir `credit`, passe chaque photo par le même traitement que
  l'envoi admin, puis publie les lieux qui ont au moins une photo. La liste des fichiers Commons
  est écrite dans le script. Sans connexion, le script s'arrête avec un message clair et les lieux
  restent masqués.
- README : section « Découvrir le Souss », ligne dans le tableau des commandes pour
  `spots:photos`, mise à jour du diagramme d'états (étapes de l'excursion dans `IN_PROGRESS`).

### Tests

- `packages/shared` : prix minimum aller-retour (deux fois la distance, prix plancher), fenêtre de
  retour (arrivée estimée + 30 min, départ + 14 h), `excursionStep`, visibilité de la position
  pendant l'étape sur place.
- API, e2e excursion : publier un aller-retour, offre, acceptation, démarrage, arrivée, retour,
  fin, confirmation, commission sur le prix final. Refus : retour absent, trop tôt, trop tard,
  `returnAt` sur un aller simple, `arrive` sur un aller simple, `return` avant `arrive`, deuxième
  `arrive`, conducteur qui n'est pas celui de la course.
- API, e2e occupation : offre refusée sur une course qui chevauche une excursion acceptée (et
  l'inverse), acceptation refusée si le conducteur s'est engagé entre-temps, démarrage refusé
  pendant une autre excursion en cours, offre de nouveau possible une fois l'excursion terminée,
  deux allers simples qui se chevauchent toujours permis, demandes chevauchantes absentes du fil.
- `packages/shared` : `busyWindow` (aller simple, excursion, ancienne demande sans durée).
- API, e2e position : pendant l'étape sur place, `driverLocation` est `null` pour le client avant
  `returnAt - 30 min`, présente après.
- API, rappels : conducteur à 45 min et client à 30 min, envoyés une fois si le retour n'a pas
  commencé, pas envoyés sinon ; événement Socket.IO émis.
- API, e2e lieux : liste triée par rang et par distance, position hors région → depuis Agadir, lieux masqués absents, 404 sur un lieu
  masqué, rôles (un client ne peut rien modifier), refus hors région, publication sans photo
  refusée, envoi d'une photo (deux tailles créées, plus aucune donnée EXIF), route de photo publique
  et refus d'un nom de fichier invalide.
- App : vérification manuelle sur le web et dans Expo Go (fil, page du lieu, « Y aller », demande
  aller-retour, étapes conducteur, onglet admin Lieux).

## Laissé au développeur

- Le découpage des modules NestJS (module `spots` séparé, conseillé).
- Les messages d'erreur exacts, dans le ton de l'app.
- L'animation des photos (défilement natif suffit) et le détail du sélecteur d'heure de retour.
- La façon de passer les paramètres de « Y aller » à l'onglet Demander (paramètres de route
  `expo-router`, ou état partagé).
- Les textes des 20 lieux (affluence et description), à écrire à partir de sources fiables et à
  faire relire.

## Choix faits par Claude, à vérifier

- Onglet Découvrir placé entre Demander et Mes demandes, icône `compass`.
- Sans position, ou position hors région : distances depuis le centre d'Agadir, et possibilité de
  choisir un autre départ.
- Positions arrondies à 100 m pour le cache des distances ; « Y aller » transmet ce point à Demander.
- Prix « dès » en voiture et en aller simple ; aller-retour présélectionné sur la page du lieu.
- Heure de retour = reprise du client sur le lieu ; au plus tôt arrivée estimée + 30 min, au plus
  tard départ + 14 h ; défaut à arrivée estimée + 3 h.
- Position du conducteur cachée au client pendant l'attente, jusqu'à 30 min avant le retour.
- Rappels au conducteur (45 min avant) et au client (30 min avant), par bandeau dans l'app et par
  push ; configurer EAS pour que le push arrive reste hors de ce chantier.
- Lien « Terminer ici » pendant l'attente, si le client ne rentre pas.
- Plage d'occupation d'une excursion : de 1 h avant le départ jusqu'au retour + durée du trajet ;
  les demandes qui la chevauchent sont masquées du fil du conducteur.
- Partage de position du conducteur : course en cours d'abord, sinon la prochaine course acceptée.
- Photos Wikimedia Commons créditées, deux tailles, métadonnées supprimées ; photos publiques.
- Liste des 20 lieux proposés ci-dessus (Mirleft retiré : il est dans la province de Sidi Ifni).
