import { Ionicons } from '@expo/vector-icons';
import { licenseStatusLabel, type LicensePhoto, type MeDto } from '@soussdrive/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Button, Card, ErrorText, Pill, Screen, T } from '@/components/ui';
import { api, ApiError } from '@/lib/api';
import { appendJpeg, preparePhoto, type PreparedPhoto } from '@/lib/license-photos';
import { useAuth } from '@/providers/auth';
import { colors, radius, space } from '@/theme/tokens';

type Source = 'camera' | 'library';

/** Selfies refusés tout de suite par le serveur : le message va sous l'étape 3 et le selfie est à reprendre. */
const SELFIE_REFUSALS = new Set(['NO_FACE_ON_SELFIE', 'MULTIPLE_FACES_ON_SELFIE']);

/** Retour au profil, même quand l'écran a été ouvert directement (page rechargée sur le web). */
function leave() {
  if (router.canGoBack()) router.back();
  else router.replace('/driver/profile');
}

/** F8 : le conducteur envoie le recto, le verso et un selfie ; le serveur compare les visages, puis l'admin décide. */
export default function LicenseScreen() {
  const { user, setUser } = useAuth();
  const qc = useQueryClient();
  const [photos, setPhotos] = useState<Partial<Record<LicensePhoto, PreparedPhoto>>>({});
  const [preparing, setPreparing] = useState<LicensePhoto | null>(null);
  const [stepError, setStepError] = useState<{ photo: LicensePhoto; message: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  const status = user?.licenseStatus ?? 'NONE';
  if (status !== 'NONE' && status !== 'REJECTED') {
    return (
      <Screen edges={[]}>
        <Card style={{ alignItems: 'flex-start' }}>
          <Pill tone={status === 'APPROVED' ? 'argan' : 'saffron'} label={licenseStatusLabel[status]} />
          {status === 'PENDING' ? (
            <T variant="small" color={colors.stone}>
              Votre dossier est en cours de vérification par l’équipe SoussDrive.
            </T>
          ) : null}
        </Card>
        <Button label="Retour au profil" kind="secondary" onPress={leave} />
      </Screen>
    );
  }

  const take = async (photo: LicensePhoto, source: Source) => {
    setStepError((current) => (current?.photo === photo ? null : current));
    try {
      let result: ImagePicker.ImagePickerResult;
      if (source === 'camera') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          setStepError({ photo, message: 'Autorisez l’appareil photo dans les réglages du téléphone.' });
          return;
        }
        result = await ImagePicker.launchCameraAsync({
          mediaTypes: ['images'],
          cameraType: photo === 'selfie' ? ImagePicker.CameraType.front : ImagePicker.CameraType.back,
        });
      } else {
        result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'] });
      }
      const asset = result.canceled ? undefined : result.assets[0];
      if (!asset) return;
      setPreparing(photo);
      const prepared = await preparePhoto(asset);
      setPhotos((current) => ({ ...current, [photo]: prepared }));
    } catch {
      setStepError({ photo, message: 'Cette photo n’a pas pu être utilisée. Réessayez.' });
    } finally {
      setPreparing(null);
    }
  };

  const retake = (photo: LicensePhoto) => {
    setStepError((current) => (current?.photo === photo ? null : current));
    setPhotos((current) => ({ ...current, [photo]: undefined }));
  };

  const ready = !!photos.front && !!photos.back && !!photos.selfie && !preparing;

  const send = async () => {
    const { front, back, selfie } = photos;
    if (!front || !back || !selfie) return;
    setError(null);
    setStepError(null);
    setSending(true);
    try {
      const form = new FormData();
      await appendJpeg(form, 'front', front);
      await appendJpeg(form, 'back', back);
      await appendJpeg(form, 'selfie', selfie);
      setUser(await api<MeDto>('/users/me/license', { form }));
      void qc.invalidateQueries({ queryKey: ['me'] });
      void qc.invalidateQueries({ queryKey: ['requests'] });
      leave();
    } catch (e) {
      if (e instanceof ApiError && e.code && SELFIE_REFUSALS.has(e.code)) {
        // Les deux photos du permis restent : seul le selfie est à reprendre.
        setPhotos((current) => ({ ...current, selfie: undefined }));
        setStepError({ photo: 'selfie', message: e.message });
      } else {
        setError(e instanceof ApiError ? e.message : 'L’envoi a échoué. Réessayez.');
        // Dossier déjà envoyé ou déjà vérifié, par exemple depuis un autre appareil : le profil se remet à jour.
        if (e instanceof ApiError && e.status === 409) void qc.invalidateQueries({ queryKey: ['me'] });
      }
    } finally {
      setSending(false);
    }
  };

  const stepProps = (photo: LicensePhoto) => ({
    photo: photos[photo],
    preparing: preparing === photo,
    error: stepError?.photo === photo ? stepError.message : null,
    disabled: sending,
    onRetake: () => retake(photo),
  });

  return (
    <Screen edges={[]}>
      <Step title="1. Recto du permis" {...stepProps('front')}>
        <Button label="Prendre une photo" kind="secondary" icon="camera-outline" onPress={() => take('front', 'camera')} disabled={sending} style={styles.action} />
        <Button label="Galerie" kind="ghost" icon="images-outline" onPress={() => take('front', 'library')} disabled={sending} style={styles.action} />
      </Step>
      <Step title="2. Verso du permis" {...stepProps('back')}>
        <Button label="Prendre une photo" kind="secondary" icon="camera-outline" onPress={() => take('back', 'camera')} disabled={sending} style={styles.action} />
        <Button label="Galerie" kind="ghost" icon="images-outline" onPress={() => take('back', 'library')} disabled={sending} style={styles.action} />
      </Step>
      <Step title="3. Selfie" hint="De face, sans lunettes, bien éclairé" {...stepProps('selfie')}>
        <Button label="Prendre le selfie" kind="secondary" icon="camera-outline" onPress={() => take('selfie', 'camera')} disabled={sending} style={styles.action} />
      </Step>
      {error ? <ErrorText>{error}</ErrorText> : null}
      <Button label="Envoyer pour vérification" onPress={send} disabled={!ready} loading={sending} />
    </Screen>
  );
}

/** Une étape : les boutons pour prendre la photo, puis sa vignette et « Reprendre ». */
function Step({
  title,
  hint,
  photo,
  preparing,
  error,
  disabled,
  onRetake,
  children,
}: {
  title: string;
  hint?: string;
  photo: PreparedPhoto | undefined;
  preparing: boolean;
  error: string | null;
  disabled: boolean;
  onRetake: () => void;
  children: ReactNode;
}) {
  return (
    <Card>
      <View style={{ gap: 2 }}>
        <T variant="bodyStrong">{title}</T>
        {hint ? (
          <T variant="small" color={colors.stone}>
            {hint}
          </T>
        ) : null}
      </View>
      {photo ? (
        <View style={styles.done}>
          <Image source={{ uri: photo.uri }} style={styles.thumb} contentFit="cover" accessibilityLabel="Aperçu de la photo" />
          <Ionicons name="checkmark-circle" size={24} color={colors.argan} accessibilityLabel="Photo prête" />
          <Button label="Reprendre" kind="ghost" onPress={onRetake} disabled={disabled} style={styles.retake} />
        </View>
      ) : preparing ? (
        <View style={styles.preparing} accessibilityRole="progressbar" accessibilityLabel="Préparation de la photo…">
          <ActivityIndicator color={colors.ink} />
        </View>
      ) : (
        <View style={styles.actions}>{children}</View>
      )}
      {error ? <ErrorText>{error}</ErrorText> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  action: { flexGrow: 1 },
  done: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  thumb: { width: 72, height: 72, borderRadius: radius.sm, backgroundColor: colors.lime },
  retake: { marginLeft: 'auto' },
  preparing: { minHeight: 52, alignItems: 'center', justifyContent: 'center' },
});
