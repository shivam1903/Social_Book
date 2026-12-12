import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it } from 'vitest'
import App from '@/App'

describe('Legal pages', () => {
  afterEach(cleanup)

  it.each([
    ['/privacy', 'Privacy policy'],
    ['/terms', 'Terms of service'],
  ])('%s is public to signed-out visitors', async (path, heading) => {
    window.history.pushState({}, '', path)
    render(<App />)
    expect(await screen.findByRole('heading', { level: 1, name: heading })).toBeInTheDocument()
    expect(window.location.pathname).toBe(path)
    expect(screen.getAllByRole('link', { name: 'shivam234agrawal@gmail.com' })[0]).toHaveAttribute(
      'href',
      'mailto:shivam234agrawal@gmail.com',
    )
    expect(screen.getByText('Last updated 12 December 2026')).toBeInTheDocument()
  })

  it('sign-in links to both pages', async () => {
    window.history.pushState({}, '', '/sign-in')
    render(<App />)
    expect(await screen.findByRole('link', { name: 'Privacy policy' })).toHaveAttribute('href', '/privacy')
    expect(screen.getByRole('link', { name: 'Terms of service' })).toHaveAttribute('href', '/terms')
  })
})
