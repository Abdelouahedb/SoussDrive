import * as Location from 'expo-location';
import { useCallback, useState } from 'react';

/** Au-delà, on abandonne la recherche de position (GPS sans signal, à l'intérieur par exemple). */
const LOCATE_TIMEOUT_MS = 15_000;

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

export interface Coords {
  lat: number;
  lng: number;
}

/** Position actuelle de l'appareil, demandée seulement quand l'utilisateur en a besoin. */
export function useCurrentLocation() {
  const [coords, setCoords] = useState<Coords | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const locate = useCallback(async (): Promise<Coords | null> => {
    setLoading(true);
    setError(null);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setError('Autorisez la localisation dans les réglages pour utiliser votre position.');
        return null;
      }
      const pos = await withTimeout(
        Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }),
        LOCATE_TIMEOUT_MS,
      );
      const c = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      setCoords(c);
      return c;
    } catch {
      setError('Votre position n’a pas pu être trouvée. Vérifiez que la localisation est activée.');
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  return { coords, error, loading, locate };
}
