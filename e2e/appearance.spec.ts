import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'

const html = (page: Page) => page.locator('html')

test('the first look is Getekend, and light or dark is what the system says', async ({
  browser,
}) => {
  for (const [colorScheme, scheme] of [
    ['light', 'light'],
    ['dark', 'dark'],
  ] as const) {
    const context = await browser.newContext({
      baseURL: test.info().project.use.baseURL,
      locale: 'nl-NL',
      colorScheme,
    })
    const page = await context.newPage()
    await page.goto('/')
    await expect(html(page)).toHaveAttribute('data-look', 'drawn')
    await expect(html(page)).toHaveAttribute('data-scheme', scheme)
    await context.close()
  }
})

test('a person chooses a theme and light or dark, which is there at once and after a reload', async ({
  page,
}) => {
  await page.goto('/instellingen')
  await page.getByRole('button', { name: 'Speels' }).click()
  await page.getByRole('button', { name: 'Donker' }).click()
  await expect(html(page)).toHaveAttribute('data-look', 'playful')
  await expect(html(page)).toHaveAttribute('data-scheme', 'dark')

  // The script in the head puts it back before anything is drawn: look at the page as it loads.
  await page.reload()
  await expect(html(page)).toHaveAttribute('data-look', 'playful')
  await expect(html(page)).toHaveAttribute('data-scheme', 'dark')

  // It holds for the other screens too, and the game still plays.
  await page.getByRole('link', { name: 'Start', exact: true }).click()
  await page.getByRole('link', { name: 'Samen op één scherm' }).click()
  await page.getByRole('button', { name: 'Start' }).click()
  await expect(page.getByRole('group', { name: 'Speelveld' })).toBeVisible()
  await expect(html(page)).toHaveAttribute('data-look', 'playful')
})

test('every look paints its own background, and the page never scrolls sideways', async ({
  page,
}) => {
  await page.goto('/instellingen')
  const backgrounds = [
    ['Getekend', /url\(/],
    ['Speels', /linear-gradient/],
    ['Rustig', /^none$/],
  ] as const
  for (const [look, background] of backgrounds) {
    await page.getByRole('button', { name: look }).click()
    await expect(page.locator('body'), look).toHaveCSS('background-image', background)
    const wider = await page.evaluate(
      'document.documentElement.scrollWidth > document.documentElement.clientWidth',
    )
    expect(wider, `${look} scrolls sideways`).toBe(false)
  }
})

test('the menu is at the bottom of the window on every screen, and covers none of the end of a page', async ({
  page,
}) => {
  const viewport = page.viewportSize()
  const menu = page.getByRole('navigation', { name: 'Hoofdmenu' })
  const atTheBottom = async () => {
    const box = await menu.boundingBox()
    expect(box).not.toBeNull()
    expect(Math.round((box?.y ?? 0) + (box?.height ?? 0))).toBe(viewport?.height)
    expect(box?.width).toBe(viewport?.width)
  }

  // A long page: the menu is at the bottom of the window before scrolling, sticky and not fixed.
  await page.goto('/instellingen')
  await expect(page.getByRole('contentinfo')).toHaveCount(0)
  await expect(menu).toHaveCSS('position', 'sticky')
  expect(
    await page.evaluate('document.documentElement.scrollHeight > window.innerHeight + 200'),
  ).toBe(true)
  await atTheBottom()

  // At the end of the page it sits after the content: the last of the screen is above it.
  await page.evaluate('window.scrollTo(0, document.documentElement.scrollHeight)')
  await atTheBottom()
  const last = await page.locator('main > *').last().boundingBox()
  const bar = await menu.boundingBox()
  expect((last?.y ?? 0) + (last?.height ?? 0)).toBeLessThanOrEqual(bar?.y ?? 0)

  // In a game on a phone too, with only the title for a screen reader and no way back above it.
  await page.goto('/samen')
  await atTheBottom()
  await expect(page.getByRole('link', { name: 'Terug naar het begin' })).toHaveCount(0)
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1)
  expect((await page.locator('header').boundingBox())?.height).toBe(0)

  // A screen reached through the menu starts at its top.
  await page.goto('/instellingen')
  await page.evaluate('window.scrollTo(0, document.documentElement.scrollHeight)')
  await menu.getByRole('link', { name: 'Spellen' }).click()
  await expect(page).toHaveURL(/\/spellen$/)
  await expect.poll(() => page.evaluate('window.scrollY')).toBe(0)
})

test('the menu stops sticking while the keyboard is open on a text field', async ({ page }) => {
  await page.goto('/instellingen')
  const menu = page.getByRole('navigation', { name: 'Hoofdmenu' })
  await page.getByRole('textbox').first().focus()
  await expect(menu).toHaveCSS('position', 'relative')
  await page.getByRole('textbox').first().blur()
  await expect(menu).toHaveCSS('position', 'sticky')
})

test('a phone that is turned gets a compact menu, with tabs of 44 by 44 px at least', async ({
  page,
}) => {
  await page.setViewportSize({ width: 915, height: 412 })
  await page.goto('/samen')
  const menu = page.getByRole('navigation', { name: 'Hoofdmenu' })
  const box = await menu.boundingBox()
  expect(box?.height).toBeLessThanOrEqual(56)
  for (const link of await menu.getByRole('link').all()) {
    const tab = await link.boundingBox()
    expect(tab?.width).toBeGreaterThanOrEqual(44)
    expect(tab?.height).toBeGreaterThanOrEqual(44)
  }
})

test('the choices of the look are on the settings page, which the menu opens', async ({ page }) => {
  await page.goto('/')
  await page
    .getByRole('navigation', { name: 'Hoofdmenu' })
    .getByRole('link', { name: 'Instellingen' })
    .click()
  await expect(page).toHaveURL(/\/instellingen$/)
  await expect(page.getByRole('region', { name: 'Uiterlijk' })).toBeVisible()
  await expect(page.getByRole('group', { name: 'Taal' })).toBeVisible()
})
