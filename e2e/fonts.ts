import { expect } from '@playwright/test'
import type { Locator, Page } from '@playwright/test'

/**
 * Waits until the screen is drawn and its web fonts have loaded, before a test measures the page in pixels.
 * The Drawn look's font makes lines taller when it arrives, so a place read before it is stale.
 * The screen comes first: `document.fonts` reads `loaded` before any font has been asked for.
 */
export async function waitForFonts(page: Page, screen: Locator): Promise<void> {
  await expect(screen).toBeVisible()
  await page.evaluate('document.fonts.ready.then(() => 0)')
}
