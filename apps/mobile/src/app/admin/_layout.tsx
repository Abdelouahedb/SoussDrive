import { RoleTabs } from '@/components/tabs';
import { useAdminStats } from '@/hooks/api-hooks';

export default function AdminLayout() {
  const { data } = useAdminStats();
  return (
    <RoleTabs
      tabs={[
        { name: 'index', title: 'Tableau', icon: 'stats-chart', sf: { default: 'chart.bar', selected: 'chart.bar.fill' }, badge: data?.pendingLicenses },
        { name: 'users', title: 'Utilisateurs', icon: 'people', sf: { default: 'person.2', selected: 'person.2.fill' } },
        { name: 'settings', title: 'Tarifs', icon: 'speedometer', sf: { default: 'fuelpump', selected: 'fuelpump.fill' } },
        { name: 'spots', title: 'Lieux', icon: 'images', sf: { default: 'photo.on.rectangle', selected: 'photo.fill.on.rectangle.fill' } },
      ]}
    />
  );
}
