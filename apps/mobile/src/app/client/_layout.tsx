import { RoleTabs } from '@/components/tabs';
import { useMyRequests } from '@/hooks/api-hooks';

export default function ClientLayout() {
  const { data } = useMyRequests();
  // Pastille : demandes qui attendent une décision du client (offres reçues ou arrivée à confirmer).
  const waiting =
    data?.filter((r) => (r.status === 'OPEN' && r.pendingOffers > 0) || r.status === 'COMPLETED').length ?? 0;
  return (
    <RoleTabs
      tabs={[
        { name: 'index', title: 'Demander', icon: 'add-circle', sf: { default: 'plus.circle', selected: 'plus.circle.fill' } },
        { name: 'discover', title: 'Découvrir', icon: 'compass', sf: { default: 'safari', selected: 'safari.fill' } },
        { name: 'requests', title: 'Mes demandes', icon: 'receipt', sf: { default: 'list.bullet.rectangle', selected: 'list.bullet.rectangle.fill' }, badge: waiting },
        { name: 'profile', title: 'Profil', icon: 'person-circle', sf: { default: 'person.crop.circle', selected: 'person.crop.circle.fill' } },
      ]}
    />
  );
}
