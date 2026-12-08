import { Bell, BookOpen, Flame, Home, Plus, Search, Sparkles, User } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { PullToRefresh } from '@/components/PullToRefresh'
import { useUnreadRecCount } from '@/features/friends/recs'
import { useMyStreak } from '@/features/logs/api'
import { isSupabaseConfigured } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import { useSyncTheme } from '@/features/profile/Appearance'

const tabs = [
  { to: '/', label: 'Feed', icon: Home },
  { to: '/for-you', label: 'For you', icon: Sparkles },
  { to: '/log', label: 'Log', icon: Plus },
  { to: '/shelves', label: 'Shelves', icon: BookOpen },
  { to: '/profile', label: 'Profile', icon: User },
]

export function AppShell() {
  useSyncTheme()
  const unread = useUnreadRecCount()
  const { data: streak } = useMyStreak()
  const days = streak?.current_streak ?? 0
  const main = useRef<HTMLElement>(null)
  // The page scrolls inside <main>, so the browser doesn't reset it on navigation: start each
  // new page at the top.
  const { pathname } = useLocation()
  useEffect(() => {
    if (main.current) main.current.scrollTop = 0
  }, [pathname])
  return (
    <div className="mx-auto flex h-full max-w-lg flex-col">
      {!isSupabaseConfigured && (
        <p className="bg-amber-100 px-4 py-2 text-center text-xs text-amber-900">
          Supabase is not connected yet. Add your keys to .env.local.
        </p>
      )}
      <header className="flex items-center justify-between gap-2 px-4 pb-1 pt-3">
        <Link to="/" className="font-book text-xl font-semibold text-brand-700">
          Social Book
        </Link>
        <div className="flex items-center gap-1">
          {days > 0 && (
            <Link
              to="/log"
              aria-label={`${days}-day reading streak`}
              className="mr-1 flex items-center gap-1 rounded-full bg-mark-100 px-2.5 py-1 text-sm font-semibold text-mark-600"
            >
              <Flame className="size-4 fill-mark-400 text-mark-400" aria-hidden />
              <span className="tabular-nums">{days}</span>
            </Link>
          )}
          <Link
            to="/notifications"
            aria-label={unread ? `Notifications, ${unread} new` : 'Notifications'}
            className="relative rounded-full p-2 text-stone-700 hover:bg-stone-100"
          >
            <Bell className="size-5" aria-hidden />
            {unread > 0 && (
              <span className="absolute right-0.5 top-0.5 flex size-4 items-center justify-center rounded-full bg-mark-400 text-[10px] font-bold text-stone-900">
                {unread}
              </span>
            )}
          </Link>
          <Link
            to="/search"
            aria-label="Search books"
            className="rounded-full p-2 text-stone-700 hover:bg-stone-100"
          >
            <Search className="size-5" aria-hidden />
          </Link>
        </div>
      </header>
      {/* overscroll-contain: our own pull-to-refresh, not the browser's, handles pulling down. */}
      <main ref={main} className="flex-1 overflow-y-auto overscroll-y-contain px-4 pb-28 pt-2">
        <PullToRefresh scroller={main}>
          <Outlet />
        </PullToRefresh>
      </main>
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-10 border-t border-stone-200 bg-surface/95 backdrop-blur"
      >
        <ul className="mx-auto grid max-w-lg grid-cols-5 pb-[env(safe-area-inset-bottom)]">
          {tabs.map(({ to, label, icon: Icon }) =>
            to === '/log' ? (
              // The everyday action, like Strava's record button: raised and always in reach.
              <li key={to} className="flex justify-center">
                <NavLink
                  to={to}
                  className={({ isActive }) =>
                    cn(
                      'group -mt-5 flex flex-col items-center gap-0.5 text-xs font-medium',
                      isActive ? 'text-brand-700' : 'text-stone-600',
                    )
                  }
                >
                  <span className="flex size-14 items-center justify-center rounded-full bg-brand-600 text-on-primary shadow-md ring-4 ring-paper transition-colors group-hover:bg-brand-700">
                    <Icon className="size-6" aria-hidden />
                  </span>
                  {label}
                </NavLink>
              </li>
            ) : (
              <li key={to} className="flex justify-center">
                <NavLink
                  to={to}
                  end={to === '/'}
                  className={({ isActive }) =>
                    cn(
                      'flex flex-col items-center gap-0.5 px-2 pb-2 pt-2.5 text-xs',
                      isActive ? 'font-semibold text-brand-700' : 'text-stone-500',
                    )
                  }
                >
                  {({ isActive }) => (
                    <>
                      <Icon className={cn('size-6', isActive && 'fill-brand-100')} aria-hidden />
                      {label}
                    </>
                  )}
                </NavLink>
              </li>
            ),
          )}
        </ul>
      </nav>
    </div>
  )
}
