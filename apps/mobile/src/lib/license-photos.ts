import type { LicensePhoto } from '@soussdrive/shared';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import type { ImagePickerAsset } from 'expo-image-picker';
import { Platform } from 'react-native';

/** Photo prête à l'envoi : un JPEG local. */
export type PreparedPhoto = { uri: string };

/** Assez pour lire le permis ; l'API réduit encore à 1280 px avant de chercher les visages. */
const MAX_SIDE = 1600;

/**
 * Réduit la photo si son plus grand côté dépasse 1600 px, puis la réenregistre en JPEG de qualité 0,8 :
 * l'envoi reste léger sur une connexion mobile, et une photo HEIC d'iPhone devient lisible par l'API.
 */
export async function preparePhoto(asset: ImagePickerAsset): Promise<PreparedPhoto> {
  // Les bornes s'appliquent pendant le décodage, à l'image déjà redressée : une photo de 48 Mpx n'est jamais chargée en entier.
  const context = ImageManipulator.manipulate(asset.uri, { maxWidth: MAX_SIDE, maxHeight: MAX_SIDE });
  try {
    const image = await context.renderAsync();
    try {
      const { uri } = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
      return { uri };
    } finally {
      image.release();
    }
  } finally {
    context.release();
  }
}

/** Ajoute la photo au formulaire sous le nom de son champ, comme l'API l'attend. */
export async function appendJpeg(form: FormData, field: LicensePhoto, photo: PreparedPhoto): Promise<void> {
  const name = `${field}.jpg`;
  if (Platform.OS === 'web') {
    form.append(field, await (await fetch(photo.uri)).blob(), name);
  } else {
    // React Native lit le fichier désigné par uri ; la conversion en Blob ne sert qu'à TypeScript.
    form.append(field, { uri: photo.uri, name, type: 'image/jpeg' } as unknown as Blob);
  }
}
