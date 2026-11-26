import { Redirect } from 'expo-router';
import { useAuth } from '@/providers/auth';

/** Point d'entrée : envoie chacun vers son espace selon son rôle. */
export default function Index() {
  const { user } = useAuth();
  if (!user) return <Redirect href="/welcome" />;
  if (user.role === 'DRIVER') return <Redirect href="/driver" />;
  if (user.role === 'ADMIN') return <Redirect href="/admin" />;
  return <Redirect href="/client" />;
}
