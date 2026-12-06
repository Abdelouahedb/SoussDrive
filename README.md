# SoussDrive

Application mobile de covoiturage pour la région Souss-Massa (projet ENSIASD Taroudant). Elle ne fonctionne que dans cette région : recherche de lieux, carte et publication des demandes y sont limitées.

Le passager publie son trajet et **fixe son prix**. Ce prix ne peut pas descendre sous un **minimum calculé à partir du prix du carburant**, pour que le conducteur gagne toujours quelque chose. Les conducteurs consultent les demandes, puis acceptent le prix, proposent plus ou refusent. Le client choisit une offre. Ensuite, les deux peuvent s'appeler ou s'écrire. Le conducteur démarre puis termine la course, le client confirme l'arrivée, chacun note l'autre. La course se paie en espèces ; la commission de SoussDrive est prélevée automatiquement sur le **solde prépayé** du conducteur, qu'il recharge par un paiement simulé (mode démo, aucun argent n'est débité).

## Parcours d'une course

```
Client publie (prix ≥ minimum carburant)        OPEN
  └─ Conducteurs : accepter / contre-offre / refuser
Client accepte une offre                        MATCHED   → appel, SMS, messagerie
Conducteur « Démarrer la course »               IN_PROGRESS
Conducteur « Terminer la course »               COMPLETED
Client « Confirmer l'arrivée »                  CONFIRMED → commission + notation mutuelle
(OPEN ou MATCHED → CANCELLED si le client annule ; MATCHED → OPEN si le conducteur se désiste)
```

## Stack technique

| Couche | Choix |
|---|---|
| Application mobile | React Native + **Expo SDK 58**, Expo Router, TypeScript |
| Navigation | Sur iOS, la barre d'onglets native du système (`expo-router/native-tabs`), en Liquid Glass à partir d'iOS 26 ; sur Android et le web, une barre maison |
| Données côté app | TanStack Query + Socket.IO (mises à jour en temps réel) |
| API | **NestJS 12** (ESM), validation Zod, JWT (accès + rafraîchissement), argon2 |
| Base de données | **PostgreSQL 17** + Prisma 7 |
| Cartes et distances | Leaflet + OpenStreetMap dans un DOM component Expo (marche dans Expo Go et sur le web, sans clé API), OSRM pour les itinéraires et distances réelles, Nominatim pour les adresses, expo-location pour la position |
| Code partagé | `packages/shared` : règles de prix, schémas, types, lieux du Souss |
| Tests | Vitest (unitaires + parcours complet contre une vraie base) |
| Police | Uber Move Medium et Bold (`apps/mobile/assets/fonts`) |

> Uber Move est une police de MCKL « licensed exclusively to Uber ». Elle est utilisée ici pour le projet scolaire, dans un dépôt privé. Avant toute publication (store, dépôt public), remplacez-la par une police libre en modifiant `apps/mobile/src/theme/tokens.ts` et `apps/mobile/src/app/_layout.tsx`.

> **Correctif Expo :** `patches/expo@58.0.26.patch` corrige l'erreur « Unable to find the 'DomWebView' view » qu'Expo SDK 58 affiche sur iOS à l'ouverture d'une carte (bugs [expo/expo#52503](https://github.com/expo/expo/issues/52503) et [#54028](https://github.com/expo/expo/issues/54028)). pnpm l'applique tout seul à chaque `pnpm install`. Il ne vaut que pour expo 58.0.26 : à supprimer (ainsi que `patchedDependencies` dans `pnpm-workspace.yaml`) quand Expo publiera la correction.

## Structure

```
apps/
  api/        API NestJS (prisma/ = schéma, migrations, données de démo)
  mobile/     Application Expo (src/app = écrans, src/components = interface)
packages/
  shared/     Règles métier communes à l'API et à l'app
docs/         Diagrammes UML
```

## Démarrer en local

Prérequis : Node.js 22 ou plus, pnpm 10, Docker Desktop.

```powershell
pnpm install
pnpm db:up                                   # PostgreSQL (port 5433) + Mailpit (e-mails, port 8025)
Copy-Item apps/api/.env.example apps/api/.env  # puis changez les secrets JWT
pnpm --filter api exec prisma migrate deploy
pnpm --filter api db:seed                    # comptes et demandes de démonstration
pnpm --filter api models:download            # modèles OpenCV de vérification du visage (39 Mo, une seule fois)
pnpm api                                     # API sur http://localhost:3000
pnpm mobile                                  # Expo : scannez le QR code avec Expo Go
```

Les modèles (YuNet pour trouver les visages, SFace pour les comparer) viennent de huggingface.co/opencv ; le script vérifie leur empreinte SHA-256 et les range dans `apps/api/models/`, ignoré par git. Sans eux, l'API démarre quand même : les conducteurs peuvent envoyer leur permis, mais l'admin voit « Indice non calculé » à la place de l'indice de ressemblance.

Le téléphone et l'ordinateur doivent être sur le même Wi-Fi : l'app trouve l'API toute seule à l'adresse de l'ordinateur, sur le port 3000. Sinon, définissez `EXPO_PUBLIC_API_URL` dans `apps/mobile/.env`.

Pour tester dans un navigateur : `pnpm --filter mobile exec expo start --web`.

### Partager l'app par Internet

Pour que des amis essaient l'app sur leur téléphone, où qu'ils soient, pendant que votre ordinateur la fait tourner :

```powershell
pnpm share
```

La commande lance la base et l'API si besoin, ouvre deux tunnels Cloudflare gratuits (l'un vers l'API, l'autre vers Expo), puis démarre Expo. Elle affiche un lien `exps://…trycloudflare.com` et un QR code : vos amis l'ouvrent dans Expo Go. **Ctrl+C** ferme tout.

- Il faut [cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) (`winget install --id Cloudflare.cloudflared`) ; aucun compte n'est nécessaire. Le script est pour Windows.
- Le lien change à chaque lancement : renvoyez le nouveau.
- Fermez d'abord tout autre Expo : le port 8081 doit être libre.
- Pendant le partage, toute personne qui a le lien peut ouvrir l'app, y compris les comptes de démonstration et leur connexion rapide (admin compris). Ne le donnez qu'à des personnes de confiance et arrêtez le partage après.

### Après un `git pull`

```powershell
pnpm install                                 # nouvelles dépendances, package partagé reconstruit, patch Expo
pnpm --filter api exec prisma migrate deploy # nouvelles migrations de la base
pnpm --filter api models:download            # modèles de visage manquants (ceux déjà présents ne sont pas retéléchargés)
pnpm --filter mobile exec expo start -c      # relancer Expo en vidant son cache
```

Relancer le seed (`pnpm --filter api db:seed`) est sans danger : il ne recrée que ce qui manque et ne modifie jamais un solde existant ; il ne crédite les 100 MAD de Hassan et les 5 MAD de Brahim que si le conducteur n'a encore aucun mouvement.

Si de nouvelles variables apparaissent dans `apps/api/.env.example`, recopiez-les dans votre `apps/api/.env`.

### E-mails en développement

Les e-mails (codes de vérification) n'arrivent pas dans une vraie boîte : Mailpit les capture et les affiche sur http://localhost:8025. En production, renseignez un vrai serveur SMTP (`SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`) dans `apps/api/.env`.

### Notifications de messages

- **Bandeau dans l'app** : quand un message arrive et qu'on n'est pas dans la conversation, un bandeau descend en haut de l'écran (nom, aperçu) ; le toucher ouvre la conversation. Fonctionne partout, y compris dans Expo Go et sur le web.
- **Notifications push** (app fermée ou en arrière-plan) : tout est prêt côté serveur (`apps/api/src/push`) et côté app (`providers/notifications.tsx`), mais Expo ne délivre de jeton qu'à un projet lié à son compte. Pour les activer :
  1. dans `apps/mobile`, `npx eas-cli@latest init` (crée le projet et ajoute `extra.eas.projectId` dans `app.json`) ;
  2. sur **iPhone**, elles marchent ensuite dans Expo Go ; sur **Android**, il faut un *development build* (`npx eas-cli@latest build --profile development`), Expo Go ne les reçoit plus depuis le SDK 53.

  Sans `projectId`, l'app ne demande rien et garde seulement le bandeau. À la déconnexion, le jeton de l'appareil est retiré du compte.

### Comptes de démonstration

Mot de passe commun : `soussdrive123` (défini dans `apps/api/prisma/seed.ts`, pour le développement uniquement).

| Rôle | Téléphone | Remarque |
|---|---|---|
| Admin | 06 00 00 00 01 | |
| Client | 06 00 00 00 02 | Salma |
| Client | 06 00 00 00 03 | Youssef |
| Conducteur | 06 00 00 00 10 | Hassan, voiture, permis vérifié, solde de 100 MAD |
| Conducteur | 06 00 00 00 11 | Brahim, moto, permis vérifié, solde de 5 MAD |
| Conducteur | 06 00 00 00 12 | Karim, permis non envoyé, solde de 0 MAD |

Ces soldes valent pour une base neuve. Sur une base existante, la migration transforme les commissions impayées en solde d'ouverture : un conducteur peut donc démarrer avec un solde négatif.

## Prix minimum

```
coût carburant = distance (km) × consommation (L/100 km) / 100 × prix du litre
prix minimum   = max(prix plancher, arrondi supérieur(coût carburant × coefficient conducteur))
```

Le passager choisit son prix avec un curseur, au dirham près, entre le minimum et le double du minimum (les boutons − / + permettent d'aller au-delà). La barre a trois zones : rouge clair (proche du minimum), orange (prix correct), vert (prix attractif).

Voiture : gasoil, 6,5 L/100 km. Moto : essence, 3 L/100 km. Coefficient : 1,3. Commission : 10 %. L'administrateur modifie toutes ces valeurs dans l'onglet **Tarifs**, car le prix du carburant change souvent au Maroc. Le serveur recalcule toujours le minimum : l'app se contente de l'afficher.

## Tests

```powershell
pnpm --filter @soussdrive/shared test        # règles de prix et validation
pnpm --filter api test                       # tests unitaires
pnpm --filter api test:e2e                   # parcours complet, solde prépayé (wallet.e2e-spec.ts) et dossier du permis (license.e2e-spec.ts, license-review.e2e-spec.ts), base Docker démarrée
pnpm --filter mobile typecheck
pnpm --filter api face:compare <selfie> <recto>  # compare deux de vos photos avec le vrai moteur (modèles téléchargés)
```

Les tests unitaires du vrai moteur de visage ne tournent que si les modèles sont téléchargés ; sinon ils sont ignorés. Les tests e2e du permis remplacent le moteur par un faux, pour décider du résultat de chaque comparaison.

Le test e2e couvre le parcours de bout en bout, dont deux acceptations simultanées de la même demande : une seule réussit (risque R3 du cahier des charges). Il vérifie aussi qu'une demande depuis Marrakech ou vers Ouarzazate est refusée.

Les tests e2e appellent de vrais services en ligne (OSRM, Nominatim) : il faut une connexion Internet, et ils peuvent prendre quelques secondes.

## Correspondance avec le cahier des charges

| Besoin | Où |
|---|---|
| BF1–BF2 Compte, connexion | `apps/api/src/auth`, écrans `(auth)` |
| BF3–BF4 Commander, prix minimum carburant | `requests.service.ts`, `packages/shared/src/pricing.ts`, écran `client/index.tsx` |
| BF5 Le conducteur consulte les demandes | `GET /requests/feed`, écran `driver/index.tsx` |
| BF6 Le conducteur augmente le prix | `offers.service.ts`, écran `request/[id].tsx` |
| F7 Gestion des utilisateurs | `apps/api/src/admin`, écrans `admin/` |
| F8 Vérification du permis | recto, verso et selfie ; indice de ressemblance calculé par OpenCV (YuNet + SFace) dans l'API ; décision de l'admin avec motif : `apps/api/src/license`, `apps/api/src/face`, écrans `license.tsx` et `admin/index.tsx` |
| Cartes | choix du lieu sur la carte ou par adresse (adresse détaillée), itinéraire réel, distance conducteur → client dans le fil, position du conducteur en direct pendant la course |
| Région Souss-Massa | recherche limitée à la région, carte bloquée sur la région, point hors région refusé ; le serveur refuse aussi toute demande hors région (`requests.service.ts`, `geo.service.ts`) |
| Vérification de l'e-mail | code à 6 chiffres (15 min, 5 essais), badge « E-mail vérifié », facultatif : `apps/api/src/email` |
| BNF2 Sécurité | argon2, JWT, rôles, photos de permis et selfies non publics, empreintes de visage jamais enregistrées, limite de tentatives de connexion |
| BNF4 Fiabilité | mises à jour conditionnelles en transaction, clé d'idempotence à la publication |

## Pas encore fait

- Détection du vivant : l'indice compare le selfie au recto, mais rien ne prouve que le selfie montre une personne présente devant la caméra (une photo d'écran passerait). C'est l'admin qui décide.
- Partage de position en arrière-plan : la position du conducteur n'est envoyée que lorsque l'app est ouverte (l'arrière-plan demande un *development build* et une autorisation supplémentaire).
- Les serveurs publics OpenStreetMap (tuiles, Nominatim) et OSRM sont faits pour un usage léger. Pour une vraie mise en production, passez par un fournisseur (MapTiler, Stadia…) ou hébergez-les.
- Paiement en ligne réel : les courses se paient toujours en espèces entre le client et le conducteur. La commission est prélevée sur le solde prépayé du conducteur, rechargé par un paiement simulé (aucun vrai paiement, aucune carte saisie) ; l'admin peut aussi créditer ou débiter un solde, par exemple pour de l'argent reçu à l'agence.
