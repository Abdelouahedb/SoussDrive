import type { MeDto } from '@soussdrive/shared';
import { useQuery } from '@tanstack/react-query';
import { useEffect } from 'react';
import { RoleTabs } from '@/components/tabs';
import { useDriverRides } from '@/hooks/api-hooks';
import { useShareDriverLocation } from '@/hooks/use-share-location';
import { api } from '@/lib/api';
import { useAuth } from '@/providers/auth';

export default function DriverLayout() {
  const { setUser, user } = useAuth();
  const { data } = useDriverRides();
  // Le statut du permis change quand l'admin le valide : on relit le profil régulièrement.
  const me = useQuery({ queryKey: ['me'], queryFn: () => api<MeDto>('/users/me'), refetchInterval: 60_000 });
  useEffect(() => {
    if (me.data) setUser(me.data);
  }, [me.data, setUser]);

  // Position partagée avec le client : la course en cours (une excursion l'est jusqu'au retour),
  // sinon la course confirmée dont le départ est le plus proche.
  const mine = data?.filter((r) => r.driver?.id === user?.id);
  const active =
    mine?.find((r) => r.status === 'IN_PROGRESS') ??
    mine
      ?.filter((r) => r.status === 'MATCHED')
      .sort((a, b) => new Date(a.departureAt).getTime() - new Date(b.departureAt).getTime())[0];
  useShareDriverLocation(active?.id ?? null);

  // Pastille : courses où le conducteur doit agir (démarrer ou terminer).
  const toDo = data?.filter((r) => r.status === 'MATCHED' || r.status === 'IN_PROGRESS').length ?? 0;
  return (
    <RoleTabs
      tabs={[
        { name: 'index', title: 'Demandes', icon: 'list', sf: { default: 'tray', selected: 'tray.fill' } },
        { name: 'rides', title: 'Mes courses', icon: 'car', sf: { default: 'car', selected: 'car.fill' }, badge: toDo },
        { name: 'profile', title: 'Profil', icon: 'person-circle', sf: { default: 'person.crop.circle', selected: 'person.crop.circle.fill' } },
      ]}
    />
  );
}
