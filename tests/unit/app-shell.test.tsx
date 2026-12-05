import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { describe, expect, it } from 'vitest'
import { AppShell } from '@/components/AppShell'
import App from '@/App'
import { AuthProvider } from '@/features/auth/AuthProvider'

describe('App shell', () => {
  it('shows the five bottom tabs', () => {
    render(
      <QueryClientProvider client={new QueryClient()}>
        <AuthProvider>
          <MemoryRouter>
            <Routes>
              <Route element={<AppShell />}>
                <Route index element={<p>home</p>} />
              </Route>
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      </QueryClientProvider>,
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
