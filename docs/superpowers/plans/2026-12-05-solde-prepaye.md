# Solde prépayé des conducteurs — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Le conducteur recharge un solde prépayé (paiement simulé), la commission y est prélevée à chaque course confirmée, et il ne peut plus répondre aux demandes si son solde ne couvre pas la commission.

**Architecture:** Un `WalletService` (nouveau `WalletModule` NestJS) est le seul à écrire le solde : il incrémente `DriverProfile.balanceCentimes` et crée une ligne `WalletEntry` dans la même transaction. `LifecycleService.close` l'appelle pour prélever, `OffersService.submit` lit le solde pour bloquer, l'admin crédite ou débite. L'app Expo affiche le solde, la recharge simulée et les écrans admin.

**Tech Stack:** NestJS 12 (ESM), Prisma 7 + PostgreSQL 17, Zod, Vitest + Supertest ; Expo SDK 58, expo-router, TanStack Query, Socket.IO.

**Spec:** `docs/superpowers/specs/2026-12-05-solde-prepaye-design.md`

## Global Constraints

- Recharge : montant entier, 20 ≤ montant ≤ 1 000 MAD ; montants proposés 50, 100, 200 MAD.
- Solde bas : strictement moins de 20 MAD.
- Ajustement admin : montant non nul, au plus 5 000 MAD en valeur absolue, deux décimales au plus ; motif de 3 à 200 caractères.
- Recharges limitées à 10 par minute.
- Historique : les 50 derniers mouvements, du plus récent au plus ancien ; la carte du profil en montre 3.
- Montants en centimes entiers (`Int`) en base ; en dirhams (`number`) dans les DTO.
- Toute écriture du solde passe par `WalletService.apply`, dans une transaction.
- Blocage : HTTP 403, corps `{ statusCode: 403, error: 'Forbidden', code: 'INSUFFICIENT_BALANCE', message }`.
- Aucun champ de carte bancaire dans l'app ; l'écran de paiement affiche « Mode démo : aucun argent n'est débité. »
- Interface en français ; composants de `apps/mobile/src/components/ui` et jetons de `theme/tokens` ; compatible Expo Go (aucun nouveau module natif) ; lint strict du React Compiler.
- API en ESM : imports relatifs avec le suffixe `.js`.
- Après toute modification de `packages/shared`, lancer `pnpm build:shared` (l'API et l'app lisent `dist`).
- Ne jamais lancer `prettier --write` sur les fichiers de l'app mobile.
- Un commit par tâche sur la branche `solde-prepaye` (accord d'Abdelouahed le 5 décembre 2026). Message en français, une phrase qui décrit le changement, terminé par la ligne `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`. Ne jamais fusionner dans `main` ni pousser. Ne jamais commiter `.env`, `docs/diagrams/*.pdf`, `docs/taiga/` ni `.superpowers/`.
- Les tests du `WalletService` tournent contre la vraie base (comme tous les tests de l'API), dans `apps/api/test/wallet.e2e-spec.ts`.

## Review Focus

- Double appui sur « Payer » ou deux requêtes simultanées avec la même clé : un seul crédit (test dans la tâche 3).
- Clé de recharge réutilisée par un autre conducteur : 409, aucun crédit, aucune fuite du solde de l'autre (test dans la tâche 3).
- Confirmation du client en même temps que la confirmation automatique : un seul prélèvement (test dans la tâche 4).
- Commission tombant sur des centimes (88 MAD à 10 % = 8,80 ; 0,1 + 0,2) : le contrôle et le prélèvement utilisent la même valeur en centimes (tests dans les tâches 1 et 5).
- Ajustement admin sur un identifiant inconnu ou sur un client sans profil conducteur : 404, rien n'est écrit (test dans la tâche 6).

---

### Task 1: Paquet partagé — constantes, conversions, schémas, types

**Files:**
- Modify: `packages/shared/src/rules.ts` (constantes)
- Create: `packages/shared/src/wallet.ts` (conversions) ; export dans `packages/shared/src/index.ts`
- Modify: `packages/shared/src/enums.ts` (`WalletEntryKind`, libellés)
- Modify: `packages/shared/src/schemas.ts` (`topUpSchema`, `adjustWalletSchema`)
- Modify: `packages/shared/src/types.ts` (DTO, `SocketEvent.WALLET_UPDATED`)
- Test: `packages/shared/src/wallet.test.ts`

**Interfaces:**
- Produces :
  - `TOPUP_MIN_MAD = 20`, `TOPUP_MAX_MAD = 1000`, `TOPUP_PRESETS_MAD = [50, 100, 200] as const`, `LOW_BALANCE_MAD = 20`, `ADJUST_MAX_MAD = 5000` (rules.ts).
  - `toCentimes(mad: number): number` (arrondi au centime le plus proche), `fromCentimes(centimes: number): number`, `requiredBalanceCentimes(priceMad: number, commissionRate: number): number` = `toCentimes(splitFare(priceMad, commissionRate).commissionMad)` (wallet.ts).
  - `WalletEntryKind = { TOPUP, COMMISSION, ADMIN_CREDIT, ADMIN_DEBIT, OPENING }` (objet `as const` + type, comme `RequestStatus`) et `walletEntryKindLabel` : `Recharge`, `Commission`, `Crédit SoussDrive`, `Débit SoussDrive`, `Commissions impayées avant le solde prépayé`.
  - `topUpSchema` → `TopUpInput { amountMad: number; idempotencyKey: string }` ; `adjustWalletSchema` → `AdjustWalletInput { amountMad: number; note: string }`.
  - `WalletEntryDto { id; kind: WalletEntryKind; amountMad: number /* signé */; balanceAfterMad: number; note: string | null; ride: { requestId: string; origin: string; destination: string } | null; createdAt: string }`.
  - `WalletDto { balanceMad: number; low: boolean; entries: WalletEntryDto[] }`.
  - `AdminWalletDto extends WalletDto { driver: { id: string; fullName: string; phone: string } }`.
  - `DriverWalletRowDto { driver: { id: string; fullName: string; phone: string }; balanceMad: number; lastEntryAt: string | null }`.
  - `SocketEvent.WALLET_UPDATED = 'wallet:updated'`.

- [ ] **Step 1: Write the failing tests** in `packages/shared/src/wallet.test.ts` :

```ts
describe('solde prépayé', () => {
  it('convertit en centimes sans erreur d’arrondi', () => {
    expect(toCentimes(8.8)).toBe(880);
    expect(toCentimes(0.1 + 0.2)).toBe(30);
    expect(fromCentimes(-3730)).toBe(-37.3);
  });
  it('calcule le solde exigé pour une course', () => {
    expect(requiredBalanceCentimes(88, 0.1)).toBe(880);
    expect(requiredBalanceCentimes(200, 0.1)).toBe(2000);
    expect(requiredBalanceCentimes(201, 0.1)).toBe(2010);
  });
  it('valide une recharge', () => {
    const key = '3f0c8a4e-2b7d-4c1e-9a5f-1d2e3f4a5b6c';
    expect(topUpSchema.safeParse({ amountMad: 50, idempotencyKey: key }).success).toBe(true);
    for (const amountMad of [19, 1001, 50.5]) {
      expect(topUpSchema.safeParse({ amountMad, idempotencyKey: key }).success).toBe(false);
    }
    expect(topUpSchema.safeParse({ amountMad: 50, idempotencyKey: 'pas-un-uuid' }).success).toBe(false);
  });
  it('valide un ajustement de l’admin', () => {
    expect(adjustWalletSchema.safeParse({ amountMad: -20, note: 'Correction' }).success).toBe(true);
    expect(adjustWalletSchema.safeParse({ amountMad: 0, note: 'Correction' }).success).toBe(false);
    expect(adjustWalletSchema.safeParse({ amountMad: 5001, note: 'Correction' }).success).toBe(false);
    expect(adjustWalletSchema.safeParse({ amountMad: 10.555, note: 'Correction' }).success).toBe(false);
    // 10.55 * 100 = 1055.0000000000002 en virgule flottante : doit rester accepté.
    expect(adjustWalletSchema.safeParse({ amountMad: 10.55, note: 'Correction' }).success).toBe(true);
    expect(adjustWalletSchema.safeParse({ amountMad: 10, note: 'ab' }).success).toBe(false);
  });
});
```

- [ ] **Step 2: Run to verify it fails**

Run: `pnpm --filter @soussdrive/shared exec vitest run src/wallet.test.ts`
Expected: FAIL (imports introuvables).

- [ ] **Step 3: Implement** constantes, conversions, enum, schémas et types listés dans *Interfaces*. Messages des schémas : `Le montant doit être un nombre entier de dirhams.`, `Le montant minimum est de 20 MAD.`, `Le montant maximum est de 1 000 MAD.`, `Indiquez un montant différent de zéro.`, `Le montant ne peut pas dépasser 5 000 MAD.`, `Deux chiffres après la virgule au maximum.`, `Indiquez le motif (3 caractères au moins).`, `Le motif est trop long (200 caractères au maximum).` ; `idempotencyKey` : `z.uuid()`.

- [ ] **Step 4: Run all shared tests, then build**

Run: `pnpm --filter @soussdrive/shared test` puis `pnpm build:shared`
Expected: tous les tests passent (18 au total) ; la compilation réussit ; `pnpm typecheck` reste propre.

---

### Task 2: Base de données — table des mouvements, reprise des impayés, seed

**Files:**
- Modify: `apps/api/prisma/schema.prisma`
- Create: `apps/api/prisma/migrations/<horodatage>_driver_wallet/migration.sql` (générée, puis complétée)
- Modify: `apps/api/prisma/seed.ts`

**Interfaces:**
- Produces : `enum WalletEntryKind { TOPUP COMMISSION ADMIN_CREDIT ADMIN_DEBIT OPENING }` ; `DriverProfile.balanceCentimes Int @default(0)` et `walletEntries WalletEntry[]` ; `Commission.walletEntry WalletEntry?` ;
  `model WalletEntry { id String @id @default(uuid()) @db.Uuid; driverId String @db.Uuid; kind WalletEntryKind; amountCentimes Int; balanceAfterCentimes Int; commissionId String? @unique @db.Uuid; idempotencyKey String? @unique; note String?; adminId String? @db.Uuid; createdAt DateTime @default(now()); driver DriverProfile @relation(fields: [driverId], references: [userId], onDelete: Cascade); commission Commission? @relation(fields: [commissionId], references: [id]); @@index([driverId, createdAt]) }`.
  `adminId` n'a pas de relation (trace seulement).

- [ ] **Step 1: Edit the schema** comme ci-dessus.

- [ ] **Step 2: Create the migration without applying it**

Run (dans `apps/api`) : `npx prisma migrate dev --create-only --name driver_wallet`
Expected: un dossier `…_driver_wallet` avec `migration.sql`.

- [ ] **Step 3: Append the data migration** à la fin de `migration.sql` :

```sql
-- Reprise des commissions impayées : elles deviennent le solde de départ (négatif) du conducteur.
INSERT INTO "WalletEntry" ("id", "driverId", "kind", "amountCentimes", "balanceAfterCentimes", "note", "createdAt")
SELECT gen_random_uuid(), "driverId", 'OPENING'::"WalletEntryKind", -ROUND(SUM("amountMad") * 100)::int, -ROUND(SUM("amountMad") * 100)::int,
       'Commissions impayées avant le solde prépayé', now()
FROM "Commission" WHERE "status" = 'DUE' GROUP BY "driverId";

UPDATE "DriverProfile" d SET "balanceCentimes" = w."amountCentimes"
FROM "WalletEntry" w WHERE w."driverId" = d."userId" AND w."kind" = 'OPENING';

UPDATE "Commission" SET "status" = 'PAID', "paidAt" = now() WHERE "status" = 'DUE';
```

- [ ] **Step 4: Apply and regenerate**

Run (dans `apps/api`) : `npx prisma migrate dev` puis `npx prisma generate`
Expected: migration appliquée, client généré.

- [ ] **Step 5: Verify the data**

Run (à la racine) :
`docker compose exec -T db psql -U soussdrive -d soussdrive -c "SELECT u.\"fullName\", d.\"balanceCentimes\" FROM \"DriverProfile\" d JOIN \"User\" u ON u.id = d.\"userId\" ORDER BY 2;"`
Expected: Hassan Ait Lahcen à −3730, les autres à 0.
Puis `… -c "SELECT count(*) FROM \"Commission\" WHERE status = 'DUE';"` → `0`.

- [ ] **Step 6: Seed des soldes de démonstration** dans `seed.ts`, après les `driverProfile.upsert` : pour Hassan (10 000 centimes) et Brahim (500 centimes), seulement si le conducteur n'a encore aucun `WalletEntry` : dans une transaction, incrément du solde et ligne `TOPUP` avec la note `Recharge de démonstration`. Karim reste à 0. Ajouter les soldes au commentaire d'en-tête (« Hassan 100 MAD, Brahim 5 MAD, Karim 0 MAD sur une base neuve »).

Run : `pnpm --filter api db:seed`
Expected: succès ; relancé une deuxième fois, les soldes ne changent pas (Hassan reste à −3730 sur la base actuelle, qui a déjà sa ligne `OPENING`).

---

### Task 3: WalletService et routes du conducteur

**Files:**
- Create: `apps/api/src/wallet/wallet.service.ts`, `apps/api/src/wallet/wallet.controller.ts`, `apps/api/src/wallet/wallet.module.ts`
- Modify: `apps/api/src/app.module.ts` (importer `WalletModule`)
- Test: `apps/api/test/wallet.e2e-spec.ts`

**Interfaces:**
- Consumes : types et schémas de la tâche 1, modèle de la tâche 2, `Tx` (`src/prisma/prisma.service.ts`), `RealtimeService.toUsers`.
- Produces (dans `WalletService`) :
  - `apply(tx: Tx, driverId: string, entry: { kind: WalletEntryKind; amountCentimes: number; commissionId?: string; idempotencyKey?: string; note?: string; adminId?: string }): Promise<number>` : incrément atomique de `balanceCentimes` (`update … { increment }`), création de la ligne avec `balanceAfterCentimes` = le solde retourné ; renvoie ce solde.
  - `view(driverId: string): Promise<WalletDto>` : 404 `Profil conducteur introuvable.` si pas de profil ; `low` = solde < `LOW_BALANCE_MAD` ; `ride` rempli pour une ligne `COMMISSION` (via `commission.request`).
  - `topUp(driverId: string, input: TopUpInput): Promise<WalletDto>` : ligne `TOPUP`, note `Paiement simulé (démo)`. Clé déjà utilisée par ce conducteur → renvoie `view` sans créditer (y compris l'erreur Prisma `P2002` d'une requête simultanée) ; clé utilisée par un autre conducteur → 409 `Cette recharge a déjà été utilisée.`
  - `WalletModule` exporte `WalletService`.
- Routes : `@Roles('DRIVER') @Controller('wallet')` ; `GET /wallet` ; `POST /wallet/top-ups` avec `@Throttle({ default: { limit: 10, ttl: 60_000 } })`, `@HttpCode(200)`, `@Body({ schema: topUpSchema })`.

- [ ] **Step 1: Write the failing tests** dans `wallet.e2e-spec.ts` (même mise en place que `ride-flow.e2e-spec.ts` : `register`, `auth`, nettoyage qui supprime d'abord les `walletEntry` des utilisateurs créés, puis les utilisateurs) :
  - `crédite une recharge une seule fois pour la même clé` : deux `POST /wallet/top-ups` `{ amountMad: 100, idempotencyKey: k }` → 200 et 200 ; `balanceMad` = 100 ; `entries` de longueur 1, `kind` `TOPUP`, `balanceAfterMad` 100.
  - `ne crédite qu’une fois deux recharges simultanées` : `Promise.all` de deux envois avec une nouvelle clé de 50 → solde 150, deux lignes `TOPUP` au total.
  - `refuse une clé déjà utilisée par un autre conducteur` : un deuxième conducteur envoie la clé `k` → 409 ; son solde reste 0.
  - `refuse les montants hors limites` : 19, 1001 et 50.5 → 400.
  - `refuse la recharge aux clients` : un client → 403.
  - `garde un solde égal à la somme des mouvements` : à la fin, `balanceCentimes` du profil = somme des `amountCentimes` de ses lignes.

- [ ] **Step 2: Run to verify it fails**

Run : `pnpm --filter api exec vitest run --config ./vitest.config.e2e.ts test/wallet.e2e-spec.ts`
Expected: FAIL (404 sur `/wallet/top-ups`).

- [ ] **Step 3: Implement** le service, le contrôleur et le module.

- [ ] **Step 4: Run to verify it passes**

Run : la même commande, puis `pnpm --filter api typecheck`
Expected: PASS ; typecheck sans erreur.

---

### Task 4: Prélèvement de la commission à la confirmation

**Files:**
- Modify: `apps/api/src/requests/lifecycle.service.ts` (`close`)
- Modify: `apps/api/src/requests/requests.module.ts` (importer `WalletModule`)
- Modify: `apps/api/test/ride-flow.e2e-spec.ts`

**Interfaces:**
- Consumes : `WalletService.apply`, `toCentimes`, `SocketEvent.WALLET_UPDATED`.
- Produces : `close(id, where)` crée la commission au statut `PAID` (`paidAt: new Date()`), puis, dans la même transaction, `apply(tx, driverId, { kind: 'COMMISSION', amountCentimes: -toCentimes(commissionMad), commissionId })`. Après la transaction, si la course a été fermée : `realtime.toUsers([driverId], SocketEvent.WALLET_UPDATED, { balanceMad })`.

- [ ] **Step 1: Update the e2e tests** dans `ride-flow.e2e-spec.ts` :
  - `afterAll` : supprimer les `walletEntry` des utilisateurs créés **avant** les commissions.
  - Parcours complet : juste après la validation des permis, `d1` et `d2` rechargent 100 MAD chacun (`POST /wallet/top-ups`). À la fin, ajouter :
    ```ts
    const w = await http().get('/wallet').set(auth(winner)).expect(200);
    expect(w.body.balanceMad).toBeCloseTo(100 - commission!.amountMad, 2);
    expect(w.body.entries[0]).toMatchObject({ kind: 'COMMISSION', ride: { requestId: id } });
    expect(commission!.status).toBe('PAID');
    const l = await http().get('/wallet').set(auth(loser)).expect(200);
    expect(l.body.balanceMad).toBe(100);
    ```
  - Expiration : pour la course `forgotten`, le solde du conducteur vaut `-commission.amountMad` et une ligne `COMMISSION` existe.
  - Nouveau test `ne prélève qu’une fois si deux confirmations arrivent ensemble` : une course `COMPLETED` créée en base (comme dans le test d'expiration), puis `Promise.all([lifecycle.close(id), lifecycle.close(id)])` (via `app.get(LifecycleService)`) → une seule ligne `COMMISSION` pour cette commission, résultats `[true, false]` dans un ordre quelconque.

- [ ] **Step 2: Run to verify it fails**

Run : `pnpm --filter api exec vitest run --config ./vitest.config.e2e.ts test/ride-flow.e2e-spec.ts`
Expected: FAIL (pas de ligne `COMMISSION`, solde inchangé).

- [ ] **Step 3: Implement** le prélèvement dans `close` comme décrit dans *Interfaces*.

- [ ] **Step 4: Run to verify it passes** — même commande. Expected: PASS.

---

### Task 5: Blocage des offres quand le solde ne suffit pas

**Files:**
- Modify: `apps/api/src/requests/offers.service.ts` (`submit`)
- Test: `apps/api/test/wallet.e2e-spec.ts`

**Interfaces:**
- Consumes : `SettingsService.get()` (module global), `requiredBalanceCentimes`, `fromCentimes`, `DriverProfile.balanceCentimes`.
- Produces : dans `submit`, après le contrôle du prix minimum, si `profile.balanceCentimes < requiredBalanceCentimes(priceMad, settings.commissionRate)` → `new ForbiddenException({ statusCode: 403, error: 'Forbidden', code: 'INSUFFICIENT_BALANCE', message: \`Solde insuffisant : il faut au moins ${montant} MAD pour cette course. Rechargez votre solde.\` })`, où `montant` = `fromCentimes(exigé).toFixed(2).replace('.', ',')`.

- [ ] **Step 1: Write the failing tests** dans `wallet.e2e-spec.ts`. Mise en place : un client, un conducteur au permis `APPROVED` (mis à jour en base), une demande `OPEN` créée en base (voiture, 1 place, `priceMad: 200`, départ dans 3 h, comme dans le test d'expiration).
  - `bloque l’offre si le solde ne couvre pas la commission` : solde 0 → `POST /requests/:id/offers { priceMad: 200 }` → 403, `body.code` `INSUFFICIENT_BALANCE`, `body.message` contient `20,00 MAD`.
  - `accepte quand le solde couvre exactement la commission` : recharge de 20 MAD → offre à 200 → 201 ; offre modifiée à 201 → 403.
  - `ne recontrôle pas le solde quand le client accepte` : l'offre à 200 existe ; le solde est ramené à 0 (`prisma.$transaction((tx) => app.get(WalletService).apply(tx, driverId, { kind: 'ADMIN_DEBIT', amountCentimes: -2000, note: 'Test' }))`) ; le client accepte l'offre → 204.

- [ ] **Step 2: Run to verify it fails**

Run : `pnpm --filter api exec vitest run --config ./vitest.config.e2e.ts test/wallet.e2e-spec.ts`
Expected: FAIL (201 au lieu de 403).

- [ ] **Step 3: Implement** le contrôle décrit dans *Interfaces*.

- [ ] **Step 4: Run the wallet and ride-flow e2e files** — Expected: PASS.

---

### Task 6: Routes admin, statistiques, fin du « marquer payée »

**Files:**
- Modify: `apps/api/src/wallet/wallet.service.ts` (`adjust`, `listForAdmin`, `viewForAdmin`)
- Modify: `apps/api/src/admin/admin.controller.ts`, `apps/api/src/admin/admin.service.ts`, `apps/api/src/admin/admin.module.ts` (importer `WalletModule`)
- Modify: `packages/shared/src/types.ts` (`AdminStatsDto`) et `apps/mobile/src/app/admin/index.tsx` (tuile du tableau de bord), changés ensemble pour que tout compile à la fin de la tâche
- Test: `apps/api/test/wallet.e2e-spec.ts`

**Interfaces:**
- Produces (dans `WalletService`) :
  - `adjust(driverId: string, input: AdjustWalletInput, adminId: string): Promise<AdminWalletDto>` : `ADMIN_CREDIT` si le montant est positif, `ADMIN_DEBIT` sinon, avec `note` et `adminId` ; 404 `Conducteur introuvable.` sans profil ; émet `WALLET_UPDATED` au conducteur.
  - `listForAdmin(): Promise<DriverWalletRowDto[]>` : tous les profils conducteurs, solde croissant.
  - `viewForAdmin(driverId: string): Promise<AdminWalletDto>`.
- Routes (dans `AdminController`, déjà `@Roles('ADMIN')`) : `GET /admin/wallets`, `GET /admin/wallets/:driverId`, `POST /admin/wallets/:driverId/adjust` (`@HttpCode(200)`, `@Body({ schema: adjustWalletSchema })`, `uuidParam`).
- Supprimés : la route `POST /admin/commissions/:id/paid`, `AdminService.markPaid`, le filtre `status` de `GET /admin/commissions`.
- `AdminStatsDto` : `commissionDueMad` est retiré ; ajout de `negativeBalancesMad` (somme des soldes négatifs, en valeur positive) et `prepaidBalancesMad` (somme des soldes positifs) ; `commissionPaidMad` reste.
- `AdminService.stats()` calcule ces deux montants par agrégat sur `driverProfile.balanceCentimes` (`lt: 0`, `gt: 0`).
- Tableau de bord (`admin/index.tsx`) : la tuile « Commissions à encaisser » est remplacée par « Soldes négatifs » (`negativeBalancesMad`, large) et « Soldes prépayés » (`prepaidBalancesMad`).

- [ ] **Step 1: Write the failing tests** dans `wallet.e2e-spec.ts`. Jeton admin : enregistrer un client, passer son `role` à `ADMIN` en base, puis `POST /auth/login` pour un jeton qui porte ce rôle.
  - `laisse l’admin créditer et débiter avec un motif` : `+50` motif `Espèces reçues à l’agence` → 200, `entries[0].kind` `ADMIN_CREDIT`, `note` conservée ; `-20` → `ADMIN_DEBIT` ; sans motif → 400 ; le conducteur concerné voit le même solde sur `GET /wallet`.
  - `refuse un ajustement pour un conducteur inconnu` : un UUID aléatoire → 404 ; l'identifiant d'un client → 404 ; aucune ligne créée.
  - `liste les soldes du plus bas au plus haut` : `GET /admin/wallets` → les `balanceMad` sont triés par ordre croissant et contiennent le conducteur du test.
  - `résume les soldes dans les statistiques` : `GET /admin/stats` contient `negativeBalancesMad` et `prepaidBalancesMad` (nombres ≥ 0) et plus `commissionDueMad`.
  - `n’expose plus le marquage manuel` : `POST /admin/commissions/<uuid>/paid` → 404.
  - Un conducteur appelle `GET /admin/wallets` → 403.

- [ ] **Step 2: Run to verify it fails** — `pnpm --filter api exec vitest run --config ./vitest.config.e2e.ts test/wallet.e2e-spec.ts`. Expected: FAIL.

- [ ] **Step 3: Implement** les méthodes, routes, statistiques et la tuile du tableau de bord, puis `pnpm build:shared`.

- [ ] **Step 4: Run every check**

Run : `pnpm typecheck`, `pnpm --filter api test`, `pnpm --filter api test:e2e`
Expected: typecheck propre (API, paquet partagé et app) ; tous les tests passent.

---

### Task 7: App — erreurs avec code, requêtes du solde, temps réel

**Files:**
- Modify: `apps/mobile/src/lib/api.ts`
- Modify: `apps/mobile/src/hooks/api-hooks.ts`
- Modify: `apps/mobile/src/providers/realtime.tsx`

**Interfaces:**
- Produces :
  - `ApiError(status: number, message: string, code?: string)` avec `readonly code?: string`, rempli depuis `body.code` quand c'est une chaîne.
  - `useWallet(enabled = true)` → clé `['wallet']`, `GET /wallet`.
  - `useTopUp()` → mutation `POST /wallet/top-ups` (`TopUpInput`) ; en cas de succès, `setQueryData(['wallet'], wallet)`.
  - `useAdminWallets()` → `['admin', 'wallets']`, `refetchInterval: POLL` ; `useAdminWallet(driverId: string)` → `['admin', 'wallets', driverId]`.
  - `useAdjustWallet(driverId: string)` → mutation `POST /admin/wallets/${driverId}/adjust` ; en cas de succès, invalide `['admin', 'wallets']` et `['admin', 'stats']`.
  - `useAdminCommissions` reste, sans paramètre.
  - Temps réel : `WALLET_UPDATED` invalide `['wallet']` et `['earnings']`.

- [ ] **Step 1: Implement** les changements ci-dessus.

- [ ] **Step 2: Verify**

Run : `pnpm --filter mobile typecheck` puis `pnpm --filter mobile lint`
Expected: aucune erreur.

---

### Task 8: App — écrans du conducteur

**Files:**
- Create: `apps/mobile/src/components/wallet.tsx`
- Create: `apps/mobile/src/app/wallet/index.tsx` (historique), `apps/mobile/src/app/wallet/top-up.tsx` (recharge)
- Modify: `apps/mobile/src/app/_layout.tsx`, `apps/mobile/src/components/profile.tsx`, `apps/mobile/src/app/driver/index.tsx`, `apps/mobile/src/app/request/[id].tsx`

**Interfaces:**
- Consumes : hooks de la tâche 7 ; `formatMad`, `fromCentimes`, `requiredBalanceCentimes`, `TOPUP_PRESETS_MAD`, `topUpSchema`, `walletEntryKindLabel`, `usePricingSettings`.
- Produces (dans `components/wallet.tsx`) :
  - `WalletEntryRow({ entry }: { entry: WalletEntryDto })` : libellé = `origine → destination` pour une commission, sinon `walletEntryKindLabel[kind]` suivi de la note pour un mouvement admin ; montant signé (`+100,00` en vert argan, `−10,00` en encre) ; date courte.
  - `WalletCard()` : titre « Mon solde », solde en grand (rouge `colors.pomegranate` s'il est négatif), bouton « Recharger » → `/wallet/top-up`, 3 dernières lignes, bouton discret « Voir tout l'historique » → `/wallet`.
  - `BalanceBanner()` : si `low`, carte bordée safran « Solde bas : X MAD » + « Rechargez pour continuer à répondre aux demandes. » + bouton « Recharger » ; sinon une ligne discrète « Solde : X MAD ».
- Pile racine : dans `Stack.Protected guard={role === 'DRIVER'}`, `wallet/index` (titre « Mon solde ») et `wallet/top-up` (titre « Recharger », `presentation: 'modal'`, `headerLeft: () => <BackButton icon="close" />`).

- [ ] **Step 1: Profile and feed** — `WalletCard` au-dessus de la carte « Vos gains » pour un conducteur ; `BalanceBanner` sous l'en-tête du fil `driver/index.tsx`.

- [ ] **Step 2: History screen** `wallet/index.tsx` : le solde, puis les 50 lignes de `useWallet()` avec `WalletEntryRow`, rafraîchissement par tirage.

- [ ] **Step 3: Top-up screen** `wallet/top-up.tsx`, en quatre étapes :
  1. Montant : « Combien voulez-vous ajouter ? », boutons `50 MAD` / `100 MAD` / `200 MAD` / « Autre montant » (champ « Montant (MAD) », aide « Entre 20 et 1 000 MAD. »), bouton « Continuer » ; validation par `topUpSchema`.
  2. Paiement : bandeau « Mode démo : aucun argent n'est débité. », tuile « Carte bancaire » (icône `card-outline`, sous-titre « Paiement simulé ») **sans aucun champ**, bouton `Payer X MAD`.
  3. Traitement : « Traitement… » pendant 1,5 s, puis appel de `useTopUp` avec une clé `Crypto.randomUUID()` créée à l'ouverture de l'écran et réutilisée à chaque nouvel essai.
  4. Succès : « Solde rechargé : +X MAD », « Nouveau solde : Y MAD », bouton « Terminé » → `router.back()`. En cas d'erreur : message, retour à l'étape 2 avec la même clé.

- [ ] **Step 4: Offer card** dans `request/[id].tsx` (carte d'offre du conducteur) : sous le prix, « Commission SoussDrive : X MAD, prélevée sur votre solde après la course. » (X calculé avec le taux de `usePricingSettings()` et le prix affiché) ; si `submit.error` est une `ApiError` de code `INSUFFICIENT_BALANCE`, bouton « Recharger » → `/wallet/top-up` sous le message.

- [ ] **Step 5: Verify**

Run : `pnpm --filter mobile typecheck` puis `pnpm --filter mobile lint`
Expected: aucune erreur. Si `tsc` ne connaît pas les nouvelles routes, relancer l'aperçu `mobile-web` pour qu'Expo régénère les types des routes, puis relancer `tsc`.

---

### Task 9: App — écrans de l'admin

**Files:**
- Create: `apps/mobile/src/app/driver-wallet/[id].tsx`
- Modify: `apps/mobile/src/app/_layout.tsx`, `apps/mobile/src/app/admin/settings.tsx`

**Interfaces:**
- Consumes : `useAdminWallets`, `useAdminWallet`, `useAdjustWallet`, `adjustWalletSchema`, `WalletEntryRow`, `Segmented`.
- Pile racine : dans `Stack.Protected guard={role === 'ADMIN'}`, `driver-wallet/[id]` (titre « Solde du conducteur »).

- [ ] **Step 1: Tarifs tab** (`admin/settings.tsx`) : la carte « À encaisser par conducteur » et `dueByDriver` deviennent « Soldes des conducteurs » : une ligne par conducteur (nom, solde en rouge s'il est négatif) qui ouvre `/driver-wallet/<id>`. Dans la liste des commissions : retirer `markPaid` et le bouton « Marquer comme encaissée » ; l'étiquette devient « Prélevée sur le solde » (ton `argan`).

- [ ] **Step 2: Driver wallet screen** `driver-wallet/[id].tsx` : nom, téléphone et solde ; carte « Ajuster le solde » avec `Segmented` « Créditer » / « Débiter », champ « Montant (MAD) », champ « Motif » (exemple « Espèces reçues à l’agence »), bouton `Créditer X MAD` ou `Débiter X MAD` ; montant signé selon le choix, validé par `adjustWalletSchema` ; après succès, champs vidés et « Solde mis à jour. » ; puis « Historique » avec `WalletEntryRow`.

- [ ] **Step 3: Verify**

Run : `pnpm --filter mobile typecheck` puis `pnpm --filter mobile lint`
Expected: aucune erreur.

---

### Task 10: Documentation et vérification complète

**Files:**
- Modify: `README.md` (ligne 146 et le paragraphe d'introduction : la commission est prélevée sur un solde prépayé, recharge simulée)

- [ ] **Step 1: Update the docs** comme indiqué.

- [ ] **Step 2: Run every check**

Run : `pnpm --filter @soussdrive/shared test`, `pnpm typecheck`, `pnpm --filter api test`, `pnpm --filter api test:e2e`, `pnpm --filter mobile lint`
Expected: tout passe.

- [ ] **Step 3: Check in the app** (aperçus `api` et `mobile-web`, format mobile 375×812) :
  - Salma (06 00 00 00 02) publie une demande moto à 60 MAD (commission 6 MAD, plus que les 5 MAD de Brahim).
  - Brahim (06 00 00 00 11, 5 MAD) : le fil affiche « Solde bas » ; son offre sur cette demande est refusée avec le bouton « Recharger » ; recharge de 100 MAD par le paiement simulé ; l'offre passe.
  - Hassan (06 00 00 00 10) : le profil affiche « Mon solde » à −37,30 MAD en rouge et la ligne « Commissions impayées avant le solde prépayé ».
  - Admin (06 00 00 00 01) : « Soldes des conducteurs » triés ; crédit de 50 MAD à Hassan avec un motif ; les tuiles « Soldes négatifs » et « Soldes prépayés » changent.
  - Revenir au format bureau à la fin.

- [ ] **Step 4: Ask before merging** : montrer le résumé à Abdelouahed et demander son accord avant de fusionner `solde-prepaye` dans `main` et de pousser.
