# SoussDrive

Application mobile de covoiturage pour la région **Souss-Massa**, réalisée dans le cadre d'un projet à l'ENSIASD Taroudant.

Le passager publie son trajet et **fixe son prix**, sans descendre sous un minimum calculé à partir du prix du carburant. Les conducteurs acceptent ce prix, proposent plus ou refusent ; le passager choisit son conducteur. La course se paie en espèces, et la commission de SoussDrive est prélevée sur le **solde prépayé** du conducteur. Avant de travailler, chaque conducteur fait vérifier son **permis** : recto, verso et selfie, comparés par un moteur de reconnaissance du visage (OpenCV).

L'app ne fonctionne que dans le Souss-Massa : recherche de lieux, carte et publication des demandes y sont limitées, et le serveur refuse toute demande hors de la région.

| | |
|---|---|
| **Rôles** | passager (client), conducteur, administrateur |
| **App** | React Native + Expo SDK 58 (iOS, Android, web) |
| **API** | NestJS 12 + PostgreSQL 17 (Prisma 7), temps réel avec Socket.IO |
| **Démarrage rapide** | `pnpm install` → `pnpm db:up` → `pnpm api` + `pnpm mobile` ([détails](#démarrer-en-local)) |

## Sommaire

- [Aperçu](#aperçu)
- [Fonctionnalités](#fonctionnalités)
- [Architecture](#architecture)
- [Parcours d'une course](#parcours-dune-course)
- [Démarrer en local](#démarrer-en-local)
- [Essayer l'app sur un téléphone](#essayer-lapp-sur-un-téléphone)
- [Comptes de démonstration](#comptes-de-démonstration)
- [Vérification du permis et du visage](#vérification-du-permis-et-du-visage)
- [Solde prépayé et commission](#solde-prépayé-et-commission)
- [Prix minimum](#prix-minimum)
- [Découvrir le Souss](#découvrir-le-souss)
- [Modèle de données](#modèle-de-données)
- [Diagrammes de conception](#diagrammes-de-conception)
- [Commandes utiles](#commandes-utiles)
- [Tests](#tests)
- [Dépannage](#dépannage)
- [Stack technique et structure](#stack-technique-et-structure)
- [Notes pour les développeurs](#notes-pour-les-développeurs)
- [Correspondance avec le cahier des charges](#correspondance-avec-le-cahier-des-charges)
- [Pas encore fait](#pas-encore-fait)

## Aperçu

Captures de l'app en version web (390 × 844), avec les données de démonstration.

**Passager**

| Bienvenue | Connexion | Demander | Découvrir | Page d'un lieu |
|---|---|---|---|---|
| <img src="docs/screenshots/01-bienvenue.png" width="170" alt="Écran de bienvenue"> | <img src="docs/screenshots/02-connexion.png" width="170" alt="Connexion avec connexion rapide de développement"> | <img src="docs/screenshots/03-client-demander.png" width="170" alt="Demander une course"> | <img src="docs/screenshots/04-client-decouvrir.png" width="170" alt="Onglet Découvrir le Souss"> | <img src="docs/screenshots/05-lieu.png" width="170" alt="Page d'un lieu, aller simple ou aller-retour"> |

**Conducteur**

| Demandes | Profil et solde |
|---|---|
| <img src="docs/screenshots/06-conducteur-demandes.png" width="170" alt="Fil des demandes ouvertes"> | <img src="docs/screenshots/07-conducteur-profil.png" width="170" alt="Profil, permis vérifié et solde prépayé"> |

**Administrateur**

| Tableau de bord | Tarifs | Lieux |
|---|---|---|
| <img src="docs/screenshots/08-admin-tableau.png" width="170" alt="Tableau de bord"> | <img src="docs/screenshots/09-admin-tarifs.png" width="170" alt="Tarifs"> | <img src="docs/screenshots/10-admin-lieux.png" width="170" alt="Gestion des lieux"> |

## Fonctionnalités

**Passager**
- Choix du départ et de l'arrivée sur la carte ou par adresse, avec l'itinéraire réel et sa distance.
- Prix fixé avec un curseur au dirham près, jamais sous le minimum carburant ; jour et heure de départ au choix.
- Offres des conducteurs en temps réel, profil et notes de chacun, choix d'une offre. Une offre dont le conducteur est pris à cette heure-là est marquée « Conducteur indisponible » et ne peut pas être acceptée.
- Appel, SMS et messagerie (texte, photo, vidéo, position) avec le conducteur choisi.
- Position du conducteur en direct pendant la course ; « Confirmer le départ » une fois à bord (le début est validé des deux côtés), puis confirmation de l'arrivée et note du conducteur.
- Onglet **Découvrir** : une vingtaine de lieux du Souss-Massa, aller simple ou aller-retour (excursion) avec le même conducteur ([détails](#découvrir-le-souss)).

**Conducteur**
- Fil des demandes proches, avec la distance jusqu'au passager ; accepter, proposer plus ou refuser. Une offre en attente ne peut qu'augmenter, et deux modifications simultanées ne s'écrasent pas.
- **Mes propositions** (dans « Mes courses ») : l'historique de toutes ses offres, avec leur statut (en attente, acceptée, refusée…) et le trajet demandé.
- Démarrer puis terminer la course, noter le passager ; il voit quand le client a confirmé le départ.
- Vérification du permis depuis l'app : recto, verso et selfie, pris à l'appareil photo ou dans la galerie.
- Solde prépayé : recharge simulée, historique des mouvements, alerte quand le solde est bas.

**Administrateur**
- Statistiques, gestion des utilisateurs (activer ou désactiver un compte).
- Carte « Permis à vérifier » : les trois photos, l'indice de ressemblance du visage, puis validation ou refus avec un motif.
- Tarifs : prix du carburant, consommations, coefficient, commission.
- Soldes des conducteurs : liste, historique, crédit ou débit manuel avec un motif.
- Lieux : créer, modifier, ordonner, publier ou masquer les lieux de l'onglet Découvrir, avec leurs photos.

**Pour tous** : compte par numéro de téléphone et mot de passe (le numéro se modifie dans « Mon compte » ; il sert aussi d'identifiant de connexion), e-mail vérifiable par code, bandeau de notification à l'arrivée d'un message, notifications push (voir [Notes pour les développeurs](#notes-pour-les-développeurs)).

## Architecture

```mermaid
flowchart LR
    subgraph Phone["Téléphone (Expo Go) ou navigateur"]
        App["App Expo<br/>React Native · Expo Router<br/>TanStack Query"]
    end

    subgraph Server["Ordinateur / serveur"]
        API["API NestJS<br/>REST + Socket.IO"]
        Face["Moteur de visage<br/>OpenCV.js · YuNet + SFace"]
        Files[("uploads/<br/>permis, selfies, médias")]
        DB[("PostgreSQL 17<br/>Prisma")]
        Mail["Mailpit / SMTP"]
    end

    subgraph Web["Services en ligne"]
        OSM["OpenStreetMap<br/>tuiles de carte"]
        OSRM["OSRM<br/>itinéraires, distances"]
        Nom["Nominatim<br/>adresses"]
        Push["Expo Push"]
    end

    Shared["packages/shared<br/>prix, solde, schémas Zod"]

    App -- "HTTP (JWT)" --> API
    App <-- "temps réel" --> API
    App -- "carte Leaflet" --> OSM
    API --> DB
    API --> Files
    API --> Face
    API --> Mail
    API --> OSRM
    API --> Nom
    API --> Push
    Shared -.-> App
    Shared -.-> API
```

L'app ne parle qu'à l'API (et aux tuiles OpenStreetMap pour l'affichage de la carte). L'API recalcule toujours les prix et vérifie la région : les règles communes sont dans `packages/shared`, utilisé des deux côtés.

## Parcours d'une course

```mermaid
stateDiagram-v2
    direction LR
    [*] --> OPEN: le client publie<br/>(prix ≥ minimum carburant)
    OPEN --> MATCHED: le client accepte une offre
    MATCHED --> OPEN: le conducteur se désiste
    MATCHED --> IN_PROGRESS: « Démarrer la course »
    IN_PROGRESS --> COMPLETED: « Terminer la course »
    COMPLETED --> CONFIRMED: le client confirme l'arrivée<br/>(ou automatiquement après 24 h)
    OPEN --> CANCELLED: le client annule
    MATCHED --> CANCELLED: le client annule
    OPEN --> EXPIRED: 1 h après le départ prévu
    MATCHED --> EXPIRED: 6 h sans démarrage
    CONFIRMED --> [*]
    CANCELLED --> [*]
    EXPIRED --> [*]
```

Pendant une excursion, `IN_PROGRESS` couvre l'aller, l'attente sur place et le retour.

Le même parcours, vu par les participants :

```mermaid
sequenceDiagram
    autonumber
    actor C as Passager
    participant API as API SoussDrive
    actor D as Conducteur

    C->>API: POST /requests (trajet, heure, prix)
    API->>API: vérifie la région et le prix minimum
    API-->>D: nouvelle demande (temps réel)
    D->>API: POST /requests/:id/offers (accepte ou propose plus)
    API-->>C: nouvelle offre (temps réel)
    C->>API: POST /offers/:id/accept
    API-->>D: offre retenue · MATCHED
    Note over C,D: appel, SMS, messagerie (texte, photo, vidéo, position)
    D->>API: POST /requests/:id/start · IN_PROGRESS
    C->>API: POST /requests/:id/confirm-start (le client confirme le départ)
    loop pendant la course
        D->>API: POST /requests/:id/location
        API-->>C: position du conducteur
    end
    opt excursion (aller-retour)
        D->>API: POST /requests/:id/arrive (arrivé sur place)
        Note over C,D: attente : la position du conducteur est cachée au passager<br/>jusqu'à 30 min avant le retour
        API-->>D: rappel 45 min avant le retour (temps réel et push)
        API-->>C: rappel 30 min avant le retour (temps réel et push)
        D->>API: POST /requests/:id/return (départ du retour)
    end
    D->>API: POST /requests/:id/complete · COMPLETED
    C->>API: POST /requests/:id/confirm · CONFIRMED
    API->>API: commission prélevée sur le solde du conducteur
    C->>API: note le conducteur
    D->>API: note le passager
```

- Le conducteur peut démarrer au plus tôt 1 h avant l'heure de départ prévue. Le client confirme ensuite le début (`confirm-start`, enregistré dans `startConfirmedAt`) ; la confirmation est facultative et ne bloque pas la fin de la course.
- Une offre en attente ne peut qu'augmenter : le nouveau prix doit dépasser l'offre actuelle. Si le conducteur modifie son offre pendant que le client l'accepte, un seul des deux passe ; l'autre reçoit un conflit et recharge.
- `GET /offers/mine` renvoie l'historique des offres du conducteur, et `PATCH /users/me` accepte un nouveau numéro de téléphone (marocain, refusé s'il est déjà pris).
- Une demande sans conducteur expire 1 h après l'heure de départ ; une course acceptée mais jamais démarrée, 6 h après.
- Sans réponse du client, l'arrivée signalée par le conducteur est confirmée automatiquement au bout de 24 h.

## Démarrer en local

**Prérequis** : Node.js 22 ou plus, pnpm 10, Docker Desktop (lancé).

```powershell
pnpm install                                   # dépendances, package partagé, correctif Expo
pnpm db:up                                     # PostgreSQL (port 5433) + Mailpit (e-mails, port 8025)
Copy-Item apps/api/.env.example apps/api/.env  # puis changez les secrets JWT
pnpm --filter api exec prisma migrate deploy   # crée les tables
pnpm --filter api db:seed                      # comptes, demandes et lieux de démonstration
pnpm --filter api spots:photos                 # photos des lieux depuis Wikimedia Commons, puis publication
pnpm --filter api models:download              # modèles de visage OpenCV (39 Mo, une seule fois)
pnpm api                                       # API sur http://localhost:3000
pnpm mobile                                    # Expo : scannez le QR code avec Expo Go
```

`pnpm api` et `pnpm mobile` restent ouverts : lancez-les dans deux terminaux. Pour essayer l'app dans un navigateur : `pnpm --filter mobile exec expo start --web`.

### Après un `git pull`

```powershell
pnpm install                                   # nouvelles dépendances
pnpm --filter api exec prisma migrate deploy   # nouvelles migrations
pnpm --filter api models:download              # modèles manquants (ceux présents ne sont pas retéléchargés)
pnpm --filter mobile exec expo start -c        # Expo avec un cache vidé
```

Si de nouvelles variables apparaissent dans `apps/api/.env.example`, recopiez-les dans `apps/api/.env`. Relancer le seed est sans danger : il ne recrée que les comptes qui manquent, ne touche jamais un solde existant, et ne crée les lieux de démonstration que sur une base qui n'a encore aucun lieu (un lieu supprimé dans l'admin n'est donc pas recréé).

## Essayer l'app sur un téléphone

Installez **Expo Go** sur le téléphone (App Store ou Play Store).

### Sur le même Wi-Fi

Lancez `pnpm api` et `pnpm mobile`, puis scannez le QR code : avec l'appareil photo sur iPhone, depuis Expo Go sur Android. L'app trouve l'API toute seule, à l'adresse de l'ordinateur sur le port 3000.

- Le téléphone et l'ordinateur doivent être sur **le même réseau Wi-Fi** (pas en 4G).
- Si l'ordinateur **change de réseau Wi-Fi**, son adresse change : arrêtez Expo (Ctrl+C), relancez `pnpm mobile`, fermez complètement Expo Go et scannez le nouveau QR code.
- Pour imposer une autre adresse d'API, définissez `EXPO_PUBLIC_API_URL` dans `apps/mobile/.env`.

### Par Internet, avec des amis : `pnpm share`

Pour que d'autres personnes essaient l'app sur leur téléphone, où qu'elles soient, pendant que votre ordinateur la fait tourner :

```powershell
pnpm share
```

La commande lance la base et l'API si besoin, ouvre deux tunnels Cloudflare gratuits (l'un vers l'API, l'autre vers Expo), attend que leurs adresses soient connues sur Internet, puis démarre Expo. Après environ une minute, elle affiche un lien `exps://…trycloudflare.com` et un QR code : vos amis l'ouvrent dans Expo Go, en Wi-Fi ou en 4G. **Ctrl+C** ferme tout, et le lien cesse de marcher.

- Il faut [cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) (`winget install --id Cloudflare.cloudflared`). Aucun compte n'est nécessaire. Le script est pour Windows.
- Le lien change à chaque lancement : renvoyez le nouveau. Une adresse fixe demanderait un compte Cloudflare et un nom de domaine.
- Fermez d'abord tout autre Expo : le port 8081 doit être libre.
- L'ordinateur doit rester allumé, avec la fenêtre ouverte.
- **Sécurité** : pendant le partage, toute personne qui a le lien peut ouvrir l'app, y compris les comptes de démonstration et leur connexion rapide, **admin compris**, qui voit les photos de permis envoyées. Ne donnez le lien qu'à des personnes de confiance et arrêtez le partage après.

## Comptes de démonstration

En développement, l'écran de connexion propose une **connexion rapide** à chacun de ces comptes. Mot de passe commun : `soussdrive123` (défini dans `apps/api/prisma/seed.ts`, pour le développement uniquement).

| Rôle | Téléphone | Remarque |
|---|---|---|
| Admin | 06 00 00 00 01 | |
| Client | 06 00 00 00 02 | Salma |
| Client | 06 00 00 00 03 | Youssef |
| Conducteur | 06 00 00 00 10 | Hassan, voiture, permis vérifié, solde de 100 MAD |
| Conducteur | 06 00 00 00 11 | Brahim, moto, permis vérifié, solde de 5 MAD |
| Conducteur | 06 00 00 00 12 | Karim, permis non envoyé, solde de 0 MAD : pour essayer la vérification du permis |

Ces soldes valent pour une base neuve. Sur une base plus ancienne, la migration du solde prépayé transforme les commissions impayées en solde d'ouverture : un conducteur peut donc démarrer avec un solde négatif.

## Vérification du permis et du visage

Un conducteur ne peut pas répondre aux demandes tant que son permis n'est pas vérifié.

1. **Envoi** (écran « Vérifier mon permis ») : recto et verso du permis, puis un selfie. L'app réduit chaque photo à 1600 px et la convertit en JPEG.
2. **Contrôle immédiat** : le serveur cherche les visages. Un selfie sans visage, ou avec une deuxième personne presque aussi grande, est refusé tout de suite, avec un message sous l'étape 3. Un petit visage en arrière-plan (affiche, passant) est ignoré.
3. **Indice de ressemblance** : le serveur compare le visage du selfie à la photo du recto. L'indice s'affiche en pourcentage sur la carte de l'admin :

   | Indice | Ressemblance | Lecture |
   |---|---|---|
   | 61 % et plus | forte | probablement la même personne (similarité 0,363, le seuil recommandé par OpenCV) |
   | de 42 à 60 % | douteuse | à regarder de près (similarité de 0,25 à 0,363) |
   | moins de 42 % | faible | probablement une autre personne |

4. **Décision de l'admin** : il valide, ou refuse avec l'un des trois motifs (photo floue ou illisible, le visage ne correspond pas, permis non valable). Le conducteur voit le motif dans son profil et peut refaire la vérification.

```mermaid
flowchart TD
    A["Conducteur : recto, verso, selfie"] --> B{"Visage trouvé<br/>sur le selfie ?"}
    B -- "non, ou deux personnes" --> R1["Refus immédiat<br/>message sous l'étape 3"]
    B -- oui --> C["Comparaison selfie ↔ recto<br/>(YuNet + SFace)"]
    C --> P["Statut PENDING<br/>indice de ressemblance enregistré"]
    P --> Adm{"Décision de l'admin"}
    Adm -- valide --> OK["APPROVED<br/>le conducteur peut faire des offres"]
    Adm -- refuse avec un motif --> KO["REJECTED<br/>le conducteur peut renvoyer"]
    KO --> A
```

**Comment ça marche.** L'API utilise OpenCV.js (`@techstark/opencv-js`, installé par `pnpm install`, sans rien d'autre à installer) avec deux modèles : **YuNet** trouve les visages, **SFace** calcule une empreinte de chaque visage, puis les deux empreintes sont comparées. Les photos sont redressées (orientation EXIF) et réduites avec sharp ; les visages sont cherchés sur plusieurs tailles d'image, pour accepter aussi bien un selfie pris de près qu'une carte photographiée de loin. L'analyse rend la main au serveur entre ses étapes, qui continue de répondre pendant ce temps.

**Les modèles** viennent de huggingface.co/opencv. `pnpm --filter api models:download` vérifie leur empreinte SHA-256 et les range dans `apps/api/models/`, ignoré par git. Sans eux, l'API démarre quand même : les conducteurs peuvent envoyer leur permis, mais l'admin voit « Indice non calculé ».

**Confidentialité.** Les photos sont enregistrées sous des noms aléatoires dans `apps/api/uploads/`, hors du dossier public et ignoré par git ; seuls les administrateurs peuvent les afficher. L'empreinte du visage n'est jamais enregistrée : seul l'indice l'est.

**Comparer deux photos à la main**, pour régler les seuils sur de vraies photos (les vôtres, jamais commitées) :

```powershell
pnpm --filter api face:compare C:\chemin\selfie.jpg C:\chemin\recto.jpg
```

Le script affiche les visages trouvés sur chaque photo (taille, score), puis le résultat, la similarité et l'indice.

## Solde prépayé et commission

- La course se paie **en espèces** entre le passager et le conducteur.
- À la confirmation de l'arrivée, la commission (10 % par défaut) est prélevée sur le solde du conducteur.
- Un conducteur dont le solde ne couvre pas la commission ne peut pas faire d'offre ; sous 20 MAD, l'app lui conseille de recharger.
- La recharge est **simulée** (de 20 à 1000 MAD, mode démo : aucun argent n'est débité, aucune carte n'est saisie).
- L'administrateur peut créditer ou débiter un solde (jusqu'à 5000 MAD, avec un motif), par exemple pour de l'argent reçu à l'agence.

## Prix minimum

```
coût carburant = distance (km) × consommation (L/100 km) / 100 × prix du litre
prix minimum   = max(prix plancher, arrondi supérieur(coût carburant × coefficient conducteur))
```

Le passager choisit son prix avec un curseur, au dirham près, entre le minimum et le double du minimum (les boutons − / + permettent d'aller au-delà). La barre a trois zones : rouge clair (proche du minimum), orange (prix correct), vert (prix attractif).

Voiture : gasoil, 6,5 L/100 km. Moto : essence, 3 L/100 km. Coefficient : 1,3. Commission : 10 %. L'administrateur modifie toutes ces valeurs dans l'onglet **Tarifs**, car le prix du carburant change souvent au Maroc. Le serveur recalcule toujours le minimum : l'app se contente de l'afficher.

## Découvrir le Souss

L'onglet **Découvrir** du client propose une vingtaine de lieux du Souss-Massa difficiles à atteindre sans voiture (Paradise Valley, Taghazout, Imsouane, Tafraout…), pour les touristes et les étudiants qui sortent le week-end.

- **Liste** : un fil de photos, classé par « Populaires » (l'ordre choisi par l'admin) ou « Près de moi » (distance par la route). Chaque lieu affiche la distance depuis le client et le prix minimum d'un aller simple en voiture, calculé avec la même formule que l'écran Demander.
- **Page d'un lieu** : photos avec leur crédit, note d'affluence, description, et le choix **aller simple** ou **aller-retour** avec les deux prix minimum. « Y aller » ouvre l'écran Demander déjà rempli.
- **Excursion** : l'aller-retour est une seule course, avec un seul conducteur. Le conducteur signale son arrivée sur place, attend, puis repart avec le client ; le retour a lieu au plus tard 14 h après le départ, et le conducteur est rappelé avant l'heure du retour. Il ne peut pas prendre d'autre course pendant l'excursion. Une seule commission est prélevée, sur le prix final.
- **Onglet admin Lieux** : créer, modifier, ordonner, publier ou masquer les lieux, ajouter ou retirer des photos, sans publier de nouvelle version de l'app. Un lieu ne s'enregistre que dans la région Souss-Massa.

**Lieux et photos de démonstration.** `pnpm --filter api db:seed` crée les 20 lieux, masqués, sur une base qui n'a encore aucun lieu ; relancé ensuite, il ne recrée pas un lieu supprimé dans l'admin. `pnpm --filter api spots:photos` télécharge leurs photos depuis **Wikimedia Commons** (licences CC BY, CC BY-SA ou domaine public), les réduit à 1600 px et 800 px sans métadonnées, puis publie chaque lieu qui reçoit ainsi ses premières photos. Un lieu qui a déjà des photos n'est pas touché : masqué dans l'admin, il le reste. L'auteur et la licence de chaque photo sont lus sur Commons et affichés sous la photo dans l'app. Les photos sont rangées dans `apps/api/uploads/spots/`, ignoré par git. Sans connexion, le script s'arrête avec un message et les lieux encore sans photo restent masqués : relancez-le plus tard. Les notes d'affluence de démonstration sont des tendances générales (week-ends, été, vacances), pas des mesures : l'admin peut les modifier.

## Modèle de données

Généré à partir de `apps/api/prisma/schema.prisma` (champs principaux seulement).

```mermaid
erDiagram
    User ||--o| DriverProfile : "conducteur"
    User ||--o{ RideRequest : "publie (client)"
    User |o--o{ RideRequest : "conduit"
    RideRequest ||--o{ Offer : "reçoit"
    User ||--o{ Offer : "propose"
    RideRequest |o--o| Offer : "offre retenue"
    RideRequest ||--o{ Message : "messagerie"
    RideRequest ||--o{ Review : "notes"
    RideRequest ||--o| Commission : "commission"
    DriverProfile ||--o{ WalletEntry : "mouvements"
    Commission |o--o| WalletEntry : "prélèvement"
    User ||--o{ PushToken : "appareils"
    RideRequest ||--o{ Dismissal : "refusée par"
    Spot ||--o{ SpotPhoto : "photos"

    User {
        uuid id PK
        string fullName
        string phone UK
        string email UK
        Role role "CLIENT, DRIVER, ADMIN"
        bool isActive
        float ratingAvg
    }
    DriverProfile {
        uuid userId PK
        VehicleType vehicleType "CAR, MOTO"
        string plate
        int seats
        LicenseStatus licenseStatus
        float faceSimilarity
        int balanceCentimes
    }
    RideRequest {
        uuid id PK
        uuid clientId FK
        uuid driverId FK
        uuid acceptedOfferId FK
        datetime departureAt
        float distanceKm
        int minPriceMad
        int priceMad
        int finalPriceMad
        RequestStatus status
        TripType tripType "ONE_WAY, ROUND_TRIP"
        datetime returnAt "aller-retour"
        datetime arrivedAt "aller-retour"
        datetime returnStartedAt "aller-retour"
        datetime startConfirmedAt "début confirmé par le client"
    }
    Offer {
        uuid id PK
        uuid requestId FK
        uuid driverId FK
        int priceMad
        OfferStatus status
    }
    Message {
        uuid id PK
        MessageKind kind "TEXT, IMAGE, VIDEO, LOCATION"
        string body
    }
    Review {
        uuid id PK
        uuid authorId FK
        uuid targetId FK
        int stars
    }
    Commission {
        uuid id PK
        float amountMad
        float rate
    }
    WalletEntry {
        uuid id PK
        WalletEntryKind kind
        int amountCentimes
        int balanceAfterCentimes
    }
    PushToken {
        string token PK
    }
    Dismissal {
        uuid requestId PK
        uuid driverId PK
    }
    Spot {
        uuid id PK
        string name
        string city
        float lat
        float lng
        int rank "ordre Populaires"
        bool published
    }
    SpotPhoto {
        uuid id PK
        uuid spotId FK
        string file
        int position
        string credit
    }
```

Les paramètres de prix (carburant, consommations, coefficient, commission) sont dans une table `Settings` à une seule ligne, modifiée par l'admin.

## Diagrammes de conception

Diagrammes UML réalisés en phase de conception, avant le code. Ils gardent le vocabulaire du cahier des charges (*DemandeTrajet*, *Proposition*, *Course*) ; dans le code, ces notions s'appellent `RideRequest`, `Offer` et les statuts de la demande. Les sources sont dans [`docs/diagrams`](docs/diagrams).

<details>
<summary><strong>Diagramme de cas d'utilisation</strong></summary>

![Diagramme de cas d'utilisation](docs/diagrams/soussdrive-use-cases.png)

Source : [`soussdrive-use-cases.puml`](docs/diagrams/soussdrive-use-cases.puml) (PlantUML), aussi en [SVG](docs/diagrams/soussdrive-use-cases.svg).
</details>

<details>
<summary><strong>Diagramme de classes</strong> (demande → proposition → course → avis)</summary>

![Diagramme de classes](docs/diagrams/soussdrive-marketplace-classes.png)

Source : [`soussdrive-marketplace-classes.drawio`](docs/diagrams/soussdrive-marketplace-classes.drawio) (draw.io), aussi en [SVG](docs/diagrams/soussdrive-marketplace-classes.svg). Une première proposition, fondée sur des trajets publiés par les conducteurs et des réservations de places, est gardée dans [`soussdrive-class-diagram.puml`](docs/diagrams/soussdrive-class-diagram.puml) et [`.mmd`](docs/diagrams/soussdrive-class-diagram.mmd) ; le projet a ensuite retenu le modèle où le passager publie sa demande.
</details>

## Commandes utiles

| Commande | Rôle |
|---|---|
| `pnpm db:up` / `pnpm db:down` | démarrer / arrêter PostgreSQL et Mailpit (Docker) |
| `pnpm api` | API en mode développement (redémarre à chaque modification) |
| `pnpm mobile` | Expo, pour un téléphone sur le même Wi-Fi |
| `pnpm share` | partager l'app par Internet avec des tunnels Cloudflare |
| `pnpm test` | tous les tests unitaires |
| `pnpm typecheck` | vérification des types dans tout le projet |
| `pnpm --filter api db:seed` | données de démonstration |
| `pnpm --filter api db:studio` | explorer la base dans le navigateur (Prisma Studio) |
| `pnpm --filter api models:download` | modèles de visage OpenCV |
| `pnpm --filter api face:compare <selfie> <recto>` | comparer deux photos avec le vrai moteur |
| `pnpm --filter api spots:photos` | télécharger les photos des lieux de démonstration qui n'en ont pas (Wikimedia Commons) et publier ces lieux |
| `pnpm --filter mobile lint` | lint de l'app |

## Tests

```powershell
pnpm --filter @soussdrive/shared test        # règles de prix, solde, indice de visage, validation
pnpm --filter api test                       # tests unitaires de l'API
pnpm --filter api test:e2e                   # parcours complets contre une vraie base (Docker démarré)
pnpm --filter mobile typecheck
pnpm --filter mobile lint
```

- Les tests e2e couvrent le parcours d'une course de bout en bout, dont deux acceptations simultanées de la même demande (une seule réussit, risque R3 du cahier des charges), le refus des demandes hors région, le solde prépayé (`wallet.e2e-spec.ts`) et le dossier du permis (`license.e2e-spec.ts`, `license-review.e2e-spec.ts`).
- Les tests e2e appellent de vrais services en ligne (OSRM, Nominatim) : il faut une connexion Internet.
- Les tests du vrai moteur de visage ne tournent que si les modèles sont téléchargés ; ils utilisent des visages dessinés en SVG, aucune photo de personne n'est stockée dans le dépôt. Les tests e2e du permis remplacent le moteur par un faux, pour choisir le résultat de chaque comparaison.

## Dépannage

| Problème | Solution |
|---|---|
| « Pas de connexion au serveur » sur le téléphone | Vérifiez que le téléphone est sur le même Wi-Fi que l'ordinateur et que `pnpm api` tourne. Si l'ordinateur a changé de réseau, relancez `pnpm mobile` et rescannez le QR code. |
| Expo Go ne charge pas l'app | Même Wi-Fi, pas en 4G ; sinon utilisez `pnpm share`. Fermez complètement Expo Go avant de rescanner. |
| Le bouton « Vérifier mon permis » n'apparaît pas | Il n'apparaît que pour un permis non envoyé ou refusé. Essayez avec Karim, dont le permis n'est pas envoyé. |
| L'admin voit « Indice non calculé » | Les modèles manquent : `pnpm --filter api models:download`, puis redémarrez l'API. |
| `pnpm share` : « Le port 8081 est déjà pris » | Un autre Expo tourne : arrêtez-le avec Ctrl+C. |
| `pnpm share` : « Docker ne répond pas » | Lancez Docker Desktop, puis relancez la commande. |
| L'app garde un ancien comportement après un `git pull` | `pnpm install`, puis `pnpm --filter mobile exec expo start -c`. |
| Erreur de base au démarrage de l'API | `pnpm db:up`, puis `pnpm --filter api exec prisma migrate deploy`. |

## Stack technique et structure

| Couche | Choix |
|---|---|
| Application mobile | React Native + **Expo SDK 58**, Expo Router, TypeScript |
| Navigation | Sur iOS, la barre d'onglets native du système (`expo-router/native-tabs`), en Liquid Glass à partir d'iOS 26 ; sur Android et le web, une barre maison |
| Données côté app | TanStack Query + Socket.IO (mises à jour en temps réel) |
| API | **NestJS 12** (ESM), validation Zod, JWT (accès + rafraîchissement), argon2 |
| Base de données | **PostgreSQL 17** + Prisma 7 |
| Vérification du visage | OpenCV.js avec YuNet (détection) et SFace (comparaison), sharp pour les images |
| Cartes et distances | Leaflet + OpenStreetMap dans un DOM component Expo (marche dans Expo Go et sur le web, sans clé API), OSRM pour les itinéraires et distances réelles, Nominatim pour les adresses, expo-location pour la position |
| Code partagé | `packages/shared` : règles de prix, solde, indice de visage, schémas, types, lieux du Souss |
| Tests | Vitest (unitaires + parcours complets contre une vraie base) |
| Police | Uber Move Medium et Bold (`apps/mobile/assets/fonts`) |

```
apps/
  api/        API NestJS
    src/        un dossier par module (auth, requests, offers, wallet, license, face, admin…)
    prisma/     schéma, migrations, données de démonstration
    scripts/    téléchargement des modèles, comparaison de photos
  mobile/     Application Expo
    src/app/    écrans (Expo Router)
    src/components/, src/hooks/, src/lib/, src/providers/, src/theme/
packages/
  shared/     règles métier communes à l'API et à l'app
scripts/      share.ps1 (partage par Internet)
docs/         diagrammes UML (diagrams/), conceptions et plans (superpowers/), backlog Taiga (taiga/)
```

## Notes pour les développeurs

- **Envoi de fichiers depuis le téléphone** : dans Expo SDK 58, le `fetch` de l'app est celui d'Expo, qui refuse l'ancien format `{ uri, name, type }` de React Native (« Unsupported FormDataPart implementation »). Passez par `appendLocalFile` (`apps/mobile/src/lib/upload.ts`), qui lit le fichier avec `expo-file-system`.
- **Correctif Expo** : `patches/expo@58.0.26.patch` corrige l'erreur « Unable to find the 'DomWebView' view » qu'Expo SDK 58 affiche sur iOS à l'ouverture d'une carte (bugs [expo/expo#52503](https://github.com/expo/expo/issues/52503) et [#54028](https://github.com/expo/expo/issues/54028)). pnpm l'applique à chaque `pnpm install`. Il ne vaut que pour expo 58.0.26 : supprimez-le (ainsi que `patchedDependencies` dans `pnpm-workspace.yaml`) quand Expo publiera la correction.
- **E-mails** : en développement, Mailpit capture les e-mails (codes de vérification) et les affiche sur http://localhost:8025. En production, renseignez un vrai serveur SMTP (`SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`) dans `apps/api/.env`.
- **Notifications** : le bandeau dans l'app marche partout, y compris dans Expo Go et sur le web. Les notifications push (app fermée) sont prêtes côté serveur (`apps/api/src/push`) et côté app (`providers/notifications.tsx`), mais Expo ne délivre de jeton qu'à un projet lié à son compte :
  1. dans `apps/mobile`, `npx eas-cli@latest init` (ajoute `extra.eas.projectId` dans `app.json`) ;
  2. sur **iPhone**, elles marchent ensuite dans Expo Go ; sur **Android**, il faut un *development build* (`npx eas-cli@latest build --profile development`), car Expo Go ne les reçoit plus depuis le SDK 53.

  Sans `projectId`, l'app ne demande rien et garde le bandeau. À la déconnexion, le jeton de l'appareil est retiré du compte.
- **Police** : Uber Move est une police de MCKL « licensed exclusively to Uber ». Elle est utilisée ici pour le projet scolaire, dans un dépôt privé. Avant toute publication (store, dépôt public), remplacez-la par une police libre dans `apps/mobile/src/theme/tokens.ts` et `apps/mobile/src/app/_layout.tsx`.

## Correspondance avec le cahier des charges

| Besoin | Où |
|---|---|
| BF1–BF2 Compte, connexion | `apps/api/src/auth`, écrans `(auth)` |
| BF3–BF4 Commander, prix minimum carburant | `requests.service.ts`, `packages/shared/src/pricing.ts`, écran `client/index.tsx` |
| BF5 Le conducteur consulte les demandes | `GET /requests/feed`, écran `driver/index.tsx` |
| BF6 Le conducteur augmente le prix | `offers.service.ts` (une offre ne peut qu'augmenter, mise à jour conditionnelle), historique « Mes propositions » dans `driver/rides.tsx`, écran `request/[id].tsx` |
| F7 Gestion des utilisateurs | `apps/api/src/admin`, écrans `admin/` |
| F8 Vérification du permis | recto, verso et selfie ; indice de ressemblance calculé par OpenCV (YuNet + SFace) dans l'API ; décision de l'admin avec motif : `apps/api/src/license`, `apps/api/src/face`, écrans `license.tsx` et `admin/index.tsx` |
| Cartes | choix du lieu sur la carte ou par adresse, itinéraire réel, distance conducteur → client dans le fil, position du conducteur en direct pendant la course |
| Région Souss-Massa | recherche limitée à la région, carte bloquée sur la région, point hors région refusé ; le serveur refuse aussi toute demande hors région (`requests.service.ts`, `geo.service.ts`) |
| Vérification de l'e-mail | code à 6 chiffres (15 min, 5 essais), badge « E-mail vérifié », facultatif : `apps/api/src/email` |
| BNF2 Sécurité | argon2, JWT, rôles, photos de permis et selfies non publics, empreintes de visage jamais enregistrées, limite de tentatives de connexion |
| BNF4 Fiabilité | mises à jour conditionnelles en transaction, clé d'idempotence à la publication |

## Pas encore fait

- **Détection du vivant** : l'indice compare le selfie au recto, mais rien ne prouve que le selfie montre une personne présente devant la caméra (une photo d'écran passerait). C'est l'admin qui décide.
- **Position en arrière-plan** : la position du conducteur n'est envoyée que lorsque l'app est ouverte (l'arrière-plan demande un *development build* et une autorisation supplémentaire).
- **Cartes en production** : les serveurs publics OpenStreetMap (tuiles, Nominatim) et OSRM sont faits pour un usage léger. Pour une vraie mise en production, passez par un fournisseur (MapTiler, Stadia…) ou hébergez-les.
- **Paiement en ligne réel** : les courses se paient en espèces, et la recharge du solde est simulée.
