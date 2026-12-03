import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { PageLoader } from '../components/ui/Feedback';
import { useAuth } from '../context/AuthContext';
import type { Role } from '../types';
import { homeFor } from '../utils/format';

/** UX guard only: redirects people away from pages that are not theirs. The API enforces the real rules. */
export function RequireAuth({ roles }: { roles?: Role[] }) {
  const { user, loading } = useAuth();
  const loc = useLocation();
  if (loading) return <div className="p-8"><PageLoader /></div>;
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />;
  if (roles && !roles.includes(user.role)) return <Navigate to={homeFor(user.role)} replace />;
  return <Outlet />;
}

export function RedirectHome() {
  const { user, loading } = useAuth();
  if (loading) return <div className="p-8"><PageLoader /></div>;
  return <Navigate to={user ? homeFor(user.role) : '/login'} replace />;
}

export function GuestOnly() {
  const { user, loading } = useAuth();
  if (loading) return <div className="p-8"><PageLoader /></div>;
  if (user) return <Navigate to={homeFor(user.role)} replace />;
  return <Outlet />;
}
