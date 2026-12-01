import { ReactNode } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { homePathFor, useAuth } from '../context/AuthContext';
import { CampusBackground } from '../components/Logo';
import { Spinner } from '../components/Feedback';
import type { Role } from '../types/api';

export function FullScreenLoader({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="min-h-screen"><CampusBackground /><div className="flex min-h-screen items-center justify-center"><div className="glass px-8 py-4"><Spinner label={label} className="py-2" /></div></div></div>
  );
}

/** Must be signed in. */
export function RequireAuth() {
  const { status } = useAuth();
  const loc = useLocation();
  if (status === 'loading') return <FullScreenLoader label="Checking your session…" />;
  if (status === 'anonymous') return <Navigate to="/login" replace state={{ from: loc.pathname + loc.search }} />;
  return <Outlet />;
}

/** Must hold one of the roles. Anyone else is sent to their own portal. */
export function RequireRole({ roles, children }: { roles: Role[]; children?: ReactNode }) {
  const { user } = useAuth();
  if (!user) return null;
  if (!roles.includes(user.role)) return <Navigate to={homePathFor(user)} replace />;
  return <>{children ?? <Outlet />}</>;
}

/** Students must have a verified Student ID before using the portal. */
export function RequireApprovedStudent() {
  const { user } = useAuth();
  if (user && user.role === 'student' && user.verificationStatus !== 'verified') return <Navigate to="/setup" replace />;
  return <Outlet />;
}

/** Login page: signed-in users go straight to their portal. */
export function PublicOnly({ children }: { children: ReactNode }) {
  const { status, user } = useAuth();
  if (status === 'loading') return <FullScreenLoader />;
  if (status === 'authenticated' && user) return <Navigate to={homePathFor(user)} replace />;
  return <>{children}</>;
}

export function HomeRedirect() {
  const { status, user } = useAuth();
  if (status === 'loading') return <FullScreenLoader />;
  return <Navigate to={status === 'authenticated' && user ? homePathFor(user) : '/login'} replace />;
}
