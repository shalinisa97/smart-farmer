import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

/**
 * Route guard: shows a calm loader while the stored token is verified against /api/auth/me,
 * then redirects to /login (remembering where the farmer wanted to go) when signed out.
 */
export default function ProtectedRoute() {
  const { user, booting } = useAuth();
  const location = useLocation();

  if (booting) {
    return (
      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 text-coffee" role="status" aria-live="polite">
        <Loader2 className="h-6 w-6 animate-spin text-coffee-500" aria-hidden="true" />
        <p className="text-sm text-ink-soft">Checking your session…</p>
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" replace state={{ from: `${location.pathname}${location.search}${location.hash}` }} />;
  }
  return <Outlet />;
}
