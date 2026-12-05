import { Navigate, Outlet, useLocation } from 'react-router'
import { useAuth } from './AuthProvider'

function Loading() {
  return <p className="p-8 text-center text-stone-500">Loading…</p>
}

/** Signed-in users only. Sends unfinished onboarding to /onboarding. */
export function RequireAuth() {
  const { session, loading, profile, profileLoading } = useAuth()
  const location = useLocation()
  if (loading || profileLoading) return <Loading />
  if (!session) return <Navigate to="/sign-in" replace state={{ from: location.pathname }} />
  if (profile && !profile.onboarded && location.pathname !== '/onboarding') {
    return <Navigate to="/onboarding" replace />
  }
  return <Outlet />
}

/** Sign-in page: bounce signed-in users into the app. */
export function RedirectIfSignedIn() {
  const { session, loading } = useAuth()
  if (loading) return <Loading />
  if (session) return <Navigate to="/" replace />
  return <Outlet />
}
