# SoussDrive

Application mobile de covoiturage pour la région Souss-Massa (projet ENSIASD Taroudant).

Le passager publie son trajet et **fixe son prix**. Ce prix ne peut pas descendre sous un **minimum calculé à partir du prix du carburant**, pour que le conducteur gagne toujours quelque chose. Les conducteurs consultent les demandes, puis acceptent le prix, proposent plus ou refusent. Le client choisit une offre. Ensuite, les deux peuvent s'appeler ou s'écrire. Le conducteur démarre puis termine la course, le client confirme l'arrivée, chacun note l'autre et SoussDrive prélève une commission.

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
| Données côté app | TanStack Query + Socket.IO (mises à jour en temps réel) |
| API | **NestJS 12** (ESM), validation Zod, JWT (accès + rafraîchissement), argon2 |
| Base de données | **PostgreSQL 17** + Prisma 7 |
| Cartes et distances | Leaflet + OpenStreetMap dans un DOM component Expo (marche dans Expo Go et sur le web, sans clé API), OSRM pour les itinéraires et distances réelles, Nominatim pour les adresses, expo-location pour la position |
| Code partagé | `packages/shared` : règles de prix, schémas, types, lieux du Souss |
| Tests | Vitest (unitaires + parcours complet contre une vraie base) |
| Police | Uber Move Medium et Bold (`apps/mobile/assets/fonts`) |

> Uber Move est une police de MCKL « licensed exclusively to Uber ». Elle est utilisée ici pour le projet scolaire, dans un dépôt privé. Avant toute publication (store, dépôt public), remplacez-la par une police libre en modifiant `apps/mobile/src/theme/tokens.ts` et `apps/mobile/src/app/_layout.tsx`.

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
pnpm api                                     # API sur http://localhost:3000
pnpm mobile                                  # Expo : scannez le QR code avec Expo Go
```

Le téléphone et l'ordinateur doivent être sur le même Wi-Fi : l'app trouve l'API toute seule à l'adresse de l'ordinateur, sur le port 3000. Sinon, définissez `EXPO_PUBLIC_API_URL` dans `apps/mobile/.env`.

Pour tester dans un navigateur : `pnpm --filter mobile exec expo start --web`.

### E-mails en développement

Les e-mails (codes de vérification) n'arrivent pas dans une vraie boîte : Mailpit les capture et les affiche sur http://localhost:8025. En production, renseignez un vrai serveur SMTP (`SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`) dans `apps/api/.env`.

### Comptes de démonstration

Mot de passe commun : `soussdrive123` (défini dans `apps/api/prisma/seed.ts`, pour le développement uniquement).

| Rôle | Téléphone | Remarque |
|---|---|---|
| Admin | 06 00 00 00 01 | |
| Client | 06 00 00 00 02 | Salma |
| Client | 06 00 00 00 03 | Youssef |
| Conducteur | 06 00 00 00 10 | Hassan, voiture, permis vérifié |
| Conducteur | 06 00 00 00 11 | Brahim, moto, permis vérifié |
| Conducteur | 06 00 00 00 12 | Karim, permis en attente de vérification |

## Prix minimum

```
coût carburant = distance (km) × consommation (L/100 km) / 100 × prix du litre
prix minimum   = max(prix plancher, arrondi supérieur(coût carburant × coefficient conducteur))
```

Voiture : gasoil, 6,5 L/100 km. Moto : essence, 3 L/100 km. Coefficient : 1,3. Commission : 10 %. L'administrateur modifie toutes ces valeurs dans l'onglet **Tarifs**, car le prix du carburant change souvent au Maroc. Le serveur recalcule toujours le minimum : l'app se contente de l'afficher.

## Tests

```powershell
pnpm --filter @soussdrive/shared test        # règles de prix et validation
pnpm --filter api test                       # tests unitaires
pnpm --filter api test:e2e                   # parcours complet (base Docker démarrée)
pnpm --filter mobile typecheck
```

Le test e2e couvre le parcours de bout en bout, dont deux acceptations simultanées de la même demande : une seule réussit (risque R3 du cahier des charges).

## Correspondance avec le cahier des charges

| Besoin | Où |
|---|---|
| BF1–BF2 Compte, connexion | `apps/api/src/auth`, écrans `(auth)` |
| BF3–BF4 Commander, prix minimum carburant | `requests.service.ts`, `packages/shared/src/pricing.ts`, écran `client/index.tsx` |
| BF5 Le conducteur consulte les demandes | `GET /requests/feed`, écran `driver/index.tsx` |
| BF6 Le conducteur augmente le prix | `offers.service.ts`, écran `request/[id].tsx` |
| F7 Gestion des utilisateurs | `apps/api/src/admin`, écrans `admin/` |
| F8 Vérification du permis | envoi de photo, validation manuelle par l'admin |
| Cartes | choix du lieu sur la carte ou par adresse, itinéraire réel, distance conducteur → client dans le fil, position du conducteur en direct pendant la course |
| Vérification de l'e-mail | code à 6 chiffres (15 min, 5 essais), badge « E-mail vérifié », facultatif : `apps/api/src/email` |
| BNF2 Sécurité | argon2, JWT, rôles, photos de permis non publiques, limite de tentatives de connexion |
| BNF4 Fiabilité | mises à jour conditionnelles en transaction, clé d'idempotence à la publication |

## Pas encore fait

- Notifications push : nécessitent un *development build* (`eas build`), Expo Go ne les reçoit plus sur Android.
- Partage de position en arrière-plan : la position du conducteur n'est envoyée que lorsque l'app est ouverte (l'arrière-plan demande un *development build* et une autorisation supplémentaire).
- Les serveurs publics OpenStreetMap (tuiles, Nominatim) et OSRM sont faits pour un usage léger. Pour une vraie mise en production, passez par un fournisseur (MapTiler, Stadia…) ou hébergez-les.
- Paiement en ligne : les courses se paient en espèces, la commission est suivie par l'admin.
