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

export default function Login() {
  const { signIn } = useAuth();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setFormError(null);
    const parsed = loginSchema.safeParse({ phone, password });
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    setBusy(true);
    try {
      await signIn({ phone, password });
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
        onSubmitEditing={submit}
      />
      {formError ? <ErrorText>{formError}</ErrorText> : null}
      <Button label="Se connecter" onPress={submit} loading={busy} />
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
    </Screen>
  );
}
