import { expect, test } from '@playwright/test'
import type { Browser, Page } from '@playwright/test'

/** A player in a browser of their own, in the room with this code, with this shape. */
async function join(browser: Browser, code: string, shape: string): Promise<Page> {
  const context = await browser.newContext({
    baseURL: test.info().project.use.baseURL,
    locale: 'nl-NL',
  })
  const page = await context.newPage()
  await page.goto(`/kamer/${code}`)
  await page.getByRole('button', { name: shape, exact: true }).click()
  return page
}

const cell = (page: Page, row: number, col: number) =>
  page.getByRole('button', { name: new RegExp(`^Rij ${row.toString()}, kolom ${col.toString()}:`) })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

test('two players use the eraser and the bomb in a room', async ({ browser, request }) => {
  // No screen offers the setting yet (#232): the room is asked for as that screen will.
  const made = await request.post('/api/rooms', {
    data: { width: 7, height: 7, winLength: 5, tools: true },
  })
  const { code } = (await made.json()) as { code: string }
  const anna = await join(browser, code, 'kruis')
  const bo = await join(browser, code, 'cirkel')

  await cell(anna, 1, 1).click()
  await cell(bo, 2, 2).click()

  await button(anna, 'Gum gebruiken').click()
  await cell(anna, 2, 2).click()
  await expect(cell(anna, 2, 2)).toHaveAccessibleName('Rij 2, kolom 2: cirkel, gaat weg')
  // Aiming removes nothing.
  await expect(cell(bo, 2, 2)).toHaveAccessibleName('Rij 2, kolom 2: cirkel')
  await button(anna, 'Gum uit').click()
  await expect(cell(bo, 2, 2)).toHaveAccessibleName('Rij 2, kolom 2: leeg, net weg: cirkel')
  await expect(bo.getByText('Na de gum: jij bent aan de beurt')).toBeVisible()

  await button(bo, 'Bom gebruiken').click()
  await cell(bo, 1, 1).click()
  await button(bo, 'Laat vallen').click()
  await expect(cell(anna, 1, 1)).toHaveAccessibleName('Rij 1, kolom 1: leeg, net weg: kruis')
  await expect(anna.getByText('Na de bom: jij bent aan de beurt')).toBeVisible()
  await expect(anna.getByRole('img', { name: 'Gum, al gebruikt' })).toBeVisible()
})
