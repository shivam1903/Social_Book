import type { SocialFields } from '@/types/app'

export type SocialKey = 'x_handle' | 'instagram_handle' | 'linkedin_handle'

type Network = {
  key: SocialKey
  name: string
  placeholder: string
  /** Allowed handle characters (mirrors the check constraints in the profiles table). */
  pattern: RegExp
  /** Hosts a pasted profile link may come from. */
  hosts: RegExp
  url: (handle: string) => string
  icon: string // SVG path, 24x24
}

export const NETWORKS: Network[] = [
  {
    key: 'x_handle',
    name: 'X',
    placeholder: 'yourname',
    pattern: /^[A-Za-z0-9_]{1,15}$/,
    hosts: /(^|\.)(x|twitter)\.com$/i,
    url: (h) => `https://x.com/${h}`,
    icon: 'M18.9 2H22l-6.8 7.8L23 22h-6.2l-4.8-6.3L6.4 22H3.3l7.3-8.3L1 2h6.3l4.4 5.8L18.9 2Zm-1.1 18.2h1.7L6.3 3.7H4.5l13.3 16.5Z',
  },
  {
    key: 'instagram_handle',
    name: 'Instagram',
    placeholder: 'yourname',
    pattern: /^[A-Za-z0-9_.]{1,30}$/,
    hosts: /(^|\.)instagram\.com$/i,
    url: (h) => `https://instagram.com/${h}`,
    icon: 'M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10Zm0 8.2a3.2 3.2 0 1 1 0-6.4 3.2 3.2 0 0 1 0 6.4ZM17.3 5.5a1.2 1.2 0 1 0 0 2.4 1.2 1.2 0 0 0 0-2.4ZM12 2c-2.7 0-3 0-4.1.1C4.3 2.3 2.3 4.3 2.1 7.9 2 9 2 9.3 2 12s0 3 .1 4.1c.2 3.6 2.2 5.6 5.8 5.8 1.1.1 1.4.1 4.1.1s3 0 4.1-.1c3.6-.2 5.6-2.2 5.8-5.8.1-1.1.1-1.4.1-4.1s0-3-.1-4.1c-.2-3.6-2.2-5.6-5.8-5.8C15 2 14.7 2 12 2Zm0 1.8c2.7 0 3 0 4 .1 2.7.1 4 1.4 4.1 4.1.1 1 .1 1.3.1 4s0 3-.1 4c-.1 2.7-1.4 4-4.1 4.1-1 .1-1.3.1-4 .1s-3 0-4-.1c-2.7-.1-4-1.4-4.1-4.1-.1-1-.1-1.3-.1-4s0-3 .1-4C4 5.3 5.3 4 8 3.9c1-.1 1.3-.1 4-.1Z',
  },
  {
    key: 'linkedin_handle',
    name: 'LinkedIn',
    placeholder: 'your-name',
    pattern: /^[A-Za-z0-9_-]{3,100}$/,
    hosts: /(^|\.)linkedin\.com$/i,
    url: (h) => `https://www.linkedin.com/in/${h}`,
    icon: 'M20.4 2H3.6C2.7 2 2 2.7 2 3.6v16.8c0 .9.7 1.6 1.6 1.6h16.8c.9 0 1.6-.7 1.6-1.6V3.6c0-.9-.7-1.6-1.6-1.6ZM8 19H5V9.5h3V19ZM6.5 8.2a1.7 1.7 0 1 1 0-3.5 1.7 1.7 0 0 1 0 3.5ZM19 19h-3v-4.6c0-1.1 0-2.5-1.5-2.5S12.8 13 12.8 14.3V19h-3V9.5h2.8v1.3h.1c.4-.7 1.4-1.5 2.8-1.5 3 0 3.5 2 3.5 4.5V19Z',
  },
]

/**
 * A handle from what the reader typed: "@name", "name", or a pasted profile link.
 * Returns '' for empty input and null when it isn't a valid handle for that network.
 */
export function parseHandle(network: Network, input: string): string | null {
  let s = input.trim()
  if (!s) return ''
  if (/^(https?:\/\/)?([\w-]+\.)*[\w-]+\.com\//i.test(s)) {
    try {
      const u = new URL(/^https?:/i.test(s) ? s : `https://${s}`)
      if (!network.hosts.test(u.hostname)) return null
      const parts = u.pathname.split('/').filter(Boolean)
      s = (network.key === 'linkedin_handle' && parts[0] === 'in' ? parts[1] : parts[0]) ?? ''
    } catch {
      return null
    }
  }
  s = s.replace(/^@/, '')
  return network.pattern.test(s) ? s : null
}

/** Icon links to a reader's social accounts; nothing when they have none. */
export function SocialLinks({ profile }: { profile: Partial<SocialFields> }) {
  const linked = NETWORKS.filter((n) => profile[n.key])
  if (!linked.length) return null
  return (
    <ul className="flex gap-1">
      {linked.map((n) => (
        <li key={n.key}>
          <a
            href={n.url(profile[n.key]!)}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`${n.name}: ${profile[n.key]}`}
            className="flex size-8 items-center justify-center rounded-full text-stone-600 hover:bg-stone-100"
          >
            <SocialIcon path={n.icon} />
          </a>
        </li>
      ))}
    </ul>
  )
}

export function SocialIcon({ path, className = 'size-4' }: { path: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden className={className}>
      <path d={path} />
    </svg>
  )
}
