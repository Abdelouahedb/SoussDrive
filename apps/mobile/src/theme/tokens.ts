/**
 * Identité visuelle SoussDrive.
 * Palette tirée de la région : l'indigo des tissages amazighs, le safran de Taliouine,
 * le vert de l'arganier, la chaux des murs. Le safran est réservé à l'argent et à l'action principale.
 */
export const colors = {
  /** Indigo nuit : texte principal, en-têtes, barre d'onglets. */
  ink: '#14213D',
  inkSoft: '#2B3A5C',
  /** Safran : prix et bouton principal. */
  saffron: '#F2A900',
  saffronSoft: '#FFF1C7',
  /** Argan : succès, course confirmée, gains. */
  argan: '#2F6B4F',
  arganSoft: '#E2F0E8',
  /** Grenade : erreurs et actions destructives. */
  pomegranate: '#B3261E',
  pomegranateSoft: '#FBE4E2',
  /** Chaux : fond des écrans. */
  lime: '#F5F6F8',
  surface: '#FFFFFF',
  /** Pierre : texte secondaire. */
  stone: '#5B6478',
  stoneLight: '#8A92A3',
  line: '#E1E4EA',
  white: '#FFFFFF',
} as const;

export const fonts = {
  display: 'BricolageGrotesque_700Bold',
  displayHeavy: 'BricolageGrotesque_800ExtraBold',
  displayMedium: 'BricolageGrotesque_600SemiBold',
  body: 'Manrope_500Medium',
  bodyRegular: 'Manrope_400Regular',
  bodyStrong: 'Manrope_700Bold',
  bodySemi: 'Manrope_600SemiBold',
} as const;

/** Échelle typographique (ratio ~1,25). */
export const type = {
  price: { fontFamily: fonts.displayHeavy, fontSize: 48, lineHeight: 52, letterSpacing: -1.5 },
  h1: { fontFamily: fonts.display, fontSize: 30, lineHeight: 36, letterSpacing: -0.6 },
  h2: { fontFamily: fonts.display, fontSize: 22, lineHeight: 28, letterSpacing: -0.3 },
  h3: { fontFamily: fonts.displayMedium, fontSize: 18, lineHeight: 24 },
  body: { fontFamily: fonts.body, fontSize: 16, lineHeight: 24 },
  bodyStrong: { fontFamily: fonts.bodyStrong, fontSize: 16, lineHeight: 24 },
  small: { fontFamily: fonts.body, fontSize: 14, lineHeight: 20 },
  smallStrong: { fontFamily: fonts.bodyStrong, fontSize: 14, lineHeight: 20 },
  caption: { fontFamily: fonts.bodySemi, fontSize: 12, lineHeight: 16 },
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const;

/** Rayons selon la hiérarchie : les éléments interactifs sont plus arrondis que les surfaces. */
export const radius = { sm: 8, md: 14, lg: 20, pill: 999 } as const;
