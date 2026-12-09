import { z } from 'zod';
import { LicenseRejectReason, TripType } from './enums.js';
import { MAX_SEATS } from './pricing.js';
import { ADJUST_MAX_MAD, TOPUP_MAX_MAD, TOPUP_MIN_MAD } from './rules.js';
import { toCentimes } from './wallet.js';

/** Numéro marocain : 06…, 07…, 05… ou +212…, normalisé en +212XXXXXXXXX. */
export const phoneSchema = z
  .string()
  .trim()
  .transform((v) => v.replace(/[\s.-]/g, ''))
  .refine((v) => /^(?:\+212|00212|0)[5-7]\d{8}$/.test(v), {
    message: 'Entrez un numéro marocain valide, par exemple 06 12 34 56 78.',
  })
  .transform((v) => '+212' + v.replace(/^(?:\+212|00212|0)/, ''));

export const passwordSchema = z
  .string()
  .min(8, 'Le mot de passe doit contenir au moins 8 caractères.')
  .max(72, 'Le mot de passe ne doit pas dépasser 72 caractères.');

export const registerSchema = z
  .object({
    fullName: z.string().trim().min(3, 'Entrez votre nom complet.').max(80),
    phone: phoneSchema,
    email: z.email('Adresse e-mail invalide.').optional().or(z.literal('').transform(() => undefined)),
    password: passwordSchema,
    role: z.enum(['CLIENT', 'DRIVER']),
    vehicle: z
      .object({
        type: z.enum(['CAR', 'MOTO']),
        model: z.string().trim().min(2, 'Indiquez le modèle du véhicule.').max(60),
        plate: z.string().trim().min(3, 'Indiquez la plaque d’immatriculation.').max(20),
        seats: z.number().int().min(1).max(MAX_SEATS.CAR),
      })
      .optional(),
  })
  .refine((v) => v.role !== 'DRIVER' || v.vehicle, {
    message: 'Un conducteur doit renseigner son véhicule.',
    path: ['vehicle'],
  })
  .refine((v) => !v.vehicle || v.vehicle.type !== 'MOTO' || v.vehicle.seats === 1, {
    message: 'Une moto ne transporte qu’un seul passager.',
    path: ['vehicle', 'seats'],
  });
export type RegisterInput = z.input<typeof registerSchema>;

export const loginSchema = z.object({
  phone: phoneSchema,
  password: z.string().min(1, 'Entrez votre mot de passe.'),
});
export type LoginInput = z.input<typeof loginSchema>;

export const refreshSchema = z.object({ refreshToken: z.string().min(10) });

export const updateProfileSchema = z.object({
  fullName: z.string().trim().min(3, 'Entrez votre nom complet.').max(80).optional(),
  /** Nouveau numéro : il sert aussi d'identifiant de connexion. */
  phone: phoneSchema.optional(),
  email: z.email('Adresse e-mail invalide.').optional(),
  vehicle: z
    .object({
      type: z.enum(['CAR', 'MOTO']),
      model: z.string().trim().min(2, 'Indiquez le modèle du véhicule.').max(60),
      plate: z.string().trim().min(3, 'Indiquez la plaque d’immatriculation.').max(20),
      seats: z.number().int().min(1).max(MAX_SEATS.CAR),
    })
    .optional(),
});
export type UpdateProfileInput = z.input<typeof updateProfileSchema>;

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Entrez votre mot de passe actuel.'),
    newPassword: passwordSchema,
  })
  .refine((v) => v.newPassword !== v.currentPassword, {
    message: 'Le nouveau mot de passe doit être différent de l’actuel.',
    path: ['newPassword'],
  });
export type ChangePasswordInput = z.input<typeof changePasswordSchema>;

/** Durée de validité du code de vérification envoyé par e-mail. */
export const EMAIL_CODE_TTL_MINUTES = 15;
/** Nombre d'essais avant qu'un nouveau code soit nécessaire. */
export const EMAIL_CODE_MAX_ATTEMPTS = 5;

export const verifyEmailSchema = z.object({
  code: z
    .string()
    .trim()
    .regex(/^\d{6}$/, 'Le code contient 6 chiffres.'),
});
export type VerifyEmailInput = z.input<typeof verifyEmailSchema>;

export const pointSchema = z.object({
  label: z.string().trim().min(2, 'Choisissez un lieu.').max(120),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});
export type PointInput = z.infer<typeof pointSchema>;

export const quoteSchema = z.object({
  origin: pointSchema,
  destination: pointSchema,
  vehicleType: z.enum(['CAR', 'MOTO']),
  tripType: z.enum(TripType).default('ONE_WAY'),
});
export type QuoteInput = z.input<typeof quoteSchema>;

export const createRequestSchema = z
  .object({
    /** Identifiant généré par l'app : plusieurs clics sur « Publier » ne créent qu'une demande. */
    clientRequestId: z.uuid(),
    origin: pointSchema,
    destination: pointSchema,
    departureAt: z.coerce.date(),
    tripType: z.enum(TripType).default('ONE_WAY'),
    /** Heure du retour, obligatoire pour une excursion aller-retour. */
    returnAt: z.coerce.date().optional(),
    vehicleType: z.enum(['CAR', 'MOTO']),
    seats: z.number().int().min(1).max(MAX_SEATS.CAR),
    priceMad: z.number().int('Le prix est en dirhams entiers.').positive().max(100000),
    note: z.string().trim().max(280).optional(),
  })
  .refine((v) => v.origin.label !== v.destination.label || v.origin.lat !== v.destination.lat, {
    message: 'Le départ et la destination doivent être différents.',
    path: ['destination'],
  })
  .refine((v) => v.seats <= MAX_SEATS[v.vehicleType], {
    message: 'Une moto ne transporte qu’un seul passager.',
    path: ['seats'],
  })
  .refine((v) => v.tripType !== 'ROUND_TRIP' || v.returnAt, {
    message: 'Choisissez l’heure du retour.',
    path: ['returnAt'],
  })
  .refine((v) => v.tripType !== 'ONE_WAY' || !v.returnAt, {
    message: 'Pas d’heure de retour pour un aller simple.',
    path: ['returnAt'],
  })
  .refine((v) => v.departureAt.getTime() > Date.now() - 5 * 60_000, {
    message: 'La date de départ ne peut pas être dans le passé.',
    path: ['departureAt'],
  });
export type CreateRequestInput = z.input<typeof createRequestSchema>;

export const requestFeedQuerySchema = z.object({
  vehicleType: z.enum(['CAR', 'MOTO']).optional(),
  near: z.string().trim().max(80).optional(),
  /** Position actuelle du conducteur : permet de calculer la distance jusqu'à chaque client. */
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  sort: z.enum(['departure', 'distance']).optional(),
});

export const locationSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});
export type LocationInput = z.infer<typeof locationSchema>;

export const routeQuerySchema = z.object({
  fromLat: z.coerce.number().min(-90).max(90),
  fromLng: z.coerce.number().min(-180).max(180),
  toLat: z.coerce.number().min(-90).max(90),
  toLng: z.coerce.number().min(-180).max(180),
});

export const reverseQuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
});

export const placeSearchQuerySchema = z.object({
  q: z.string().trim().min(2).max(120),
});

export const createOfferSchema = z.object({
  /** Égal au prix du client = acceptation ; supérieur = contre-proposition. */
  priceMad: z.number().int('Le prix est en dirhams entiers.').positive().max(100000),
  message: z.string().trim().max(200).optional(),
});
export type CreateOfferInput = z.input<typeof createOfferSchema>;

/** Message texte, ou position partagée (l'adresse est retrouvée par le serveur). */
export const sendMessageSchema = z.union([
  z.object({ body: z.string().trim().min(1, 'Le message est vide.').max(1000) }),
  z.object({
    location: z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) }),
  }),
]);

/** Jeton de notification Expo : « ExponentPushToken[...] ». */
export const pushTokenSchema = z.object({
  token: z.string().regex(/^Expo(nent)?PushToken\[[^\]]+\]$/, 'Jeton de notification invalide.'),
  platform: z.enum(['ios', 'android']).optional(),
});

/** Texte court d'un message pour une notification. */
export function messagePreview(kind: 'TEXT' | 'IMAGE' | 'VIDEO' | 'LOCATION', body: string): string {
  if (kind === 'IMAGE') return 'Photo';
  if (kind === 'VIDEO') return 'Vidéo';
  if (kind === 'LOCATION') return 'Position partagée';
  return body.length > 120 ? `${body.slice(0, 117)}…` : body;
}

/** Taille maximale d'une photo ou d'une vidéo envoyée dans la messagerie. */
export const CHAT_IMAGE_MAX_MB = 10;
export const CHAT_VIDEO_MAX_MB = 50;
/** Durée maximale d'une vidéo choisie dans la galerie. */
export const CHAT_VIDEO_MAX_SECONDS = 60;

export const createReviewSchema = z.object({
  stars: z.number().int().min(1, 'Choisissez une note.').max(5),
  comment: z.string().trim().max(300).optional(),
});
export type CreateReviewInput = z.input<typeof createReviewSchema>;

export const pricingSettingsSchema = z.object({
  dieselPriceMad: z.number().positive().max(100),
  gasolinePriceMad: z.number().positive().max(100),
  carConsumptionL100: z.number().positive().max(40),
  motoConsumptionL100: z.number().positive().max(20),
  driverMarginFactor: z.number().min(1).max(5),
  carBaseFareMad: z.number().min(0).max(1000),
  motoBaseFareMad: z.number().min(0).max(1000),
  commissionRate: z.number().min(0).max(0.5),
});

/** Décision de l'admin sur un permis : un refus porte toujours un motif, que le conducteur verra. */
export const reviewLicenseSchema = z.discriminatedUnion('decision', [
  z.object({ decision: z.literal('APPROVED') }),
  z.object({
    decision: z.literal('REJECTED'),
    reason: z.enum(LicenseRejectReason, 'Choisissez un motif de refus.'),
  }),
]);
export type ReviewLicenseInput = z.input<typeof reviewLicenseSchema>;
export const setUserActiveSchema = z.object({ isActive: z.boolean() });

export const topUpSchema = z.object({
  amountMad: z
    .number()
    .int('Le montant doit être un nombre entier de dirhams.')
    .min(TOPUP_MIN_MAD, `Le montant minimum est de ${TOPUP_MIN_MAD} MAD.`)
    .max(TOPUP_MAX_MAD, 'Le montant maximum est de 1 000 MAD.'),
  idempotencyKey: z.uuid(),
});
export type TopUpInput = z.input<typeof topUpSchema>;

export const adjustWalletSchema = z.object({
  amountMad: z
    .number()
    .refine((v) => toCentimes(v) !== 0, 'Indiquez un montant différent de zéro.')
    .refine((v) => Math.abs(v) <= ADJUST_MAX_MAD, 'Le montant ne peut pas dépasser 5 000 MAD.')
    // Tolère l'erreur de virgule flottante : 10.55 * 100 = 1055.0000000000002.
    .refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, 'Deux chiffres après la virgule au maximum.'),
  note: z
    .string()
    .trim()
    .min(3, 'Indiquez le motif (3 caractères au moins).')
    .max(200, 'Le motif est trop long (200 caractères au maximum).'),
});
export type AdjustWalletInput = z.input<typeof adjustWalletSchema>;
