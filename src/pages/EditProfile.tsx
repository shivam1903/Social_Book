import { Camera, ChevronRight, ExternalLink, SlidersHorizontal } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { useRef, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { Avatar } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useAuth } from '@/features/auth/AuthProvider'
import { useUpdateProfile } from '@/features/profile/api'
import { NETWORKS, parseHandle, SocialIcon, type SocialKey } from '@/features/profile/socials'
import { useDebounced } from '@/features/books/BookSearch'
import { invoke } from '@/lib/invoke'
import { supabase } from '@/lib/supabase'

const PHOTO_SIZE = 512

/** Center-crops a photo to a square and shrinks it to 512px JPEG. */
async function squarePhoto(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file)
  const side = Math.min(bitmap.width, bitmap.height)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = Math.min(PHOTO_SIZE, side)
  canvas
    .getContext('2d')!
    .drawImage(
      bitmap,
      (bitmap.width - side) / 2,
      (bitmap.height - side) / 2,
      side,
      side,
      0,
      0,
      canvas.width,
      canvas.height,
    )
  bitmap.close()
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Could not read that photo.'))),
      'image/jpeg',
      0.85,
    ),
  )
}

/** Photo, name, bio, social accounts, and a way into taste settings. */
export function EditProfile() {
  const { session, profile } = useAuth()
  const uid = session?.user.id
  const update = useUpdateProfile(uid)
  const navigate = useNavigate()
  const fileRef = useRef<HTMLInputElement>(null)
  const [photo, setPhoto] = useState<string | null>(profile?.avatar_url ?? null)
  const [uploading, setUploading] = useState(false)
  const [name, setName] = useState(profile?.display_name ?? '')
  const [bio, setBio] = useState(profile?.bio ?? '')
  const [socials, setSocials] = useState<Record<SocialKey, string>>({
    x_handle: profile?.x_handle ?? '',
    instagram_handle: profile?.instagram_handle ?? '',
    linkedin_handle: profile?.linkedin_handle ?? '',
  })
  const [error, setError] = useState<string | null>(null)
  const taste = [...(profile?.genres ?? []), ...(profile?.moods ?? [])]

  const parsed = Object.fromEntries(NETWORKS.map((n) => [n.key, parseHandle(n, socials[n.key])])) as Record<
    SocialKey,
    string | null
  >
  const invalid = NETWORKS.filter((n) => parsed[n.key] === null)

  async function pickPhoto(file: File | undefined) {
    if (!file || !uid) return
    setError(null)
    setUploading(true)
    try {
      const blob = await squarePhoto(file)
      const path = `${uid}/${Date.now()}.jpg`
      const { error: upErr } = await supabase!.storage
        .from('avatars')
        .upload(path, blob, { contentType: 'image/jpeg' })
      if (upErr) throw upErr
      setPhoto(supabase!.storage.from('avatars').getPublicUrl(path).data.publicUrl)
    } catch (e) {
      setError((e as { message?: string }).message ?? 'Could not upload that photo.')
    } finally {
      setUploading(false)
      if (fileRef.current) fileRef.current.value = ''
    }
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    if (invalid.length) return setError(`Check your ${invalid.map((n) => n.name).join(' and ')} username.`)
    setError(null)
    await update.mutateAsync({
      avatar_url: photo,
      display_name: name.trim() || null,
      bio: bio.trim() || null,
      x_handle: parsed.x_handle || null,
      instagram_handle: parsed.instagram_handle || null,
      linkedin_handle: parsed.linkedin_handle || null,
    })
    navigate('/profile')
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">Edit profile</h1>

      <div className="flex items-center gap-4">
        <Avatar name={name || profile?.username} url={photo} className="size-20 text-3xl" />
        <div className="flex flex-col items-start gap-1">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={uploading}
            onClick={() => fileRef.current?.click()}
          >
            <Camera className="size-4" aria-hidden />
            {uploading ? 'Uploading…' : photo ? 'Change photo' : 'Add photo'}
          </Button>
          {photo && (
            <button type="button" onClick={() => setPhoto(null)} className="px-1 text-sm text-stone-500">
              Remove photo
            </button>
          )}
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            aria-label="Profile photo"
            onChange={(e) => void pickPhoto(e.target.files?.[0])}
          />
        </div>
      </div>

      <label className="flex flex-col gap-1 text-sm font-medium">
        Name
        <Input value={name} maxLength={50} onChange={(e) => setName(e.target.value)} />
      </label>
      <label className="flex flex-col gap-1 text-sm font-medium">
        Bio
        <textarea
          value={bio}
          maxLength={160}
          rows={2}
          placeholder="What you love to read"
          onChange={(e) => setBio(e.target.value)}
          className="rounded-xl border border-stone-300 bg-white p-3 font-normal outline-none focus:border-brand-500"
        />
        <span className="self-end text-xs font-normal text-stone-400">{bio.length}/160</span>
      </label>

      <section aria-labelledby="socials" className="flex flex-col gap-2">
        <h2 id="socials" className="font-semibold">
          Socials
        </h2>
        <p className="-mt-1 text-sm text-stone-500">Readers can tap these on your profile to find you.</p>
        <ul className="flex flex-col divide-y divide-stone-200 rounded-2xl border border-stone-200 bg-white">
          {NETWORKS.map((n) => (
            <SocialRow
              key={n.key}
              network={n}
              value={socials[n.key]}
              handle={parsed[n.key]}
              onChange={(v) => setSocials({ ...socials, [n.key]: v })}
            />
          ))}
        </ul>
      </section>

      <div className="flex flex-col gap-2">
        <h2 className="font-semibold">Your taste</h2>
        {taste.length > 0 && (
          <ul className="flex flex-wrap gap-1.5">
            {taste.map((t) => (
              <li key={t} className="rounded-full bg-brand-50 px-3 py-1 text-sm text-brand-700">
                {t}
              </li>
            ))}
          </ul>
        )}
        <Link
          to="/profile/taste"
          className="flex items-center gap-3 rounded-2xl border border-stone-200 bg-white px-4 py-3"
        >
          <SlidersHorizontal className="size-5 text-brand-600" aria-hidden />
          <span className="flex-1 font-medium">Edit taste</span>
          <ChevronRight className="size-5 text-stone-400" aria-hidden />
        </Link>
      </div>

      {(error || update.error) && <p className="text-sm text-red-700">{error ?? update.error?.message}</p>}
      <div className="flex gap-2">
        <Button type="submit" className="flex-1" disabled={update.isPending || uploading}>
          {update.isPending ? 'Saving…' : 'Save'}
        </Button>
        <Button type="button" variant="ghost" onClick={() => navigate('/profile')}>
          Cancel
        </Button>
      </div>
    </form>
  )
}

/**
 * One network. "Connect" opens a box for a profile link or username, shows the exact link it
 * makes, and saves it only after the reader opens that link and taps "Yes, that's me": a
 * mistyped handle (5 L's or 4?) shows up as the wrong profile before it's saved. For X we
 * also ask X whether the account exists.
 */
function SocialRow({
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
                  className="inline-flex h-8 items-center gap-1 rounded-full border border-stone-300 bg-white px-3 text-sm font-medium"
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
