import { expect, test } from '@playwright/test'
import type { Browser, Page } from '@playwright/test'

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

/** Chooses the country to begin in from Lijst, which works without touching the map. */
async function chooseCountry(page: Page, country: string) {
  await page.getByRole('button', { name: 'Kies op de kaart' }).click()
  await page
    .getByRole('dialog', { name: 'Kies je land' })
    .getByRole('button', { name: 'Lijst' })
    .click()
  await page
    .getByRole('dialog', { name: 'Alle landen' })
    .getByRole('listitem')
    .filter({ hasText: country })
    .getByRole('button')
    .click()
}

const cell = (page: Page, row: number, col: number) =>
  page.getByRole('button', { name: new RegExp(`^Rij ${row.toString()}, kolom ${col.toString()}:`) })

test('two players start a world from a room, one attacks the other, who defends, and both see how it ends', async ({
  browser,
}) => {
  test.setTimeout(150_000)
  const anna = await newPlayer(browser, 'Anna')
  const errors: string[] = []
  anna.on('pageerror', (error) => errors.push(error.message))

  // Anna makes a room for a world, and chooses a shape and the Netherlands.
  await anna.getByRole('button', { name: /Aanpassen/ }).click()
  await anna.getByRole('button', { name: 'Wereld', exact: true }).click()
  await anna.getByRole('button', { name: 'Nieuwe kamer' }).click()
  await expect(anna.getByText('Wachten op een tweede speler…')).toBeVisible()
  const code = (await anna.locator('.room-code').textContent()) ?? ''
  await anna.getByRole('button', { name: 'kruis', exact: true }).click()
  await chooseCountry(anna, 'Nederland')
  const start = anna.getByRole('button', { name: 'Start de wereld' })
  await expect(start).toHaveAttribute('aria-disabled', 'true')

  // Bo joins, and sees that the Netherlands are Anna's.
  const bo = await newPlayer(browser, 'Bo')
  bo.on('pageerror', (error) => errors.push(error.message))
  await bo.getByLabel('Code van de kamer of het huis').fill(code)
  await bo.getByRole('button', { name: 'Meedoen' }).click()
  await bo.getByRole('button', { name: 'cirkel', exact: true }).click()
  await expect(bo.locator('.lobby-countries')).toContainText('AnnaNederland')
  await expect(anna.getByText('Bo kiest nog…')).toBeVisible()
  // Nobody begins next to another player: Belgium borders the Netherlands, so Bo can't take it,
  // and the list says why. France is far enough.
  await bo.getByRole('button', { name: 'Kies op de kaart' }).click()
  await bo
    .getByRole('dialog', { name: 'Kies je land' })
    .getByRole('button', { name: 'Lijst' })
    .click()
  const belgium = bo
    .getByRole('dialog', { name: 'Alle landen' })
    .getByRole('listitem')
    .filter({ hasText: 'België' })
  await expect(belgium).toContainText('Dit land grenst aan Nederland, het land van Anna.')
  await expect(belgium.getByRole('button')).toHaveAttribute('aria-disabled', 'true')
  await bo
    .getByRole('dialog', { name: 'Alle landen' })
    .getByRole('listitem')
    .filter({ hasText: 'Frankrijk' })
    .getByRole('button')
    .click()
  await expect(bo.getByText('Wachten tot Anna de wereld start…')).toBeVisible()

  // Everybody has a shape and a country: Anna starts, and both are sent to the world.
  await expect(start).not.toHaveAttribute('aria-disabled', 'true')
  await start.click()
  await expect(anna).toHaveURL(/\/wereld\/[\w-]{16}$/)
  await expect(bo).toHaveURL(anna.url())
  const annaWorld = anna.getByRole('dialog', { name: 'Wereld met 2' })
  const boWorld = bo.getByRole('dialog', { name: 'Wereld met 2' })
  await expect(annaWorld.getByText('Bo is er.')).toBeVisible()
  await expect(boWorld.getByText('Anna is er.')).toBeVisible()

  // Anna wins Belgium from its bot first, which borders France. How well she plays is not what this
  // test is about, so the game is handed in through the world's own API, as the page does: a legal
  // game that she wins along the top row (the world checks the moves are legal, not the bot's play).
  const id = new URL(anna.url()).pathname.split('/').pop() ?? ''
  const token = await anna.evaluate<string>(
    "window.localStorage.getItem('tic-tac-toe-ultra.token') ?? ''",
  )
  const headers = { 'X-Player-Token': token }
  const begun = await anna.request.post(`/api/worlds/${id}/attacks`, {
    headers,
    data: { country: 'BEL' },
  })
  expect(begun.ok()).toBe(true)
  const attack = (await begun.json()) as { id: string; shapes: [string, string] }
  // Her five along the top row, the bot's five-minus-one along the bottom row, in turn.
  const cells = [[0, 0], [0, 6], [1, 0], [1, 6], [2, 0], [2, 6], [3, 0], [3, 6], [4, 0]] // prettier-ignore
  const moves = cells.map(([x, y], index) => ({ player: attack.shapes[index % 2], x, y }))
  const handedIn = await anna.request.post(`/api/worlds/${id}/attacks/${attack.id}`, {
    headers,
    data: { moves },
  })
  expect(handedIn.ok()).toBe(true)
  await anna.reload()
  await expect(annaWorld.getByRole('listitem', { name: 'Jij: 2 landen' })).toBeVisible()

  // Anna attacks France, which is Bo's; Bo is asked to defend it, and does.
  await annaWorld.getByRole('button', { name: 'Lijst' }).click()
  await anna
    .getByRole('dialog', { name: 'Aanvallen' })
    .getByRole('button', { name: 'Val Frankrijk aan' })
    .click()
  const challenge = bo.getByRole('alertdialog', { name: 'Anna valt Frankrijk aan!' })
  await expect(challenge).toContainText(
    'Doe je niets, dan verdedigt over een minuut een bot voor je',
  )
  await expect(annaWorld.getByText('Bo beslist…')).toBeVisible()
  const defend = challenge.getByRole('button', { name: 'Verdedig Frankrijk' })
  await expect(defend).toBeFocused()
  await defend.click()

  // The battle, in its room: Anna attacks and begins, and wins on the top row.
  await expect(anna.getByRole('heading', { name: 'Aanval op Frankrijk' })).toBeVisible()
  await expect(bo.getByRole('heading', { name: 'Aanval op Frankrijk' })).toBeVisible()
  for (const col of [1, 2, 3, 4]) {
    await cell(anna, 1, col).click()
    await expect(cell(bo, 1, col)).toHaveAccessibleName(`Rij 1, kolom ${col.toString()}: kruis`)
    await cell(bo, 7, col).click()
    await expect(cell(anna, 7, col)).toHaveAccessibleName(`Rij 7, kolom ${col.toString()}: cirkel`)
  }
  await cell(anna, 1, 5).click()

  // Each reads the result in their own words, and goes back to the map.
  await expect(anna.getByRole('heading', { name: 'Frankrijk is van jou!' })).toBeVisible()
  await expect(bo.getByRole('heading', { name: 'Anna verovert Frankrijk.' })).toBeVisible()
  await expect(anna.getByRole('button', { name: 'Nog een keer' })).toHaveCount(0)
  await anna.getByRole('button', { name: 'Terug naar de kaart' }).click()
  await expect(annaWorld.getByRole('listitem', { name: 'Jij: 3 landen' })).toBeVisible()
  await expect(annaWorld.getByRole('listitem', { name: 'Bo: 0 landen' })).toBeVisible()

  // Bo has no country left: the world is over for Bo, who can still look at it.
  await bo.getByRole('button', { name: 'Terug naar de kaart' }).click()
  await expect(
    bo.getByRole('heading', { name: 'Je hebt geen landen meer. Voor jou is de wereld voorbij.' }),
  ).toBeVisible()
  await bo.getByRole('button', { name: 'Bekijk de kaart' }).click()
  await expect(boWorld.getByRole('listitem', { name: 'Anna: 3 landen' })).toBeVisible()
  expect(errors).toEqual([])
})
