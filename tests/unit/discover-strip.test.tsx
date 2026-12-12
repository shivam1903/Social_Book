import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const state = vi.hoisted(() => ({
  popular: [] as { id: string; title: string; authors: string[]; cover_url: null; readers: number }[],
  popularPending: false,
  trending: [] as { id: string; title: string; authors: string[]; cover_url: null }[],
  desk: false,
}))

vi.mock('@/features/feed/discoverApi', () => ({
  usePopularHere: () => ({ data: state.popular, isPending: state.popularPending }),
  useOutsideLists: () => ({ data: { trending: state.trending, fresh: [] }, isPending: false }),
  useSuggestedReaders: () => ({ data: [] }),
}))
vi.mock('@/lib/useMediaQuery', () => ({ useIsDesk: () => state.desk }))
vi.mock('@/features/friends/FollowButton', () => ({ FollowButton: () => null }))

import { Discover } from '@/features/feed/Discover'

const book = (i: number) => ({ id: `b${i}`, title: `Book ${i}`, authors: ['A'], cover_url: null })

function strip() {
  render(
    <MemoryRouter>
      <Discover compact />
    </MemoryRouter>,
  )
}

describe('Feed strip above the first post', () => {
  afterEach(cleanup)
  beforeEach(() => {
    state.popular = [1, 2, 3].map((i) => ({ ...book(i), readers: i }))
    state.popularPending = false
    state.trending = [book(9)]
    state.desk = false
  })

  it('shows Popular on Social Book on phones, with reader counts', () => {
    strip()
    expect(screen.getByRole('list', { name: 'Popular on Social Book' })).toBeInTheDocument()
    expect(screen.getByText('3 readers here')).toBeInTheDocument()
    expect(screen.getByText('1 reader here')).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Trending this week' })).not.toBeInTheDocument()
  })

  it('falls back to Trending when fewer than 3 books are popular here', () => {
    state.popular = state.popular.slice(0, 2)
    strip()
    expect(screen.getByRole('list', { name: 'Trending this week' })).toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Popular on Social Book' })).not.toBeInTheDocument()
  })

  it('on laptops leaves popular to the side rail', () => {
    state.desk = true
    strip()
    expect(screen.queryByRole('list', { name: 'Popular on Social Book' })).not.toBeInTheDocument()
    expect(screen.queryByRole('list', { name: 'Trending this week' })).not.toBeInTheDocument()
  })

  it('shows nothing while the popular list is still loading', () => {
    state.popular = []
    state.popularPending = true
    strip()
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
  })
})
