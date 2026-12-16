import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { Store } from 'lucide-react';
import { Skeleton } from '../design-system';
import { useAuth } from './AuthContext';

function AuthLoadingScreen() {
  return (
    <div className="min-h-screen bg-[#F8FAFC] dark:bg-[#101828] flex flex-col items-center justify-center p-6">
      <div className="flex flex-col items-center gap-4 w-full max-w-xs text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-[16px] bg-[#101828] dark:bg-[#10B981] text-white shadow-sm">
          <Store className="h-6 w-6" aria-hidden="true" />
        </span>
        <p className="text-base font-bold text-[#101828] dark:text-[#F8FAFC]">
          Opening Dukaan AI…
        </p>
        <div className="w-full space-y-2.5 pt-2">
          <Skeleton className="h-3.5 w-3/4 mx-auto" />
          <Skeleton className="h-3.5 w-1/2 mx-auto" />
        </div>
      </div>
    </div>
  );
}

/**
 * Protects all main shop routes: requires a verified logged-in user
 * AND completed shop onboarding.
 */
export function ProtectedRoute({ children }: { children: ReactNode }) {
  const { status, needsOnboarding } = useAuth();
  const location = useLocation();

  if (status === 'loading') {
    return <AuthLoadingScreen />;
  }

  if (status === 'unauthenticated') {
    return <Navigate to="/login" state={{ from: location.pathname }} replace />;
  }

  if (needsOnboarding) {
    return <Navigate to="/onboarding" replace />;
  }

  return <>{children}</>;
}

/**
 * Guards the step-by-step onboarding route: only logged-in users without a shop yet.
 */
export function OnboardingRoute({ children }: { children: ReactNode }) {
  const { status, needsOnboarding } = useAuth();

  if (status === 'loading') {
    return <AuthLoadingScreen />;
  }

  if (status === 'unauthenticated') {
    return <Navigate to="/login" replace />;
  }

  if (!needsOnboarding) {
    return <Navigate to="/" replace />;
  }

  return <>{children}</>;
}

/**
 * Guards /login and /signup: redirects already logged-in users directly into the app.
 */
export function PublicOnlyRoute({ children }: { children: ReactNode }) {
  const { status, needsOnboarding } = useAuth();

  if (status === 'loading') {
    return <AuthLoadingScreen />;
  }

  if (status === 'authenticated') {
    return <Navigate to={needsOnboarding ? '/onboarding' : '/'} replace />;
  }

  return <>{children}</>;
}
