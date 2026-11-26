import { computeMinPrice, DEFAULT_PRICING, estimateRoadKm, SOUSS_PLACES } from '@soussdrive/shared';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Button, T } from '@/components/ui';
import { usePricingSettings } from '@/hooks/api-hooks';
import { formatKm } from '@/lib/format';
import { colors, radius, space } from '@/theme/tokens';

const AGADIR = SOUSS_PLACES.find((p) => p.id === 'agadir')!;
const TAROUDANT = SOUSS_PLACES.find((p) => p.id === 'taroudant')!;

/**
 * Accueil : on montre tout de suite ce qui distingue SoussDrive, à savoir que c'est le passager
 * qui fixe le prix, jamais en dessous du coût du carburant.
 */
export default function Welcome() {
  const { data: settings } = usePricingSettings();
  const km = estimateRoadKm(AGADIR, TAROUDANT);
  const { minPriceMad } = computeMinPrice(km, 'CAR', settings ?? DEFAULT_PRICING);

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.top}>
        <T variant="h3" color={colors.saffron}>
          SoussDrive
        </T>
        <T variant="h1" color={colors.white} style={styles.headline}>
          Vous fixez le prix. Un conducteur l’accepte.
        </T>
        <T variant="body" color="#C9D1E3" style={{ maxWidth: 340 }}>
          Covoiturage entre Agadir, Taroudant, Tiznit et tout le Souss. Le prix ne descend jamais sous le coût
          du carburant du trajet.
        </T>
      </View>

      <View
        style={styles.sample}
        accessibilityLabel={`Exemple : Agadir vers Taroudant en voiture, prix minimum estimé ${minPriceMad} dirhams`}
      >
        <View style={{ gap: 2, flex: 1 }}>
          <T variant="caption" color={colors.stone}>
            Exemple en voiture
          </T>
          <T variant="h3">Agadir → Taroudant</T>
          <T variant="small" color={colors.stone}>
            environ {formatKm(km)}, prix minimum estimé
          </T>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          <T variant="price" style={{ fontSize: 40, lineHeight: 44 }}>
            {minPriceMad}
          </T>
          <T variant="smallStrong">MAD</T>
        </View>
      </View>

      <View style={styles.actions}>
        <Button label="Créer un compte" onPress={() => router.push('/register')} />
        <Button
          label="J’ai déjà un compte"
          kind="onDark"
          onPress={() => router.push('/login')}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.ink, padding: space.xl, justifyContent: 'space-between' },
  top: { gap: space.lg, marginTop: space.xxl },
  headline: { fontSize: 40, lineHeight: 44, letterSpacing: -1.2 },
  sample: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: space.xl,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    gap: space.lg,
  },
  actions: { gap: space.md },
});
