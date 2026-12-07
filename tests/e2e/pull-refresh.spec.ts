import { expect, test } from '@playwright/test'
import { admin, markOnboarded, signInNewUser } from './fixtures.ts'

test.skip(!admin, 'SUPABASE_URL / SUPABASE_SECRET_KEY not set')
test.use({ viewport: { width: 375, height: 740 }, hasTouch: true, isMobile: true })

/** Dispatches a one-finger drag on the page's scroller (Playwright has no touch drag). */
async function pull(page: import('@playwright/test').Page, dy: number, release = true) {
  await page.locator('main').evaluate(
    (el, { dy, release }) => {
      // Touches land on whatever is under the finger, not on the scroller itself.
      const target = el.querySelector('section, div') ?? el
      const touch = (y: number, x = 180) => new Touch({ identifier: 1, target, clientX: x, clientY: y })
      target.dispatchEvent(new TouchEvent('touchstart', { touches: [touch(200)], bubbles: true }))
      // A real finger wobbles sideways a little before the pull.
      target.dispatchEvent(
        new TouchEvent('touchmove', { touches: [touch(201, 183)], bubbles: true, cancelable: true }),
      )
      for (let y = 200; y <= 200 + dy; y += 20)
        el.dispatchEvent(
          new TouchEvent('touchmove', { touches: [touch(y)], bubbles: true, cancelable: true }),
        )
      if (release) target.dispatchEvent(new TouchEvent('touchend', { touches: [], bubbles: true }))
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

for (const path of ['/', '/for-you', '/notifications', '/shelves', '/profile']) {
  test(`pull to refresh works on ${path}`, async ({ page, baseURL }) => {
    const userId = await signInNewUser(page, baseURL!)
    await markOnboarded(userId)
    await page.goto(path)
    await page.waitForLoadState('networkidle')
    await pull(page, 200)
    await expect(page.getByTestId('pull-indicator')).toContainText('Updated')
  })
}
