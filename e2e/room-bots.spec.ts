import { expect, test } from '@playwright/test'
import type { Browser, Page } from '@playwright/test'
import { storedGameSchema } from '../shared/protocol.ts'

/** A player in a browser of their own: separate storage, so a separate token. */
async function newPlayer(browser: Browser, name: string): Promise<Page> {
  const context = await browser.newContext({
    baseURL: test.info().project.use.baseURL,
    locale: 'nl-NL',
  })
  const page = await context.newPage()
  await page.goto('/instellingen')
  await page.getByLabel('Je naam (hoeft niet)').fill(name)
  await page.getByRole('link', { name: 'Start', exact: true }).click()
  return page
}

const ENDED = /gewonnen|Gelijkspel/

/** Plays the first free cell when it is this player's turn; false once the game is over. */
async function playIfMyTurn(page: Page): Promise<boolean> {
  const status = await page.locator('.game-status').textContent()
  if (ENDED.test(status ?? '')) return false
  if (/Jij begint|Jij bent aan de beurt/.test(status ?? ''))
    await page.locator('.cell[aria-disabled="false"]').first().click()
  return true
}

test('two people and a bot the maker put on a seat play a room game to its end, with the bot kept', async ({
  browser,
}) => {
  test.setTimeout(90_000)
  const anna = await newPlayer(browser, 'Anna')
  await anna.getByRole('button', { name: /Aanpassen/ }).click()
  await anna.getByLabel('Aantal spelers').selectOption('3')
  await anna.getByRole('button', { name: 'Nieuwe kamer' }).click()
  await expect(anna.getByText('Plek 3: nog vrij')).toBeVisible()
  const code = (await anna.locator('.room-code').textContent()) ?? ''
  await anna.getByRole('button', { name: 'kruis', exact: true }).click()

  // The maker puts a bot on the third seat; the second seat stays for a person.
  const here = anna.getByRole('button', { name: 'Bot hier' })
  await expect(here).toHaveCount(2)
  await here.last().click()
  await expect(anna.getByRole('button', { name: 'Bot instellen' })).toBeFocused()
  await expect(here).toHaveCount(0)
  await expect(anna.getByText('Eén plek blijft vrij voor een tweede speler.')).toBeVisible()

  const bo = await newPlayer(browser, 'Bo')
  await bo.getByLabel('Code van de kamer of het huis').fill(code)
  await bo.getByRole('button', { name: 'Meedoen' }).click()
  await expect(bo.getByText('Bot, Gemiddeld')).toBeAttached()
  // The bot has the circle, the first shape nobody had; Bo takes it, and the bot gives way.
  await bo.getByRole('button', { name: 'cirkel', exact: true }).click()

  for (const page of [anna, bo]) {
    await expect(page.getByRole('group', { name: 'Speelveld' })).toBeVisible()
    await expect(page.locator('.players-row .player')).toHaveCount(3)
    await expect(page.getByText('Bot: Gemiddeld')).toBeVisible()
  }

  // Anna, Bo and the bot take turns in seat order; the room plays the bot after its pause.
  await anna.locator('.cell[aria-disabled="false"]').first().click()
  await expect(bo.getByText('Jij bent aan de beurt')).toBeVisible()
  await bo.locator('.cell[aria-disabled="false"]').first().click()
  await expect(anna.getByText('Bot denkt na…')).toBeVisible()
  await expect(anna.getByRole('button', { name: /: vierkant$/ })).toHaveCount(1)
  await expect(anna.getByText('Jij bent aan de beurt')).toBeVisible()

  // Then until the game is over.
  for (let turn = 0; turn < 40; turn++) {
    if (!(await playIfMyTurn(anna)) || !(await playIfMyTurn(bo))) break
    await anna.waitForTimeout(250)
  }
  await expect(anna.locator('.game-status')).toContainText(ENDED)
  await expect(bo.locator('.game-status')).toContainText(ENDED)

  // The game is kept with the bot as a player of its own, without a name or an owner.
  await anna
    .getByRole('navigation', { name: 'Hoofdmenu' })
    .getByRole('link', { name: 'Spellen' })
    .click()
  await anna.locator('main').getByRole('listitem').getByRole('link').click()
  await expect(anna).toHaveURL(/\/spel\/[A-Za-z0-9_-]{16}$/)
  const id = /\/spel\/([A-Za-z0-9_-]{16})$/.exec(anna.url())?.[1] ?? ''
  const response = await anna.request.get(`/api/games/${id}`)
  const game = storedGameSchema.parse(await response.json())
  expect(game.players).toEqual([
    { id: 'cross', name: 'Anna' },
    { id: 'circle', name: 'Bo' },
    { id: 'square', ai: { level: 'medium', character: 'balanced' } },
  ])
})
