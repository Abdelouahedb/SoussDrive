import { Ionicons } from '@expo/vector-icons';
import { EMAIL_CODE_TTL_MINUTES, type MeDto } from '@soussdrive/shared';
import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { api, ApiError } from '@/lib/api';
import { useAuth } from '@/providers/auth';
import { colors, fonts, radius } from '@/theme/tokens';
import { Button, Card, ErrorText, Field, Pill, T } from './ui';

/** Petit badge affiché à côté du nom d'une personne qui a vérifié son e-mail. */
export function VerifiedEmailBadge() {
  return (
    <View style={styles.badge} accessibilityLabel="E-mail vérifié">
      <Ionicons name="checkmark-circle" size={14} color={colors.argan} />
      <T variant="caption" color={colors.argan}>
        E-mail vérifié
      </T>
    </View>
  );
}

function messageOf(e: unknown, fallback: string) {
  return e instanceof ApiError ? e.message : fallback;
}

/**
 * Carte du profil : ajouter une adresse, saisir le code reçu, renvoyer un code.
 * La vérification est facultative : elle ajoute seulement le badge.
 */
export function EmailVerificationCard({ user }: { user: MeDto }) {
  const { setUser } = useAuth();
  const [editing, setEditing] = useState(false);
  const [email, setEmail] = useState(user.email ?? '');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'save' | 'verify' | 'resend' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  if (user.emailVerified && !editing) {
    return (
      <Card>
        <View style={styles.between}>
          <T variant="smallStrong" color={colors.stone}>
            Adresse e-mail
          </T>
          <Pill tone="argan" label="Vérifiée" />
        </View>
        <T variant="bodyStrong">{user.email}</T>
        <Button label="Changer d’adresse" kind="ghost" onPress={() => setEditing(true)} />
      </Card>
    );
  }

  const save = async () => {
    setError(null);
    setInfo(null);
    setBusy('save');
    try {
      const me = await api<MeDto>('/users/me', { method: 'PATCH', body: { email: email.trim() } });
      setUser(me);
      setEditing(false);
      setCode('');
      setInfo(`Code envoyé à ${me.email}.`);
    } catch (e) {
      setError(messageOf(e, 'L’adresse n’a pas pu être enregistrée.'));
    } finally {
      setBusy(null);
    }
  };

  const verify = async () => {
    setError(null);
    setInfo(null);
    setBusy('verify');
    try {
      setUser(await api<MeDto>('/users/me/email/verify', { body: { code } }));
      setCode('');
    } catch (e) {
      setError(messageOf(e, 'La vérification a échoué.'));
    } finally {
      setBusy(null);
    }
  };

  const resend = async () => {
    setError(null);
    setInfo(null);
    setBusy('resend');
    try {
      await api('/users/me/email/send-code', { method: 'POST' });
      setInfo(`Nouveau code envoyé à ${user.email}.`);
    } catch (e) {
      setError(messageOf(e, 'Le code n’a pas pu être envoyé.'));
    } finally {
      setBusy(null);
    }
  };

  // Pas encore d'adresse, ou changement d'adresse en cours.
  if (!user.email || editing) {
    return (
      <Card>
        <T variant="smallStrong" color={colors.stone}>
          Adresse e-mail
        </T>
        <T variant="small" color={colors.stone}>
          Facultatif. Une adresse vérifiée ajoute le badge « E-mail vérifié » sur votre profil.
        </T>
        <Field
          label="E-mail"
          value={email}
          onChangeText={setEmail}
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
          placeholder="nom@exemple.ma"
        />
        {error ? <ErrorText>{error}</ErrorText> : null}
        <Button label="Recevoir un code" kind="secondary" onPress={save} loading={busy === 'save'} disabled={!email.trim()} />
        {editing ? <Button label="Annuler" kind="ghost" onPress={() => setEditing(false)} /> : null}
      </Card>
    );
  }

  // Adresse renseignée mais pas encore vérifiée : saisie du code.
  return (
    <Card style={{ borderColor: colors.saffron, borderWidth: 1.5 }}>
      <View style={styles.between}>
        <T variant="smallStrong" color={colors.stone}>
          Adresse e-mail
        </T>
        <Pill tone="saffron" label="À vérifier" />
      </View>
      <T variant="bodyStrong">{user.email}</T>
      <T variant="small" color={colors.stone}>
        Saisissez le code à 6 chiffres reçu par e-mail. Il est valable {EMAIL_CODE_TTL_MINUTES} minutes.
      </T>
      <TextInput
        value={code}
        onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))}
        keyboardType="number-pad"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        maxLength={6}
        placeholder="000000"
        placeholderTextColor={colors.line}
        accessibilityLabel="Code de vérification à 6 chiffres"
        style={styles.code}
        onSubmitEditing={() => code.length === 6 && verify()}
      />
      {error ? <ErrorText>{error}</ErrorText> : null}
      {info ? (
        <T variant="small" color={colors.argan}>
          {info}
        </T>
      ) : null}
      <Button label="Vérifier mon e-mail" onPress={verify} loading={busy === 'verify'} disabled={code.length !== 6} />
      <Button label="Renvoyer le code" kind="ghost" onPress={resend} loading={busy === 'resend'} />
      <Button label="Changer d’adresse" kind="ghost" onPress={() => setEditing(true)} />
    </Card>
  );
}

const styles = StyleSheet.create({
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  between: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  code: {
    minHeight: 64,
    borderRadius: radius.md,
    borderWidth: 1.5,
    borderColor: colors.ink,
    backgroundColor: colors.surface,
    fontFamily: fonts.display,
    fontSize: 30,
    letterSpacing: 10,
    textAlign: 'center',
    color: colors.ink,
  },
});
