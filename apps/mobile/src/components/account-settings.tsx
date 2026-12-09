import {
  changePasswordSchema,
  MAX_SEATS,
  updateProfileSchema,
  type AuthResponse,
  type MeDto,
} from '@soussdrive/shared';
import { useState } from 'react';
import { View } from 'react-native';
import { api, ApiError, session } from '@/lib/api';
import { fieldErrors } from '@/lib/form';
import { formatPhone, formatPhoneInput } from '@/lib/format';
import { useAuth } from '@/providers/auth';
import { colors, space } from '@/theme/tokens';
import { Stepper } from './pickers';
import { Button, Card, ErrorText, Field, T } from './ui';

/**
 * « Mon compte » : modifier son nom, son numéro (et son véhicule pour un conducteur), puis son mot de passe.
 * Chaque bloc reste replié tant qu'on ne le touche pas, pour garder le profil lisible.
 */
export function AccountSettings({ user }: { user: MeDto }) {
  const [open, setOpen] = useState<'info' | 'password' | null>(null);
  return (
    <Card style={{ gap: space.sm }}>
      <T variant="smallStrong" color={colors.stone}>
        Mon compte
      </T>
      {open === 'info' ? (
        <InfoForm user={user} onDone={() => setOpen(null)} />
      ) : (
        <Button label="Modifier mes informations" kind="ghost" icon="create-outline" onPress={() => setOpen('info')} />
      )}
      {open === 'password' ? (
        <PasswordForm onDone={() => setOpen(null)} />
      ) : (
        <Button label="Changer le mot de passe" kind="ghost" icon="key-outline" onPress={() => setOpen('password')} />
      )}
    </Card>
  );
}

function InfoForm({ user, onDone }: { user: MeDto; onDone: () => void }) {
  const { setUser } = useAuth();
  const v = user.vehicle;
  const [fullName, setFullName] = useState(user.fullName);
  const [phone, setPhone] = useState(formatPhone(user.phone));
  const [model, setModel] = useState(v?.model ?? '');
  const [plate, setPlate] = useState(v?.plate ?? '');
  const [seats, setSeats] = useState(v?.seats ?? 1);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setError(null);
    const body = {
      fullName,
      phone,
      ...(v ? { vehicle: { type: v.type, model, plate, seats: v.type === 'MOTO' ? 1 : seats } } : {}),
    };
    const parsed = updateProfileSchema.safeParse(body);
    if (!parsed.success) {
      // Les erreurs du véhicule arrivent sous « vehicle.model » : on garde le dernier segment.
      const raw = fieldErrors(parsed.error);
      return setErrors(Object.fromEntries(Object.entries(raw).map(([k, m]) => [k.split('.').pop()!, m])));
    }
    setErrors({});
    setBusy(true);
    try {
      setUser(await api<MeDto>('/users/me', { method: 'PATCH', body: parsed.data }));
      onDone();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'L’enregistrement a échoué. Réessayez.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: space.md }}>
      <Field label="Nom complet" value={fullName} onChangeText={setFullName} autoComplete="name" error={errors.fullName} />
      <Field
        label="Numéro de téléphone"
        value={phone}
        onChangeText={(t) => setPhone(formatPhoneInput(t))}
        maxLength={18}
        keyboardType="phone-pad"
        autoComplete="tel"
        hint="Il sert à vous connecter : utilisez le nouveau numéro la prochaine fois."
        error={errors.phone}
      />
      {v ? (
        <>
          <Field label="Modèle du véhicule" value={model} onChangeText={setModel} error={errors.model} />
          <Field
            label="Plaque d’immatriculation"
            value={plate}
            onChangeText={setPlate}
            autoCapitalize="characters"
            error={errors.plate}
          />
          {v.type === 'CAR' ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
              <T variant="smallStrong">Places passagers</T>
              <Stepper label="places passagers" value={seats} onChange={setSeats} min={1} max={MAX_SEATS.CAR} />
            </View>
          ) : null}
        </>
      ) : null}
      {error ? <ErrorText>{error}</ErrorText> : null}
      <Button label="Enregistrer" onPress={save} loading={busy} />
      <Button label="Annuler" kind="ghost" onPress={onDone} disabled={busy} />
    </View>
  );
}

function PasswordForm({ onDone }: { onDone: () => void }) {
  const { setUser } = useAuth();
  const [currentPassword, setCurrent] = useState('');
  const [newPassword, setNew] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setError(null);
    const parsed = changePasswordSchema.safeParse({ currentPassword, newPassword });
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    setBusy(true);
    try {
      // Les autres appareils sont déconnectés ; celui-ci reçoit de nouveaux jetons.
      const auth = await api<AuthResponse>('/auth/password', { body: parsed.data });
      await session.save(auth);
      setUser(auth.user);
      setDone(true);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Le changement a échoué. Réessayez.');
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <View style={{ gap: space.sm }}>
        <T variant="small" color={colors.argan}>
          Mot de passe changé. Vos autres appareils devront se reconnecter (dans 15 minutes au plus).
        </T>
        <Button label="Fermer" kind="ghost" onPress={onDone} />
      </View>
    );
  }

  return (
    <View style={{ gap: space.md }}>
      <Field
        label="Mot de passe actuel"
        value={currentPassword}
        onChangeText={setCurrent}
        secureTextEntry
        autoComplete="current-password"
        textContentType="password"
        error={errors.currentPassword}
      />
      <Field
        label="Nouveau mot de passe"
        value={newPassword}
        onChangeText={setNew}
        secureTextEntry
        autoComplete="new-password"
        textContentType="newPassword"
        hint="8 caractères minimum."
        error={errors.newPassword}
        onSubmitEditing={save}
      />
      {error ? <ErrorText>{error}</ErrorText> : null}
      <Button label="Changer le mot de passe" onPress={save} loading={busy} />
      <Button label="Annuler" kind="ghost" onPress={onDone} disabled={busy} />
    </View>
  );
}
