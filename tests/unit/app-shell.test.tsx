import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import App from '@/App'

describe('App shell', () => {
  it('shows the five bottom tabs', () => {
    render(<App />)
    for (const label of ['Feed', 'For you', 'Log', 'Shelves', 'Profile']) {
      expect(screen.getByRole('link', { name: label })).toBeInTheDocument()
    }
  })
})
