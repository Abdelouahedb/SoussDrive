import * as Location from 'expo-location';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';

/**
 * Partage la position du conducteur pendant une course (confirmée ou en cours), tant que l'app est ouverte :
 * une mise à jour toutes les ~10 s ou tous les 30 m. Le partage s'arrête dès qu'il n'y a plus de course active.
 */
export function useShareDriverLocation(rideId: string | null) {
  const [denied, setDenied] = useState(false);

  useEffect(() => {
    if (!rideId) return;
    let sub: Location.LocationSubscription | null = null;
    let cancelled = false;

    (async () => {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (cancelled) return;
      setDenied(status !== 'granted');
      if (status !== 'granted') return;
      sub = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.High, timeInterval: 10_000, distanceInterval: 30 },
        (pos) => {
          api(`/requests/${rideId}/location`, {
            body: { lat: pos.coords.latitude, lng: pos.coords.longitude },
          }).catch(() => undefined);
        },
      );
      if (cancelled) sub.remove();
    })();

    return () => {
      cancelled = true;
      sub?.remove();
    };
  }, [rideId]);

  return { denied };
}
