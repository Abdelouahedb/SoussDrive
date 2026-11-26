import { NativeTabs } from 'expo-router/native-tabs';
import { colors, fonts } from '@/theme/tokens';
import { badgeText, type TabDef } from './tabs.types';

export type { TabDef } from './tabs.types';

/**
 * Barre d'onglets iOS : c'est la vraie barre du système (UITabBarController), via les « native tabs »
 * d'Expo Router. Sur iOS 26 et plus, le système la dessine en Liquid Glass : verre translucide qui
 * réfracte le contenu, se teinte selon ce qui passe dessous et se réduit quand on fait défiler vers le bas.
 * Sur les iOS plus anciens, c'est la barre floutée classique.
 * Android et le web gardent la barre maison de tabs.tsx.
 */
export function RoleTabs({ tabs }: { tabs: TabDef[] }) {
  return (
    <NativeTabs
      // Couleur de l'onglet actif (icône et libellé).
      tintColor={colors.ink}
      iconColor={{ default: colors.stone, selected: colors.ink }}
      labelStyle={{
        default: { fontFamily: fonts.body, fontSize: 11, color: colors.stone },
        selected: { fontFamily: fonts.bodyStrong, fontSize: 11, color: colors.ink },
      }}
      badgeBackgroundColor={colors.saffron}
      // Liquid Glass (iOS 26+) : la barre se réduit en défilant vers le bas et revient en remontant.
      minimizeBehavior="onScrollDown"
    >
      {tabs.map((t) => {
        const badge = badgeText(t.badge);
        return (
          <NativeTabs.Trigger key={t.name} name={t.name}>
            <NativeTabs.Trigger.Label>{t.title}</NativeTabs.Trigger.Label>
            <NativeTabs.Trigger.Icon sf={t.sf} />
            {badge ? <NativeTabs.Trigger.Badge>{badge}</NativeTabs.Trigger.Badge> : null}
          </NativeTabs.Trigger>
        );
      })}
    </NativeTabs>
  );
}
