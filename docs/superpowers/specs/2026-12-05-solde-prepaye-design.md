# Solde prépayé des conducteurs — conception

Date : 5 décembre 2026. Statut : validée par Abdelouahed le 5 décembre 2026.

## Pourquoi

SoussDrive est un projet d'école (ENSIASD Taroudant). Aujourd'hui, 10 % de chaque course
confirmée est noté « à payer » (table `Commission`, statut `DUE`), le client paie le conducteur
en espèces, et l'admin marque la commission « payée » à la main. Rien n'oblige un conducteur
à payer.

On veut montrer un encaissement crédible, comme inDrive au Maroc : le conducteur recharge un
solde prépayé, la commission y est prélevée automatiquement à chaque course, et sans solde
suffisant il ne peut plus répondre aux demandes. Le paiement de la recharge est **simulé** :
aucun argent réel ne circule.

## Objectifs

- Le conducteur a un solde en dirhams, visible dans son profil, avec l'historique des mouvements.
- Il recharge son solde par un paiement simulé, clairement marqué « mode démo ».
- À chaque course confirmée (par le client, ou automatiquement après 24 h), la commission est
  prélevée du solde, dans la même transaction que la confirmation.
- Il ne peut pas répondre à une demande si son solde ne couvre pas la commission de cette course.
- L'admin voit les soldes et leur historique, et peut créditer ou débiter un conducteur à la main,
  avec un motif (espèces reçues à l'agence, correction…).

## Non-objectifs

- Aucun vrai paiement : pas de passerelle (CMI ou autre), pas de carte réelle.
- Rien ne change pour le client : il paie toujours le conducteur en espèces.
- Le conducteur ne peut pas retirer son solde : il ne sert qu'à payer les commissions.
- Pas de bonus de bienvenue ni de parrainage.
- Pas de notification push « solde bas » (le bandeau dans l'app suffit pour l'instant).
- La vérification du permis recto/verso et du visage est un chantier séparé, traité après.

## Anti-objectifs

Ce qui ferait échouer la fonctionnalité, même si elle « marche » :

- **Un écran de paiement qui demande un numéro de carte.** L'app n'est pas certifiée pour
  recevoir des données de carte, et la démo ne doit pas habituer les gens à les taper.
- **Un solde qui ne correspond plus à son historique** : double recharge sur un double appui,
  commission prélevée deux fois, ou prélèvement sans ligne d'historique. Le solde doit toujours
  être égal à la somme des mouvements.
- **Bloquer un conducteur au milieu d'une course déjà acceptée.** Le contrôle du solde se fait
  uniquement quand il répond à une demande.

## Contraintes

- Pile existante : NestJS 12 + Prisma 7 + Postgres, app Expo (doit marcher dans Expo Go et sur
  le web), TanStack Query, Socket.IO.
- La commission vient de `splitFare` (`packages/shared/src/pricing.ts`). Le taux reste réglable
  par l'admin (`Settings.commissionRate`, 10 % par défaut).
- Interface en français, composants et jetons de style existants (`components/ui`, `theme/tokens`).

## Approches envisagées

1. **Solde prépayé, comme inDrive — choisie par Abdelouahed.** Recharge avant de travailler,
   prélèvement automatique, blocage si le solde ne couvre pas la commission. L'app ne court
   jamais après l'argent et la démo est parlante (recharger, rouler, voir le prélèvement, être
   bloqué). Inconvénient : un nouveau conducteur paie avant de gagner son premier dirham.
2. **Dette plafonnée, comme Uber pour les courses en espèces.** Le conducteur roule d'abord, les
   commissions s'accumulent en dette, et il est bloqué au-delà d'un plafond. Plus proche de
   l'existant, mais la plateforme fait crédit.
3. **Paiement de la course par carte dans l'app, puis reversement au conducteur (Uber carte).**
   Écartée : change tout le parcours du client et demande des virements aux conducteurs, pour un
   public qui paie surtout en espèces.

## Conception

### Données

- `DriverProfile.balanceCentimes Int @default(0)` : le solde courant, en **centimes entiers**
  pour éviter les erreurs d'arrondi des nombres à virgule. Les DTO exposent des dirhams.
- Nouvelle table `WalletEntry` (un mouvement du solde) :
  - `id`, `driverId`, `createdAt` ;
  - `kind` : `TOPUP` (recharge), `COMMISSION` (prélèvement), `ADMIN_CREDIT`, `ADMIN_DEBIT`,
    `OPENING` (reprise des anciennes commissions impayées, voir Migration) ;
  - `amountCentimes Int` : signé (positif = crédit, négatif = débit) ;
  - `balanceAfterCentimes Int` : solde juste après ce mouvement, pour l'historique ;
  - `commissionId String? @unique` : relie un prélèvement à sa commission, ce qui interdit de
    prélever deux fois la même ;
  - `idempotencyKey String? @unique` : clé générée par l'app pour une recharge ; un deuxième
    envoi avec la même clé ne crédite pas une deuxième fois ;
  - `note String?` : motif (obligatoire pour les mouvements de l'admin) ;
  - `adminId String?` : l'admin qui a fait l'ajustement.
- Toute écriture du solde passe par un seul service (`WalletService`) qui, dans une transaction,
  modifie `balanceCentimes` par incrément atomique et crée la ligne `WalletEntry` avec le
  nouveau solde.

### Règles

- **Prélèvement.** Dans `LifecycleService.close` (utilisé par la confirmation du client et par la
  confirmation automatique de `ExpiryService`), dans la même transaction : la commission est
  créée directement au statut `PAID` (`paidAt` = maintenant), puis débitée du solde
  (`kind = COMMISSION`). Le solde peut devenir négatif ici : la course a déjà eu lieu.
- **Blocage.** Dans `OffersService.submit`, après le contrôle du permis : le solde doit être au
  moins égal à la commission de cette course au prix proposé
  (`splitFare(priceMad, commissionRate).commissionMad`). Sinon : erreur 403 avec le message
  « Solde insuffisant : il faut au moins X MAD pour cette course. Rechargez votre solde. » et un
  champ `code: 'INSUFFICIENT_BALANCE'` dans la réponse, pour que l'app propose « Recharger ».
- Le solde **n'est pas recontrôlé** quand le client accepte l'offre, ni au démarrage ou à la fin
  de la course. Un conducteur peut donc passer en négatif s'il enchaîne plusieurs courses ; il ne
  peut alors plus répondre à de nouvelles demandes tant qu'il n'a pas rechargé. Ses offres déjà
  envoyées restent valables.
- **Recharge** : montant entier entre 20 et 1 000 MAD. Montants proposés : 50, 100, 200 MAD, plus
  un montant libre. Ouverte à tout conducteur actif, même si son permis n'est pas encore validé
  (il peut se préparer).
- **Ajustement admin** : montant non nul, au plus 5 000 MAD en valeur absolue, motif obligatoire
  (3 à 200 caractères).
- **Solde bas** : en dessous de 20 MAD, l'app affiche un bandeau qui invite à recharger.
- Constantes partagées dans `packages/shared/src/rules.ts` : `TOPUP_MIN_MAD`, `TOPUP_MAX_MAD`,
  `TOPUP_PRESETS_MAD`, `LOW_BALANCE_MAD`, `ADJUST_MAX_MAD`.

### API

Conducteur (rôle `DRIVER`) :
- `GET /wallet` → `{ balanceMad, low, entries }` : les 50 derniers mouvements, du plus récent au
  plus ancien. Pour un prélèvement, chaque ligne donne le trajet (départ → arrivée).
- `POST /wallet/top-ups` `{ amountMad, idempotencyKey }` → le portefeuille à jour. Limite :
  10 recharges par minute.
- Le taux de commission dont l'app a besoin pour afficher la commission d'une course vient de
  `GET /pricing/settings`, déjà public.

Admin :
- `GET /admin/wallets` → conducteurs avec leur solde, les soldes les plus bas d'abord.
- `GET /admin/wallets/:driverId` → même forme que `GET /wallet`.
- `POST /admin/wallets/:driverId/adjust` `{ amountMad, note }` → crée `ADMIN_CREDIT` ou
  `ADMIN_DEBIT` selon le signe, avec l'identifiant de l'admin.
- `POST /admin/commissions/:id/paid` est supprimée : les commissions sont payées au moment où
  elles sont créées.
- `GET /admin/stats` : `commissionDueMad` est remplacé par `negativeBalancesMad` (somme des
  soldes négatifs, ce que les conducteurs doivent) et `prepaidBalancesMad` (somme des soldes
  positifs, l'argent prépayé détenu).

Temps réel : nouvel événement `wallet:updated` (`SocketEvent.WALLET_UPDATED`) envoyé au conducteur
après un prélèvement ou un ajustement admin ; l'app rafraîchit alors son solde.

### Écrans

Conducteur :
- **Profil** : nouvelle carte « Mon solde » au-dessus de « Mes gains » : le solde en grand
  (en rouge s'il est négatif), le bouton « Recharger », les 3 derniers mouvements et
  « Voir tout l'historique ».

  ```
  Mon solde                 42,50 MAD
  [ Recharger ]
  + 100,00  Recharge                    3 déc.
  − 10,00   Tiznit → Agadir             4 déc.
  − 7,50    Taroudant → Aït Melloul     4 déc.
  Voir tout l'historique ›
  ```

- **Recharger** (écran en fenêtre) : choix du montant (50 / 100 / 200 / autre), puis un écran
  « Paiement simulé » : bandeau « Mode démo : aucun argent n'est débité », une tuile
  « Carte bancaire » sans aucun champ à remplir, le bouton « Payer X MAD », un court
  « Traitement… » puis « Solde rechargé : +X MAD ». La clé d'idempotence est générée à
  l'ouverture de l'écran (`expo-crypto`) et réutilisée si l'utilisateur appuie deux fois.
- **Historique** : la liste complète des 50 derniers mouvements.
- **Fil des demandes** : le solde s'affiche en haut ; sous `LOW_BALANCE_MAD`, un bandeau
  « Solde bas — rechargez pour continuer à répondre aux demandes » avec un bouton « Recharger ».
- **Réponse à une demande** : sous le prix, une ligne « Commission SoussDrive : X MAD, prélevée sur
  votre solde après la course ». Si l'API répond `INSUFFICIENT_BALANCE`, le message d'erreur
  s'affiche avec un bouton « Recharger ».

Admin (onglet « Tarifs ») :
- La carte « À encaisser par conducteur » devient « Soldes des conducteurs » : nom, solde
  (rouge si négatif), triés du plus bas au plus haut.
- Toucher un conducteur ouvre son historique, avec un formulaire « Créditer / Débiter »
  (montant, motif).
- La liste des commissions reste, comme historique des revenus. Le bouton « Marquer comme
  encaissée » et le tri « À encaisser » disparaissent ; chaque commission porte l'étiquette
  « Prélevée sur le solde ».
- Le tableau de bord affiche « Soldes négatifs » et « Soldes prépayés » à la place de
  « Commissions à encaisser ».

### Migration et données de démonstration

- La migration Prisma ajoute l'enum, la table et la colonne, puis reprend les anciennes
  commissions `DUE` : pour chaque conducteur concerné, une ligne `OPENING` de
  − (somme de ses commissions impayées), motif « Commissions impayées avant le solde prépayé » ;
  son solde prend cette valeur, et ces commissions passent à `PAID`.
  Exemple avec la base actuelle : Hassan démarre à −37,30 MAD et doit recharger pour travailler.
- Le statut `DUE` reste dans l'enum (pas de migration destructive) mais n'est plus produit.
- Seed : Hassan reçoit une recharge de démonstration de 100 MAD ; Brahim 5 MAD, pour montrer le
  blocage ; Karim 0 MAD. Le seed n'ajoute ces recharges que si le conducteur n'a encore aucun
  mouvement (il peut être relancé sans doubler les soldes).

### Tests

- Unitaires (`WalletService`) : une recharge avec la même clé ne crédite qu'une fois ; un
  ajustement sans motif est refusé ; après chaque opération, le solde est égal à la somme des
  mouvements.
- Bout en bout (`ride-flow.e2e-spec.ts`) : un conducteur à 0 MAD voit son offre refusée
  (403, `INSUFFICIENT_BALANCE`) ; il recharge 100 MAD, son offre passe, la course va jusqu'à la
  confirmation, et son solde vaut 100 − commission, avec une ligne `COMMISSION` ; la confirmation
  automatique après 24 h prélève aussi.
- Mise à jour des tests existants qui supposent des commissions `DUE`.

## Laissé au développeur

- La mise en page exacte des écrans, dans le style existant.
- La façon de transmettre `code` dans les erreurs de l'API et de l'exposer dans `ApiError`
  côté app (aujourd'hui `ApiError` n'a que `status` et `message`).
- Le découpage en modules NestJS (un `WalletModule` est le choix naturel).
- Le nom exact des routes de l'app (`/wallet`, `/wallet/top-up`…).
