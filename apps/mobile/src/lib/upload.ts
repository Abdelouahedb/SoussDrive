import { File } from 'expo-file-system';
import { Platform } from 'react-native';

/**
 * Ajoute un fichier local (photo, vidéo) à un formulaire d'envoi.
 *
 * Sur téléphone, le fetch d'Expo (expo/fetch) n'accepte plus l'ancien format de React Native
 * `{ uri, name, type }` : il refuse l'envoi avec « Unsupported FormDataPart implementation ».
 * Il lit les octets de toute pièce qui a une méthode bytes(), et reprend son nom et son type
 * pour les en-têtes : on lui donne donc le fichier lu par expo-file-system, avec le nom et le
 * type que le serveur attend.
 */
export async function appendLocalFile(form: FormData, field: string, uri: string, name: string, type: string): Promise<void> {
  if (Platform.OS === 'web') {
    form.append(field, await (await fetch(uri)).blob(), name);
    return;
  }
  const file = new File(uri);
  const part = { name, type, bytes: () => file.bytes() };
  form.append(field, part as unknown as Blob);
}
