import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import type { ComponentProps } from 'react';
import { colors, fonts } from '@/theme/tokens';

type Icon = ComponentProps<typeof Ionicons>['name'];

/** Barre d'onglets commune aux trois espaces (client, conducteur, admin). */
export function RoleTabs({ tabs }: { tabs: { name: string; title: string; icon: Icon; badge?: number }[] }) {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.ink,
        tabBarInactiveTintColor: colors.stoneLight,
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.line, height: 64, paddingTop: 6 },
        tabBarLabelStyle: { fontFamily: fonts.bodySemi, fontSize: 12 },
        sceneStyle: { backgroundColor: colors.lime },
      }}
    >
      {tabs.map((t) => (
        <Tabs.Screen
          key={t.name}
          name={t.name}
          options={{
            title: t.title,
            tabBarBadge: t.badge ? t.badge : undefined,
            tabBarBadgeStyle: { backgroundColor: colors.saffron, color: colors.ink, fontFamily: fonts.bodyStrong },
            tabBarIcon: ({ color, focused }) => (
              <Ionicons name={focused ? t.icon : (`${t.icon}-outline` as Icon)} size={24} color={color as string} />
            ),
          }}
        />
      ))}
    </Tabs>
  );
}
