import { Ionicons } from '@expo/vector-icons';
import {
  photoCreditSchema,
  spotInputSchema,
  spotUpdateSchema,
  SOUSS_PROVINCES,
  type AdminSpotDto,
  type PointInput,
  type SpotInput,
} from '@soussdrive/shared';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { PlaceField } from '@/components/place-field';
import { spotPhotoUri } from '@/components/spot-card';
import { Button, Card, ErrorText, Field, Loading, Screen, SectionTitle, T } from '@/components/ui';
import {
  useAddSpotPhoto,
  useAdminSpot,
  useCreateSpot,
  useDeleteSpot,
  useDeleteSpotPhoto,
  useReorderSpotPhotos,
  useUpdateSpot,
  useUpdateSpotPhoto,
} from '@/hooks/api-hooks';
import { ApiError } from '@/lib/api';
import { confirmAction } from '@/lib/confirm';
import { fieldErrors } from '@/lib/form';
import { appendJpeg, preparePhoto } from '@/lib/license-photos';
import { colors, radius, space } from '@/theme/tokens';

const message = (e: unknown, fallback: string) => (e instanceof ApiError ? e.message : fallback);

/** Fiche d'un lieu : « new » crée, un identifiant modifie. */
export default function AdminSpotScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const creating = id === 'new';
  const { data: spot, isLoading, isError, error } = useAdminSpot(creating ? '' : id);

  if (!creating && isLoading) return <Loading />;
  if (!creating && (isError || !spot)) {
    return (
      <Screen edges={[]}>
        <ErrorText>{(error as Error)?.message ?? 'Ce lieu n’existe plus.'}</ErrorText>
      </Screen>
    );
  }

  return (
    <Screen edges={[]}>
      {/* La clé remet le formulaire à zéro quand on passe de la création à la fiche du lieu créé. */}
      <SpotForm key={spot?.id ?? 'new'} spot={spot} />
      {spot ? <Photos spot={spot} /> : null}
      {spot ? <DeleteSpot spot={spot} /> : null}
    </Screen>
  );
}

function SpotForm({ spot }: { spot: AdminSpotDto | undefined }) {
  const create = useCreateSpot();
  const update = useUpdateSpot();
  const [name, setName] = useState(spot?.name ?? '');
  const [city, setCity] = useState(spot?.city ?? '');
  const [province, setProvince] = useState<string>(spot?.province ?? SOUSS_PROVINCES[0]);
  const [point, setPoint] = useState<PointInput | null>(
    spot ? { label: `${spot.lat.toFixed(5)}, ${spot.lng.toFixed(5)}`, lat: spot.lat, lng: spot.lng } : null,
  );
  const [crowdNote, setCrowdNote] = useState(spot?.crowdNote ?? '');
  const [description, setDescription] = useState(spot?.description ?? '');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [apiError, setApiError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const submit = async () => {
    setApiError(null);
    setSaved(false);
    if (!point) return setErrors({ lat: 'Choisissez la position du lieu.' });
    const fields = { name, city, province, lat: point.lat, lng: point.lng, crowdNote, description };
    // La publication se règle depuis la liste : la fiche ne la modifie jamais.
    const parsed = spot ? spotUpdateSchema.safeParse(fields) : spotInputSchema.safeParse({ ...fields, published: false });
    if (!parsed.success) return setErrors(fieldErrors(parsed.error));
    setErrors({});
    try {
      if (spot) {
        await update.mutateAsync({ id: spot.id, body: parsed.data });
        setSaved(true);
      } else {
        const created = await create.mutateAsync(parsed.data as SpotInput);
        router.replace({ pathname: '/admin-spot/[id]', params: { id: created.id } });
      }
    } catch (e) {
      setApiError(message(e, 'Le lieu n’a pas été enregistré. Réessayez.'));
    }
  };

  return (
    <Card>
      <T variant="h2">{spot ? 'Informations du lieu' : 'Nouveau lieu'}</T>
      <Field label="Nom" value={name} onChangeText={setName} error={errors.name} />
      <Field label="Ville" value={city} onChangeText={setCity} error={errors.city} />
      <View style={{ gap: space.xs }}>
        <T variant="smallStrong">Province</T>
        <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel="Province">
          {SOUSS_PROVINCES.map((p) => {
            const active = p === province;
            return (
              <Pressable
                key={p}
                accessibilityRole="radio"
                accessibilityState={{ checked: active }}
                onPress={() => setProvince(p)}
                style={[styles.chip, active && styles.chipActive]}
              >
                <T variant="smallStrong" color={active ? colors.white : colors.ink}>
                  {p}
                </T>
              </Pressable>
            );
          })}
        </View>
        {errors.province ? <ErrorText>{errors.province}</ErrorText> : null}
      </View>
      <PlaceField label="Position" icon="location" value={point} onChange={setPoint} error={errors.lat ?? errors.lng} />
      <Field
        label="Note d’affluence"
        hint="Par exemple : calme en semaine, très fréquenté le week-end."
        value={crowdNote}
        onChangeText={setCrowdNote}
        error={errors.crowdNote}
        multiline
      />
      <Field label="Description" value={description} onChangeText={setDescription} error={errors.description} multiline style={styles.area} />
      {apiError ? <ErrorText>{apiError}</ErrorText> : null}
      {saved ? <T variant="small" color={colors.argan}>Lieu enregistré.</T> : null}
      <Button
        label={spot ? 'Enregistrer' : 'Créer le lieu'}
        onPress={submit}
        loading={create.isPending || update.isPending}
      />
    </Card>
  );
}

function Photos({ spot }: { spot: AdminSpotDto }) {
  const add = useAddSpotPhoto();
  const reorder = useReorderSpotPhotos();
  const [credit, setCredit] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const take = async (source: 'camera' | 'library') => {
    setError(null);
    const typed = photoCreditSchema.safeParse({ credit });
    if (!typed.success) return setError('Le crédit est trop long (200 caractères au plus).');
    setBusy(true);
    try {
      let result: ImagePicker.ImagePickerResult;
      if (source === 'camera') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) return setError('Autorisez l’appareil photo dans les réglages du téléphone.');
        result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'] });
      } else {
        result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'] });
      }
      const asset = result.canceled ? undefined : result.assets[0];
      if (!asset) return;
      const prepared = await preparePhoto(asset);
      const form = new FormData();
      await appendJpeg(form, 'photo', prepared);
      if (typed.data.credit) form.append('credit', typed.data.credit);
      await add.mutateAsync({ id: spot.id, form });
      setCredit('');
    } catch (e) {
      setError(message(e, 'Cette photo n’a pas pu être ajoutée. Réessayez.'));
    } finally {
      setBusy(false);
    }
  };

  const move = async (index: number, delta: -1 | 1) => {
    const ids = spot.photos.map((p) => p.id);
    [ids[index], ids[index + delta]] = [ids[index + delta]!, ids[index]!];
    setError(null);
    try {
      await reorder.mutateAsync({ id: spot.id, ids });
    } catch (e) {
      setError(message(e, 'L’ordre n’a pas été enregistré. Réessayez.'));
    }
  };

  return (
    <>
      <SectionTitle>Photos</SectionTitle>
      <Card>
        <T variant="small" color={colors.stone}>
          La première photo est la couverture du lieu. Un lieu a besoin d’au moins une photo pour être publié.
        </T>
        {spot.photos.map((photo, index) => (
          <PhotoRow
            key={photo.id}
            spotId={spot.id}
            photo={photo}
            first={index === 0}
            last={index === spot.photos.length - 1}
            moving={reorder.isPending}
            onMove={(delta) => move(index, delta)}
            onError={setError}
          />
        ))}
        <Field
          label="Crédit de la prochaine photo"
          hint="Facultatif pour une photo prise par SoussDrive, à remplir pour la photo d’un tiers."
          value={credit}
          onChangeText={setCredit}
        />
        <View style={{ flexDirection: 'row', gap: space.sm }}>
          <Button label="Appareil photo" icon="camera" kind="ghost" style={{ flex: 1, paddingHorizontal: space.sm }} onPress={() => take('camera')} loading={busy} />
          <Button label="Galerie" icon="images" kind="ghost" style={{ flex: 1 }} onPress={() => take('library')} loading={busy} />
        </View>
        {error ? <ErrorText>{error}</ErrorText> : null}
      </Card>
    </>
  );
}

function PhotoRow({
  spotId,
  photo,
  first,
  last,
  moving,
  onMove,
  onError,
}: {
  spotId: string;
  photo: AdminSpotDto['photos'][number];
  first: boolean;
  last: boolean;
  moving: boolean;
  onMove: (delta: -1 | 1) => void;
  onError: (message: string | null) => void;
}) {
  const updateCredit = useUpdateSpotPhoto();
  const remove = useDeleteSpotPhoto();
  const [credit, setCredit] = useState(photo.credit ?? '');

  const saveCredit = async () => {
    const trimmed = credit.trim();
    if (trimmed === (photo.credit ?? '')) return;
    onError(null);
    try {
      await updateCredit.mutateAsync({ id: spotId, photoId: photo.id, credit: trimmed });
    } catch (e) {
      onError(message(e, 'Le crédit n’a pas été enregistré. Réessayez.'));
    }
  };

  const removePhoto = async () => {
    if (!(await confirmAction('Retirer cette photo ?', 'Elle disparaîtra de la fiche du lieu.', 'Retirer'))) return;
    onError(null);
    try {
      await remove.mutateAsync({ id: spotId, photoId: photo.id });
    } catch (e) {
      onError(message(e, 'La photo n’a pas été retirée. Réessayez.'));
    }
  };

  return (
    <View style={styles.photo}>
      <Image source={{ uri: spotPhotoUri(photo.url) }} style={styles.thumb} contentFit="cover" />
      <View style={{ flex: 1, gap: space.xs }}>
        {first ? (
          <T variant="caption" color={colors.stone}>
            Couverture
          </T>
        ) : null}
        <Field
          label="Crédit"
          value={credit}
          onChangeText={setCredit}
          onEndEditing={saveCredit}
          onBlur={saveCredit}
          placeholder="Facultatif"
        />
        <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center' }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Monter la photo"
            disabled={first || moving}
            onPress={() => onMove(-1)}
            hitSlop={8}
            style={[styles.arrow, (first || moving) && { opacity: 0.3 }]}
          >
            <Ionicons name="chevron-up" size={20} color={colors.ink} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Descendre la photo"
            disabled={last || moving}
            onPress={() => onMove(1)}
            hitSlop={8}
            style={[styles.arrow, (last || moving) && { opacity: 0.3 }]}
          >
            <Ionicons name="chevron-down" size={20} color={colors.ink} />
          </Pressable>
          <View style={{ flex: 1 }} />
          <Pressable accessibilityRole="button" accessibilityLabel="Retirer la photo" onPress={removePhoto} hitSlop={8} disabled={remove.isPending}>
            <T variant="smallStrong" color={colors.pomegranate}>
              Retirer
            </T>
          </Pressable>
        </View>
      </View>
    </View>
  );
}

function DeleteSpot({ spot }: { spot: AdminSpotDto }) {
  const remove = useDeleteSpot();
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    const ok = await confirmAction(
      'Supprimer ce lieu ?',
      `« ${spot.name} » et ses photos seront supprimés définitivement. Pour seulement le retirer de Découvrir, désactivez sa publication dans la liste.`,
      'Supprimer',
    );
    if (!ok) return;
    setError(null);
    try {
      await remove.mutateAsync(spot.id);
      router.back();
    } catch (e) {
      setError(message(e, 'Le lieu n’a pas été supprimé. Réessayez.'));
    }
  };

  return (
    <View style={{ gap: space.sm }}>
      <Button label="Supprimer le lieu" kind="danger" icon="trash-outline" onPress={run} loading={remove.isPending} />
      {error ? <ErrorText>{error}</ErrorText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  chip: {
    paddingVertical: space.sm,
    paddingHorizontal: space.md,
    borderRadius: radius.pill,
    borderWidth: 1.5,
    borderColor: colors.line,
    backgroundColor: colors.surface,
  },
  chipActive: { backgroundColor: colors.ink, borderColor: colors.ink },
  area: { minHeight: 120, paddingTop: space.md, textAlignVertical: 'top' },
  photo: { flexDirection: 'row', gap: space.md, alignItems: 'flex-start' },
  thumb: { width: 88, height: 88, borderRadius: radius.md, backgroundColor: colors.line },
  arrow: { width: 36, height: 36, borderRadius: radius.pill, borderWidth: 1.5, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
});
