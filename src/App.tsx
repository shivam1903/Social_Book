import { QueryClientProvider } from '@tanstack/react-query'
import { lazy, Suspense } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router'
import { AppShell } from '@/components/AppShell'
import { StatusLayer } from '@/components/StatusLayer'
import { AuthProvider } from '@/features/auth/AuthProvider'
import { RedirectIfSignedIn, RequireAuth } from '@/features/auth/guards'
import { queryClient } from '@/lib/queryClient'
import { BookPage } from '@/pages/BookPage'
import { EditProfile } from '@/pages/EditProfile'
import { Feed } from '@/pages/Feed'
import { FollowList } from '@/pages/FollowList'
import { ForYou } from '@/pages/ForYou'
import { Log } from '@/pages/Log'
import { MyLogs } from '@/pages/MyLogs'
import { Notifications } from '@/pages/Notifications'
import { Onboarding } from '@/pages/Onboarding'
import { People } from '@/pages/People'
import { Placeholder } from '@/pages/Placeholder'
import { Profile } from '@/pages/Profile'
import { RecListPage } from '@/pages/RecListPage'
import { SearchPage } from '@/pages/SearchPage'
import { SeriesPage } from '@/pages/SeriesPage'
import { SentRecs } from '@/pages/SentRecs'
import { Shelves } from '@/pages/Shelves'
import { MyLists } from '@/pages/MyLists'
import { ListPage } from '@/pages/ListPage'
import { Privacy, Terms } from '@/pages/Legal'
import { SignIn } from '@/pages/SignIn'
import { Taste } from '@/pages/Taste'
import { UserProfile } from '@/pages/UserProfile'

// Heavier screens (image tools) load on demand.
const Import = lazy(() => import('@/pages/Import').then((m) => ({ default: m.Import })))
const ImportLibrary = lazy(() => import('@/pages/ImportLibrary').then((m) => ({ default: m.ImportLibrary })))
const AddPastReads = lazy(() => import('@/pages/AddPastReads').then((m) => ({ default: m.AddPastReads })))
const QuoteNew = lazy(() => import('@/pages/QuoteNew').then((m) => ({ default: m.QuoteNew })))
const fallback = <p className="p-4 text-stone-500">Loading…</p>

export function AppRoutes() {
  return (
    <Routes>
      {/* Public pages, readable signed in or out (Google's consent screen links to these). */}
      <Route path="privacy" element={<Privacy />} />
      <Route path="terms" element={<Terms />} />
      <Route element={<RedirectIfSignedIn />}>
        <Route path="sign-in" element={<SignIn />} />
      </Route>
      <Route element={<RequireAuth />}>
        <Route path="onboarding" element={<Onboarding />} />
        <Route element={<AppShell />}>
          <Route index element={<Feed />} />
          <Route path="people" element={<People />} />
          <Route path="u/:username" element={<UserProfile />} />
          <Route path="u/:username/followers" element={<FollowList kind="followers" />} />
          <Route path="u/:username/following" element={<FollowList kind="following" />} />
          <Route path="for-you" element={<ForYou />} />
          <Route path="for-you/list" element={<RecListPage />} />
          <Route path="log" element={<Log />} />
          <Route
            path="quote/new"
            element={
              <Suspense fallback={fallback}>
                <QuoteNew />
              </Suspense>
            }
          />
          <Route path="shelves" element={<Shelves />} />
          <Route path="lists" element={<MyLists />} />
          <Route path="lists/:id" element={<ListPage />} />
          <Route
            path="add-past"
            element={
              <Suspense fallback={fallback}>
                <AddPastReads />
              </Suspense>
            }
          />
          <Route path="search" element={<SearchPage />} />
          <Route path="book/:id" element={<BookPage />} />
          <Route path="series/:id" element={<SeriesPage />} />
          <Route path="profile" element={<Profile />} />
          <Route path="profile/taste" element={<Taste />} />
          <Route path="profile/edit" element={<EditProfile />} />
          <Route path="profile/followers" element={<FollowList kind="followers" />} />
          <Route path="profile/following" element={<FollowList kind="following" />} />
          <Route path="profile/sent" element={<SentRecs />} />
          <Route path="profile/logs" element={<MyLogs />} />
          <Route path="notifications" element={<Notifications />} />
          <Route
            path="import/library"
            element={
              <Suspense fallback={fallback}>
                <ImportLibrary />
              </Suspense>
            }
          />
          <Route
            path="import"
            element={
              <Suspense fallback={fallback}>
                <Import />
              </Suspense>
            }
          />
          <Route path="*" element={<Placeholder title="Not found" note="That page does not exist." />} />
        </Route>
      </Route>
    </Routes>
  )
}

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <BrowserRouter>
          <AppRoutes />
        </BrowserRouter>
        <StatusLayer />
      </AuthProvider>
    </QueryClientProvider>
  )
}
