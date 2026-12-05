import { Ionicons } from '@expo/vector-icons';
import { MAX_SEATS, registerSchema, type VehicleType } from '@soussdrive/shared';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Stepper } from '@/components/pickers';
import { Button, ErrorText, Field, Screen, Segmented, T, type IconName } from '@/components/ui';
import { ApiError } from '@/lib/api';
import { fieldErrors } from '@/lib/form';
import { formatPhoneInput } from '@/lib/format';
import { useAuth } from '@/providers/auth';
import { colors, radius, space } from '@/theme/tokens';

type Role = 'CLIENT' | 'DRIVER';

const ROLES: { value: Role; title: string; body: string; icon: IconName }[] = [
  { value: 'CLIENT', title: 'Je cherche une course', body: 'Je publie mon trajet et mon prix.', icon: 'person' },
  { value: 'DRIVER', title: 'Je conduis', body: 'Je réponds aux demandes des passagers.', icon: 'car' },
];

export default function Register() {
  const { signUp } = useAuth();
  const [role, setRole] = useState<Role>('CLIENT');
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [vehicleType, setVehicleType] = useState<VehicleType>('CAR');
  const [model, setModel] = useState('');
  const [plate, setPlate] = useState('');
  const [seats, setSeats] = useState(3);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    setFormError(null);
    const input = {
      fullName,
      phone,
      email,
      password,
      role,
      vehicle:
        role === 'DRIVER'
          ? { type: vehicleType, model, plate, seats: vehicleType === 'MOTO' ? 1 : seats }
          : undefined,
    };
    const parsed = registerSchema.safeParse(input);
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    setBusy(true);
    try {
      await signUp(input);
    } catch (e) {
      setFormError(e instanceof ApiError ? e.message : 'L’inscription a échoué. Réessayez.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen edges={[]}>
      <View style={{ gap: space.sm }} accessibilityRole="radiogroup" accessibilityLabel="Type de compte">
        {ROLES.map((r) => {
          const active = r.value === role;
          return (
            <Pressable
              key={r.value}
              accessibilityRole="radio"
              accessibilityState={{ checked: active }}
              onPress={() => setRole(r.value)}
              style={[styles.role, active && styles.roleActive]}
            >
              <Ionicons name={r.icon} size={24} color={active ? colors.saffron : colors.ink} />
              <View style={{ flex: 1 }}>
                <T variant="bodyStrong" color={active ? colors.white : colors.ink}>
                  {r.title}
                </T>
                <T variant="small" color={active ? '#C9D1E3' : colors.stone}>
                  {r.body}
                </T>
              </View>
              <Ionicons
                name={active ? 'radio-button-on' : 'radio-button-off'}
                size={22}
                color={active ? colors.saffron : colors.stoneLight}
              />
            </Pressable>
          );
        })}
      </View>

      <Field label="Nom complet" value={fullName} onChangeText={setFullName} autoComplete="name" error={errors.fullName} />
      <Field
        label="Numéro de téléphone"
        value={phone}
        onChangeText={(v) => setPhone(formatPhoneInput(v))}
        maxLength={18}
        keyboardType="phone-pad"
        autoComplete="tel"
        placeholder="06 12 34 56 78"
        hint="Il sert à vous connecter. Il n’est montré qu’à la personne avec qui vous faites la course."
        error={errors.phone}
      />
      <Field
        label="E-mail (facultatif)"
        value={email}
        onChangeText={setEmail}
        keyboardType="email-address"
        autoCapitalize="none"
        autoComplete="email"
        hint="Nous vous enverrons un code pour obtenir le badge « E-mail vérifié »."
        error={errors.email}
      />
      <Field
        label="Mot de passe"
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoComplete="new-password"
        hint="8 caractères minimum."
        error={errors.password}
      />

      {role === 'DRIVER' ? (
        <View style={{ gap: space.lg }}>
          <T variant="h3">Votre véhicule</T>
          <Segmented
            label="Type de véhicule"
            value={vehicleType}
            onChange={setVehicleType}
            options={[
              { value: 'CAR', label: 'Voiture', icon: 'car-outline' },
              { value: 'MOTO', label: 'Moto', icon: 'bicycle-outline' },
            ]}
          />
          <Field label="Modèle" value={model} onChangeText={setModel} placeholder="Dacia Logan" error={errors['vehicle.model']} />
          <Field
            label="Plaque d’immatriculation"
            value={plate}
            onChangeText={setPlate}
            autoCapitalize="characters"
            placeholder="12345-A-40"
            error={errors['vehicle.plate']}
          />
          {vehicleType === 'CAR' ? (
            <View style={styles.seatsRow}>
              <T variant="smallStrong">Places passagers</T>
              <Stepper label="places passagers" value={seats} onChange={setSeats} min={1} max={MAX_SEATS.CAR} />
            </View>
          ) : null}
          <T variant="small" color={colors.stone}>
            Après l’inscription, vérifiez votre permis (recto, verso et selfie) depuis votre profil. Vous pourrez
            répondre aux demandes une fois le permis vérifié.
          </T>
        </View>
      ) : null}

      {formError ? <ErrorText>{formError}</ErrorText> : null}
      <Button label="Créer mon compte" onPress={submit} loading={busy} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  role: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.md,
    padding: space.lg,
    borderRadius: radius.lg,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  roleActive: { backgroundColor: colors.ink, borderColor: colors.ink },
  seatsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
});
