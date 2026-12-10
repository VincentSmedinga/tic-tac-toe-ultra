import { expect, test } from '@playwright/test'

test('one player starts a world, attacks a neighbour, plays the game to its end and sees the world follow it', async ({
  page,
}) => {
  // A game on 7 × 7 against the easiest bots, with a pause for every move of the bot.
  test.setTimeout(120_000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/bot')
  await page.getByRole('button', { name: 'Wereld', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Nieuwe wereld' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Je wereld' })).toHaveCount(0)

  // Your country, chosen from Lijst, which works without touching the map.
  await page.getByRole('button', { name: 'Kies op de kaart' }).click()
  const choosing = page.getByRole('dialog', { name: 'Kies je land' })
  await choosing.getByRole('button', { name: 'Lijst' }).click()
  const all = page.getByRole('dialog', { name: 'Alle landen' })
  await all.getByRole('listitem').filter({ hasText: 'Nederland' }).getByRole('button').click()
  await expect(page.getByText('Nederland · Makkelijk')).toBeVisible()
  await page.getByRole('button', { name: 'Start de wereld' }).click()
  await expect(page).toHaveURL(/\/wereld\/[\w-]{16}$/)
  const address = page.url()

  // The world, with one country and three lives.
  const world = page.getByRole('dialog', { name: 'Europa' })
  await expect(world.getByText('1 van 47 landen')).toBeVisible()
  await expect(world.getByRole('img', { name: '3 van 3 levens over' })).toBeVisible()

  // Attack Belgium, an easy neighbour, from Lijst.
  await world.getByRole('button', { name: 'Lijst' }).click()
  await page
    .getByRole('dialog', { name: 'Aanvallen' })
    .getByRole('button', { name: 'Val België aan' })
    .click()
  await expect(page.getByRole('heading', { name: 'Aanval op België' })).toBeVisible()
  await expect(page.getByText(/^België · Makkelijk · /)).toBeVisible()

  // Take the first free cell every turn, until the game is over.
  const status = page.locator('.game-status')
  const free = page.locator('.cell[aria-disabled="false"]')
  for (let turn = 0; turn < 30; turn++) {
    await expect(status).toContainText(/Jij begint|Jij bent aan de beurt|gewonnen|Gelijkspel/, {
      timeout: 15_000,
    })
    if (/gewonnen|Gelijkspel/.test((await status.textContent()) ?? '')) break
    await free.first().click()
  }

  // The world answers, and the map and the lives follow what it says.
  const result = page.getByRole('status').filter({ has: page.getByRole('heading') })
  await expect(result).toBeVisible({ timeout: 15_000 })
  const said = (await result.getByRole('heading').textContent()) ?? ''
  if (said === 'België is van jou!') {
    await page.getByRole('button', { name: 'Terug naar de kaart' }).click()
    await expect(page.getByText('2 van 47 landen')).toBeVisible()
  } else if (said.startsWith('België wint.')) {
    await page.getByRole('button', { name: 'Terug naar de kaart' }).click()
    await expect(page.getByText('1 van 47 landen')).toBeVisible()
    await expect(page.getByRole('img', { name: '2 van 3 levens over' })).toBeVisible()
  } else {
    expect(said).toBe('Gelijkspel! Er verandert niets')
    await page.getByRole('button', { name: 'Terug naar de kaart' }).click()
    await expect(page.getByText('1 van 47 landen')).toBeVisible()
  }

  // The world is kept: after a reload it is the same, and "Tegen een bot" offers to go on.
  const countries = await page.locator('.world-heading p').textContent()
  await page.reload()
  await expect(page.locator('.world-heading p')).toHaveText(countries ?? '')
  await page.goto('/bot')
  const going = page.getByRole('region', { name: 'Je wereld' })
  await expect(going.getByText('Vanuit Nederland')).toBeVisible()
  await going.getByRole('button', { name: 'Verder spelen' }).click()
  await expect(page).toHaveURL(address)

  // Spellen lists the world, with its small map, and leads back to it.
  await page.goto('/spellen')
  const worlds = page.getByRole('region', { name: 'Werelden' })
  const card = worlds.getByRole('link', { name: /Vanuit Nederland .* Verder spelen/ })
  await expect(card).toContainText(countries ?? '')
  await expect(card.locator('svg.world-mini path.world-land').first()).toBeVisible()
  await card.click()
  await expect(page).toHaveURL(address)
  expect(errors).toEqual([])
})
