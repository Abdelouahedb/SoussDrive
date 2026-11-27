import { loginSchema } from '@soussdrive/shared';
import { Link } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Button, ErrorText, Field, Screen, T } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { fieldErrors } from '@/lib/form';
import { formatPhoneInput } from '@/lib/format';
import { useAuth } from '@/providers/auth';
import { colors, space } from '@/theme/tokens';

/**
 * Connexion rapide aux comptes de démonstration (voir apps/api/prisma/seed.ts).
 * Seulement en développement : ces boutons n'existent pas dans une version publiée.
 * À retirer avant la mise en production.
 */
const DEV_ACCOUNTS = __DEV__
  ? [
      { label: 'Admin', phone: '06 00 00 00 01', icon: 'shield-checkmark-outline' as const },
      { label: 'Conducteur (Hassan)', phone: '06 00 00 00 10', icon: 'car-outline' as const },
      { label: 'Client (Salma)', phone: '06 00 00 00 02', icon: 'person-outline' as const },
    ]
  : [];
const DEV_PASSWORD = 'soussdrive123';

export default function Login() {
  const { signIn } = useAuth();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (creds = { phone, password }) => {
    setFormError(null);
    const parsed = loginSchema.safeParse(creds);
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    setBusy(true);
    try {
      await signIn(creds);
    } catch (e) {
      setFormError(e instanceof ApiError ? e.message : 'La connexion a échoué. Réessayez.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen edges={[]}>
      <T variant="body" color={colors.stone}>
        Connectez-vous avec le numéro de téléphone utilisé à l’inscription.
      </T>
      <Field
        label="Numéro de téléphone"
        value={phone}
        onChangeText={(v) => setPhone(formatPhoneInput(v))}
        maxLength={18}
        keyboardType="phone-pad"
        autoComplete="tel"
        textContentType="telephoneNumber"
        placeholder="06 12 34 56 78"
        error={errors.phone}
      />
      <Field
        label="Mot de passe"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="current-password"
        textContentType="password"
        error={errors.password}
        onSubmitEditing={() => submit()}
      />
      {formError ? <ErrorText>{formError}</ErrorText> : null}
      <Button label="Se connecter" onPress={() => submit()} loading={busy} />
      <View style={{ flexDirection: 'row', gap: space.xs, justifyContent: 'center' }}>
        <T variant="small" color={colors.stone}>
          Pas encore de compte ?
        </T>
        <Link href="/register" replace>
          <T variant="smallStrong" style={{ textDecorationLine: 'underline' }}>
            Créer un compte
          </T>
        </Link>
      </View>
      {DEV_ACCOUNTS.length > 0 ? (
        <View style={{ gap: space.sm, marginTop: space.lg }}>
          <T variant="caption" color={colors.stone} style={{ textAlign: 'center' }}>
            Connexion rapide (développement)
          </T>
          {DEV_ACCOUNTS.map((a) => (
            <Button
              key={a.phone}
              kind="secondary"
              icon={a.icon}
              label={a.label}
              disabled={busy}
              onPress={() => submit({ phone: a.phone, password: DEV_PASSWORD })}
            />
          ))}
        </View>
      ) : null}
    </Screen>
  );
}
