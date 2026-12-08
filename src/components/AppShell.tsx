import { Bell, BookOpen, Home, ListOrdered, Plus, Search, Sparkles, User, Users } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router'
import { PullToRefresh } from '@/components/PullToRefresh'
import { useUnreadRecCount } from '@/features/friends/recs'
import { useMyStreak } from '@/features/logs/api'
import { isSupabaseConfigured } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import { useSyncTheme } from '@/features/profile/Appearance'
import { StreakSticker } from '@/components/ui/stickers'
import { copy } from '@/copy'
import { DeskRail } from '@/components/DeskRail'
import { useIsDesk, useIsMid } from '@/lib/useMediaQuery'
import { Avatar } from '@/components/ui/avatar'
import { useAuth } from '@/features/auth/AuthProvider'

const tabs = [
  { to: '/', label: 'Feed', icon: Home },
  { to: '/for-you', label: 'For you', icon: Sparkles },
  { to: '/log', label: 'Log', icon: Plus },
  { to: '/shelves', label: 'Shelves', icon: BookOpen },
  { to: '/profile', label: 'Profile', icon: User },
]

/** The laptop side menu. */
const deskMenu = [
  { to: '/', label: 'Feed', icon: Home },
  { to: '/for-you', label: 'For you', icon: Sparkles },
  { to: '/shelves', label: 'Shelves', icon: BookOpen },
  { to: '/for-you?tab=lists', label: 'Lists', icon: ListOrdered },
  { to: '/people', label: 'Friends', icon: Users },
  { to: '/notifications', label: 'Notifications', icon: Bell },
  { to: '/profile', label: 'Profile', icon: User },
]

export function AppShell() {
  const { profile } = useAuth()
  const desk = useIsDesk()
  const mid = useIsMid()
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
    <div className="mx-auto flex h-full max-w-lg flex-col mid:max-w-none desk:max-w-[1440px]">
      {!isSupabaseConfigured && (
        <p className="bg-amber-100 px-4 py-2 text-center text-xs text-amber-900">
          Supabase is not connected yet. Add your keys to .env.local.
        </p>
      )}
      <header className="flex items-center justify-between gap-2 px-4 pb-1 pt-3 mid:h-16 mid:shrink-0 mid:gap-6 mid:border-b mid:border-stone-200 mid:px-6 mid:py-0">
        <Link to="/" className="font-book flex items-baseline gap-1 text-2xl font-extrabold text-stone-900">
          Social Book
          <span aria-hidden className="size-[9px] rounded-full bg-coral" />
        </Link>
        <Link
          to="/search"
          className="hidden h-10 max-w-md flex-1 items-center gap-2 rounded-full bg-stone-100 px-4 text-sm text-stone-500 mid:flex"
        >
          <Search className="size-4" aria-hidden /> {copy.hints.bookSearch}
        </Link>
        <div className="flex items-center gap-1">
          {days > 0 && (
            <Link to="/log" aria-label={`${days}-day reading streak`} className="mr-1.5">
              <StreakSticker days={days} />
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
            className="rounded-full p-2 text-stone-700 hover:bg-stone-100 mid:hidden"
          >
            <Search className="size-5" aria-hidden />
          </Link>
          <Link
            to="/log"
            className="ml-2 hidden items-center gap-1.5 rounded-full bg-brand-600 px-4 py-2 text-sm font-bold text-on-primary mid:flex"
          >
            <Plus className="size-4" aria-hidden /> Log a read
          </Link>
          <Link to="/profile" aria-label="Your profile" className="ml-2 hidden mid:block">
            <Avatar
              name={profile?.display_name ?? profile?.username ?? '?'}
              url={profile?.avatar_url}
              className="size-9"
            />
          </Link>
        </div>
      </header>
      {/* overscroll-contain: our own pull-to-refresh, not the browser's, handles pulling down. */}
      <div className="flex min-h-0 flex-1">
        {mid && (
          <nav
            aria-label="Sections"
            className="flex w-[72px] shrink-0 flex-col items-center gap-1 overflow-y-auto px-2 py-5 desk:w-[240px] desk:items-stretch desk:px-4"
          >
            {deskMenu.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                end={to === '/'}
                aria-label={desk ? undefined : label}
                title={desk ? undefined : label}
                className={({ isActive }) =>
                  cn(
                    'flex items-center gap-3 rounded-xl p-3 text-sm desk:px-3 desk:py-2.5',
                    isActive && !to.includes('?')
                      ? 'bg-stone-100 font-bold text-stone-900'
                      : 'font-medium text-stone-600 hover:bg-stone-100',
                  )
                }
              >
                <Icon className="size-5" aria-hidden />
                {desk && label}
              </NavLink>
            ))}
          </nav>
        )}
        <main
          ref={main}
          className="min-w-0 flex-1 overflow-y-auto overscroll-y-contain px-4 pb-28 pt-2 mid:px-6 mid:pb-10 mid:pt-6 desk:px-8"
        >
          <div className="mid:mx-auto mid:max-w-2xl desk:max-w-[720px]">
            <PullToRefresh scroller={main}>
              <Outlet />
            </PullToRefresh>
          </div>
        </main>
        {desk && (
          <aside
            aria-label="Your reading"
            className="hidden w-[340px] shrink-0 overflow-y-auto py-6 pr-7 desk:block"
          >
            <DeskRail />
          </aside>
        )}
      </div>
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-10 border-t border-stone-200 bg-surface/95 backdrop-blur mid:hidden"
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
