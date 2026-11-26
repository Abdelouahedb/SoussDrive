import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { Tabs } from 'expo-router';
import type { ComponentProps } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { T } from '@/components/ui';
import { colors, fonts, radius, space } from '@/theme/tokens';

type Icon = ComponentProps<typeof Ionicons>['name'];
type TabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

export interface TabDef {
  name: string;
  title: string;
  icon: Icon;
  /** Nombre d'éléments qui attendent une action (offres reçues, course à démarrer…). */
  badge?: number;
}

/** Barre d'onglets commune aux trois espaces (client, conducteur, admin). */
export function RoleTabs({ tabs }: { tabs: TabDef[] }) {
  return (
    <Tabs
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.lime } }}
      tabBar={(props) => <TabBar {...props} tabs={tabs} />}
    >
      {tabs.map((t) => (
        <Tabs.Screen key={t.name} name={t.name} options={{ title: t.title }} />
      ))}
    </Tabs>
  );
}

/**
 * Barre maison : elle tient compte de la zone de l'indicateur d'accueil sur iPhone,
 * l'onglet actif est signalé par une pastille indigo derrière l'icône, et les pastilles
 * safran indiquent ce qui attend l'utilisateur.
 */
function TabBar({ state, emitter, navigateToTab, tabs }: TabBarProps & { tabs: TabDef[] }) {
  const insets = useSafeAreaInsets();

  return (
    <View style={[styles.bar, { paddingBottom: Math.max(insets.bottom, space.sm) }]} accessibilityRole="tablist">
      {state.routes.map((route, index) => {
        const tab = tabs.find((t) => t.name === route.name);
        if (!tab) return null;
        const focused = state.index === index;
        const badge = tab.badge && tab.badge > 0 ? (tab.badge > 9 ? '9+' : String(tab.badge)) : null;

        const onPress = () => {
          const event = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!focused && !event.defaultPrevented) {
            if (Platform.OS !== 'web') void Haptics.selectionAsync();
            navigateToTab(route.key);
          }
        };

        return (
          <Pressable
            key={route.key}
            onPress={onPress}
            onLongPress={() => emitter.emit({ type: 'tabLongPress', target: route.key })}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={badge ? `${tab.title}, ${badge} en attente` : tab.title}
            style={styles.item}
          >
            <View style={[styles.pill, focused && styles.pillActive]}>
              <Ionicons
                name={focused ? tab.icon : (`${tab.icon}-outline` as Icon)}
                size={22}
                color={focused ? colors.white : colors.stone}
              />
              {badge ? (
                <View style={styles.badge}>
                  <T variant="caption" color={colors.ink} style={styles.badgeText}>
                    {badge}
                  </T>
                </View>
              ) : null}
            </View>
            <T
              variant="caption"
              color={focused ? colors.ink : colors.stone}
              style={{ fontFamily: focused ? fonts.bodyStrong : fonts.body }}
              numberOfLines={1}
            >
              {tab.title}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: colors.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
    paddingTop: space.sm,
    paddingHorizontal: space.sm,
  },
  item: { flex: 1, alignItems: 'center', gap: 4, minHeight: 52 },
  pill: {
    width: 60,
    height: 32,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillActive: { backgroundColor: colors.ink },
  badge: {
    position: 'absolute',
    top: -4,
    right: 6,
    minWidth: 18,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: colors.saffron,
    borderWidth: 2,
    borderColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: { fontSize: 10, lineHeight: 12, letterSpacing: 0 },
});
