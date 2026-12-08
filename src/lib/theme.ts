/** The reader's appearance choice: follow the device, or always light or dark. */
export type ThemeChoice = 'device' | 'light' | 'dark'

declare global {
  interface Window {
    /** Set by the inline script in index.html; re-reads the choice and repaints. */
    __applyTheme?: () => void
  }
}

export function themeChoice(): ThemeChoice {
  try {
    const t = localStorage.getItem('theme')
    return t === 'light' || t === 'dark' ? t : 'device'
  } catch {
    return 'device'
  }
}

export function setThemeChoice(choice: ThemeChoice) {
  try {
    if (choice === 'device') localStorage.removeItem('theme')
    else localStorage.setItem('theme', choice)
  } catch {
    // Private mode without storage: the choice lasts for this page only.
  }
  window.__applyTheme?.()
}
