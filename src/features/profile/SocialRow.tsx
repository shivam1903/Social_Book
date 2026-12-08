import { useQuery } from '@tanstack/react-query'
import { ExternalLink } from 'lucide-react'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useDebounced } from '@/features/books/BookSearch'
import { invoke } from '@/lib/invoke'
import { NETWORKS, parseHandle, SocialIcon } from './socials'

/**
 * One network. "Connect" opens a box for a profile link or username, shows the exact link it
 * makes, and saves it only after the reader opens that link and taps "Yes, that's me": a
 * mistyped handle (5 L's or 4?) shows up as the wrong profile before it's saved. For X we
 * also ask X whether the account exists.
 */
export function SocialRow({
  network: n,
  value,
  handle,
  onChange,
}: {
  network: (typeof NETWORKS)[number]
  /** The saved (confirmed) value. */
  value: string
  handle: string | null
  onChange: (v: string) => void
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)
  const [opened, setOpened] = useState(false)
  const draftHandle = parseHandle(n, draft)
  const xCheck = useXHandleCheck(n.key === 'x_handle' && editing ? draftHandle : null)
  const linked = Boolean(handle) && !editing

  function start() {
    setDraft(value)
    setOpened(false)
    setEditing(true)
  }
  function confirm() {
    if (!draftHandle) return
    onChange(draftHandle)
    setEditing(false)
  }

  return (
    <li className="flex flex-col gap-2 px-4 py-3" data-testid={`social-${n.key}`}>
      <div className="flex items-center gap-3">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-stone-100 text-stone-800">
          <SocialIcon path={n.icon} className="size-4" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium">{n.name}</p>
          {linked ? (
            <a
              href={n.url(handle!)}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1 truncate text-sm text-brand-700"
            >
              @{handle} <ExternalLink className="size-3" aria-hidden />
            </a>
          ) : (
            !editing && <p className="text-sm text-stone-500">Not connected</p>
          )}
        </div>
        {linked ? (
          <div className="flex gap-1">
            <Button type="button" size="sm" variant="ghost" onClick={start}>
              Change
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="text-stone-500"
              onClick={() => onChange('')}
            >
              Remove
            </Button>
          </div>
        ) : (
          !editing && (
            <Button type="button" size="sm" variant="outline" onClick={start}>
              Connect
            </Button>
          )
        )}
      </div>
      {editing && (
        <div className="flex flex-col gap-2">
          <Input
            aria-label={`${n.name} profile link or username`}
            value={draft}
            placeholder={`Paste your ${n.name} profile link`}
            autoFocus
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            aria-invalid={draftHandle === null}
            onChange={(e) => {
              setDraft(e.target.value)
              setOpened(false)
            }}
            onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
          />
          {draftHandle === null && (
            <span className="text-xs text-red-700">That doesn’t look like a valid {n.name} profile.</span>
          )}
          {draftHandle && (
            <div className="flex flex-col gap-2 rounded-xl bg-stone-50 p-3" data-testid="social-check">
              <p className="text-sm text-stone-700">
                Check this is you:{' '}
                <span className="font-medium break-all">
                  {n.url(draftHandle).replace(/^https:\/\/(www\.)?/, '')}
                </span>
              </p>
              {xCheck === false && (
                <p role="alert" className="text-sm text-red-700">
                  We couldn’t find @{draftHandle} on X. Check the spelling.
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <a
                  href={n.url(draftHandle)}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => setOpened(true)}
                  className="inline-flex h-8 items-center gap-1 rounded-full border border-stone-300 bg-surface px-3 text-sm font-medium"
                >
                  Open to check <ExternalLink className="size-3.5" aria-hidden />
                </a>
                <Button type="button" size="sm" disabled={!opened || xCheck === false} onClick={confirm}>
                  Yes, that’s me
                </Button>
              </div>
              {!opened && (
                <p className="text-xs text-stone-500">Open the link first to make sure it’s your profile.</p>
              )}
            </div>
          )}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="self-start"
            onClick={() => setEditing(false)}
          >
            Cancel
          </Button>
        </div>
      )}
    </li>
  )
}

/** Whether an X handle exists: false when X says no such account; true or null otherwise. */
function useXHandleCheck(handle: string | null | undefined): boolean | null {
  const q = useDebounced(handle ?? '', 600)
  const { data } = useQuery({
    queryKey: ['x-handle', q],
    enabled: q.length > 0,
    staleTime: Infinity,
    retry: 0,
    meta: { quiet: true },
    queryFn: () => invoke<{ exists: boolean | null }>('check-social', { handle: q }),
  })
  return q === handle ? (data?.exists ?? null) : null
}
