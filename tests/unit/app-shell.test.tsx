import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { describe, expect, it } from 'vitest'
import { AppShell } from '@/components/AppShell'
import App from '@/App'

describe('App shell', () => {
  it('shows the five bottom tabs', () => {
    render(
      <MemoryRouter>
        <Routes>
          <Route element={<AppShell />}>
            <Route index element={<p>home</p>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    )
    for (const label of ['Feed', 'For you', 'Log', 'Shelves', 'Profile']) {
      expect(screen.getByRole('link', { name: label })).toBeInTheDocument()
    }
  })

  it('sends signed-out visitors to sign-in', async () => {
    window.history.pushState({}, '', '/shelves')
    render(<App />)
    expect(await screen.findByRole('heading', { name: 'Social Book' })).toBeInTheDocument()
    expect(window.location.pathname).toBe('/sign-in')
  })
})
