import { Bell, BookOpen, Home, PenLine, Search, Sparkles, User } from 'lucide-react'
import { Link, NavLink, Outlet } from 'react-router'
import { useUnreadRecCount } from '@/features/friends/recs'
import { isSupabaseConfigured } from '@/lib/supabase'
import { cn } from '@/lib/utils'

const tabs = [
  { to: '/', label: 'Feed', icon: Home },
  { to: '/for-you', label: 'For you', icon: Sparkles },
  { to: '/log', label: 'Log', icon: PenLine },
  { to: '/shelves', label: 'Shelves', icon: BookOpen },
  { to: '/profile', label: 'Profile', icon: User },
]

export function AppShell() {
  const unread = useUnreadRecCount()
  return (
    <div className="mx-auto flex h-full max-w-lg flex-col">
      {!isSupabaseConfigured && (
        <p className="bg-amber-100 px-4 py-2 text-center text-xs text-amber-900">
          Supabase is not connected yet. Add your keys to .env.local.
        </p>
      )}
      <header className="flex items-center justify-between px-4 pt-3">
        <Link to="/" className="font-bold text-brand-600">
          Social Book
        </Link>
        <div className="flex items-center">
          <Link
            to="/notifications"
            aria-label={unread ? `Notifications, ${unread} new` : 'Notifications'}
            className="relative rounded-full p-2 hover:bg-stone-100"
          >
            <Bell className="size-5" aria-hidden />
            {unread > 0 && (
              <span className="absolute right-0.5 top-0.5 flex size-4 items-center justify-center rounded-full bg-brand-600 text-[10px] font-bold text-white">
                {unread}
              </span>
            )}
          </Link>
          <Link to="/search" aria-label="Search books" className="rounded-full p-2 hover:bg-stone-100">
            <Search className="size-5" aria-hidden />
          </Link>
        </div>
      </header>
      <main className="flex-1 overflow-y-auto px-4 pb-24 pt-2">
        <Outlet />
      </main>
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 border-t border-stone-200 bg-white/95 backdrop-blur"
      >
        <ul className="mx-auto flex max-w-lg justify-around pb-[env(safe-area-inset-bottom)]">
          {tabs.map(({ to, label, icon: Icon }) => (
            <li key={to}>
              <NavLink
                to={to}
                end={to === '/'}
                className={({ isActive }) =>
                  cn(
                    'flex flex-col items-center gap-0.5 px-3 py-2 text-xs',
                    isActive ? 'text-brand-600' : 'text-stone-500',
                  )
                }
              >
                <Icon className="size-6" aria-hidden />
                {label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}
