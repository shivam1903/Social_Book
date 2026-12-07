import { expect, test } from '@playwright/test'
import { admin, markOnboarded, signInNewUser } from './fixtures.ts'

test.skip(!admin, 'SUPABASE_URL / SUPABASE_SECRET_KEY not set')
test.use({ viewport: { width: 375, height: 740 }, hasTouch: true, isMobile: true })

/** Dispatches a one-finger drag on the page's scroller (Playwright has no touch drag). */
async function pull(page: import('@playwright/test').Page, dy: number, release = true) {
  await page.locator('main').evaluate(
    (el, { dy, release }) => {
      const touch = (y: number) => new Touch({ identifier: 1, target: el, clientX: 180, clientY: y })
      el.dispatchEvent(new TouchEvent('touchstart', { touches: [touch(200)], bubbles: true }))
      for (let y = 200; y <= 200 + dy; y += 20)
        el.dispatchEvent(
          new TouchEvent('touchmove', { touches: [touch(y)], bubbles: true, cancelable: true }),
        )
      if (release) el.dispatchEvent(new TouchEvent('touchend', { touches: [], bubbles: true }))
    },
    { dy, release },
  )
}

test('pulling down at the top shows a refresh indicator and refreshes', async ({ page, baseURL }) => {
  const userId = await signInNewUser(page, baseURL!)
  await markOnboarded(userId)
  await page.goto('/')
  const indicator = page.getByTestId('pull-indicator')

  await pull(page, 60, false)
  await expect(indicator).toContainText('Pull to refresh')
  await pull(page, 200, false)
  await expect(indicator).toContainText('Let go to refresh')

  await pull(page, 200)
  await expect(indicator).toContainText(/Refreshing…|Updated/)
  await expect(indicator).toContainText('Updated')
  await expect(indicator).toHaveCSS('height', '0px')
})
