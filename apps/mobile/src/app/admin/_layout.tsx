import { RoleTabs } from '@/components/tabs';
import { useAdminStats } from '@/hooks/api-hooks';

export default function AdminLayout() {
  const { data } = useAdminStats();
  return (
    <RoleTabs
      tabs={[
        { name: 'index', title: 'Tableau', icon: 'stats-chart', badge: data?.pendingLicenses },
        { name: 'users', title: 'Utilisateurs', icon: 'people' },
        { name: 'settings', title: 'Tarifs', icon: 'speedometer' },
      ]}
    />
  );
}
