import { Stack } from 'expo-router';
import { BackButton } from '@/components/back-button';
import { colors, fonts } from '@/theme/tokens';

export default function AuthLayout() {
  return (
    <Stack
      screenOptions={({ navigation }) => ({
        // Connexion ouverte directement (lien, page rechargée) : la flèche ramène à l'accueil.
        ...(navigation.canGoBack() ? null : { headerLeft: () => <BackButton fallback="/welcome" /> }),
        headerShadowVisible: false,
        headerStyle: { backgroundColor: colors.lime },
        headerTintColor: colors.ink,
        headerTitleStyle: { fontFamily: fonts.display, fontSize: 18 },
        headerBackButtonDisplayMode: 'minimal',
        contentStyle: { backgroundColor: colors.lime },
      })}
    >
      <Stack.Screen name="welcome" options={{ headerShown: false }} />
      <Stack.Screen name="login" options={{ title: 'Connexion' }} />
      <Stack.Screen name="register" options={{ title: 'Créer un compte' }} />
    </Stack>
  );
}
