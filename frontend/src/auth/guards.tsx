import { Navigate, Outlet, useLocation } from 'react-router-dom';
import type { Role } from '@gp/shared';
import { useAuth } from './AuthContext';
import { FullPageLoader } from '../components/Feedback';
import { ForbiddenPage } from '../pages/ErrorPages';

export function RequireAuth() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <FullPageLoader />;
  if (!user) return <Navigate to="/connexion" replace state={{ from: location.pathname + location.search }} />;
  return <Outlet />;
}

export function RequireRole({ roles }: { roles: Role[] }) {
  const { user } = useAuth();
  if (!user || !roles.includes(user.role)) return <ForbiddenPage />;
  return <Outlet />;
}

export const homeFor = (role: Role) => (role === 'EMPLOYE' ? '/mes-taches' : '/tableau-de-bord');
