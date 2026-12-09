import { expect, test } from '@playwright/test'
import type { Browser, Page } from '@playwright/test'
import { storedGameSchema } from '../shared/protocol.ts'

/** A person in a browser of their own: separate storage, so a separate token. */
async function newPerson(browser: Browser): Promise<Page> {
  const context = await browser.newContext({
    baseURL: test.info().project.use.baseURL,
    locale: 'nl-NL',
  })
  const page = await context.newPage()
  await page.goto('/')
  return page
}

/** Says who you are and comes in. */
async function comeIn(page: Page, name: string) {
  await page.getByLabel('Je naam').fill(name)
  await page.getByRole('button', { name: 'Kom binnen' }).click()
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

test('one invites another with a bot, and they play the game with it to its end', async ({
  browser,
}) => {
  test.setTimeout(90_000)
  const anna = await newPerson(browser)
  await anna.getByRole('button', { name: 'Maak een huis' }).click()
  await comeIn(anna, 'Anna')
  await anna.getByRole('button', { name: 'hart', exact: true }).click()
  const code = (await anna.locator('.room-code').textContent()) ?? ''

  const bo = await newPerson(browser)
  await bo.goto(`/huis/${code}`)
  await comeIn(bo, 'Bo')
  await bo.getByRole('button', { name: 'ster', exact: true }).click()

  // Anna ticks Bo and adds a bot, which gets the cross: nobody in the house has it.
  const invite = anna.getByRole('form', { name: 'Een spel beginnen' })
  await invite.getByRole('checkbox', { name: 'Bo' }).check()
  const bots = invite.getByRole('group', { name: 'Bots' })
  await bots.getByRole('button', { name: '+ Bot erbij' }).click()
  await expect(bots.getByRole('button', { name: 'Bot instellen' })).toBeFocused()
  // Classic 3 × 3 takes three players: Anna, Bo and the bot.
  await expect(bots.getByText('Op dit veld kunnen hooguit 3 spelers.')).toBeVisible()
  await invite.getByRole('button', { name: 'Nodig uit' }).click()

  // Bo is told the bot plays along, and says yes.
  const invitation = bo.getByRole('region', { name: 'Anna nodigt je uit' })
  await expect(
    invitation.getByText(
      'Voor een spel op 3 × 3, drie op een rij, met één bot. Je hebt een minuut om te antwoorden.',
    ),
  ).toBeVisible()
  await invitation.getByRole('button', { name: 'Speel mee' }).click()

  await expect(anna).toHaveURL(/\/kamer\/[A-Z]{4}$/)
  await expect(bo).toHaveURL(anna.url())
  for (const page of [anna, bo]) {
    await expect(page.locator('.players-row .player')).toHaveCount(3)
    await expect(page.getByText('Bot: Gemiddeld')).toBeVisible()
  }

  // Anna, Bo and then the bot, which the room plays after its pause.
  await anna.locator('.cell[aria-disabled="false"]').first().click()
  await expect(bo.getByText('Jij bent aan de beurt')).toBeVisible()
  await bo.locator('.cell[aria-disabled="false"]').first().click()
  await expect(anna.getByRole('button', { name: /: kruis$/ })).toHaveCount(1)
  await expect(anna.getByText('Jij bent aan de beurt')).toBeVisible()

  for (let turn = 0; turn < 40; turn++) {
    if (!(await playIfMyTurn(anna)) || !(await playIfMyTurn(bo))) break
    await anna.waitForTimeout(250)
  }
  await expect(anna.locator('.game-status')).toContainText(ENDED)
  await expect(bo.locator('.game-status')).toContainText(ENDED)

  // The house keeps the game, with the bot as a player of its own.
  let id = ''
  await expect
    .poll(async () => {
      const response = await anna.request.get(`/api/houses/${code}/games`)
      const { games } = (await response.json()) as { games: { id: string }[] }
      id = games[0]?.id ?? ''
      return id
    })
    .toMatch(/^[A-Za-z0-9_-]{16}$/)
  const game = storedGameSchema.parse(await (await anna.request.get(`/api/games/${id}`)).json())
  expect(game.players).toEqual([
    { id: 'heart', name: 'Anna' },
    { id: 'star', name: 'Bo' },
    { id: 'cross', ai: { level: 'medium', character: 'balanced' } },
  ])
})
