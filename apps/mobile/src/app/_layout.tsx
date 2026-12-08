import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { BackButton } from '@/components/back-button';
import { ApiError } from '@/lib/api';
import { AuthProvider, useAuth } from '@/providers/auth';
import { MessageBanner } from '@/components/message-banner';
import { NotificationsBridge } from '@/providers/notifications';
import { RealtimeProvider } from '@/providers/realtime';
import { colors, fonts } from '@/theme/tokens';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            // Pas de nouvelle tentative sur une erreur d'autorisation ou de validation.
            retry: (count, err) => !(err instanceof ApiError && err.status >= 400 && err.status < 500) && count < 2,
            staleTime: 10_000,
          },
        },
      }),
  );
  // Uber Move (MCKL) : seules les graisses Medium et Bold sont disponibles.
  const [fontsLoaded] = useFonts({
    'UberMove-Medium': require('@/assets/fonts/UberMove-Medium.otf'),
    'UberMove-Bold': require('@/assets/fonts/UberMove-Bold.otf'),
  });

  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <RealtimeProvider>
          <StatusBar style="dark" />
          {fontsLoaded ? (
            <>
              <Navigation />
              <MessageBanner />
              {Platform.OS !== 'web' ? <NotificationsBridge /> : null}
            </>
          ) : null}
        </RealtimeProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
}

function Navigation() {
  const { user, restoring } = useAuth();

  useEffect(() => {
    if (!restoring) void SplashScreen.hideAsync();
  }, [restoring]);

  if (restoring) return null;
  const role = user?.role;

  return (
    <Stack
      screenOptions={({ navigation }) => ({
        // Toujours une flèche retour : sans écran précédent (page rechargée, notification), elle ramène à l'accueil.
        ...(navigation.canGoBack() ? null : { headerLeft: () => <BackButton /> }),
        headerShadowVisible: false,
        headerStyle: { backgroundColor: colors.lime },
        headerTintColor: colors.ink,
        headerTitleStyle: { fontFamily: fonts.display, fontSize: 18 },
        headerBackButtonDisplayMode: 'minimal',
        contentStyle: { backgroundColor: colors.lime },
      })}
    >
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Protected guard={!user}>
        <Stack.Screen name="(auth)" options={{ headerShown: false }} />
      </Stack.Protected>
      <Stack.Protected guard={role === 'CLIENT'}>
        <Stack.Screen name="client" options={{ headerShown: false }} />
        {/* La photo du lieu monte jusqu'en haut de l'écran, avec son propre bouton retour. */}
        <Stack.Screen name="spot/[id]" options={{ headerShown: false, title: 'Découvrir' }} />
      </Stack.Protected>
      <Stack.Protected guard={role === 'DRIVER'}>
        <Stack.Screen name="driver" options={{ headerShown: false }} />
        <Stack.Screen name="license" options={{ title: 'Vérifier mon permis' }} />
        <Stack.Screen name="wallet/history" options={{ title: 'Mon solde' }} />
        <Stack.Screen name="wallet/top-up" options={{ title: 'Recharger', presentation: 'modal', headerLeft: () => <BackButton icon="close" /> }} />
      </Stack.Protected>
      <Stack.Protected guard={role === 'ADMIN'}>
        <Stack.Screen name="admin" options={{ headerShown: false }} />
        <Stack.Screen name="driver-wallet/[id]" options={{ title: 'Solde du conducteur' }} />
        <Stack.Screen name="admin-spot/[id]" options={{ title: 'Lieu' }} />
      </Stack.Protected>
      <Stack.Protected guard={!!user}>
        <Stack.Screen name="request/[id]" options={{ title: 'Détails de la course' }} />
        <Stack.Screen name="chat/[id]" options={{ title: 'Messages' }} />
        <Stack.Screen name="person/[id]" options={{ title: 'Profil' }} />
        <Stack.Screen name="review/[id]" options={{ title: 'Noter la course', presentation: 'modal', headerLeft: () => <BackButton icon="close" /> }} />
      </Stack.Protected>
    </Stack>
  );
}
