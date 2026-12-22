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

  // Anna wins Belgium from its bot first, which borders France, in a game of her own: she takes
  // the top row, and tries again after a loss (three lives).
  let conquered = false
  for (let attempt = 0; attempt < 3 && !conquered; attempt++) {
    await annaWorld.getByRole('button', { name: 'Lijst' }).click()
    await anna
      .getByRole('dialog', { name: 'Aanvallen' })
      .getByRole('button', { name: 'Val België aan' })
      .click()
    await expect(anna.getByRole('heading', { name: 'Aanval op België' })).toBeVisible()
    const status = anna.locator('.game-status')
    const free = anna.locator('.cell[aria-disabled="false"]')
    for (let turn = 0; turn < 30; turn++) {
      await expect(status).toContainText(/Jij begint|Jij bent aan de beurt|gewonnen|Gelijkspel/, {
        timeout: 15_000,
      })
      if (/gewonnen|Gelijkspel/.test((await status.textContent()) ?? '')) break
      // Along the top row, which an easy bot seldom blocks; anywhere free when it has.
      const top = free.and(anna.locator('[aria-label^="Rij 1, kolom"]'))
      await ((await top.count()) > 0 ? top : free).first().click()
    }
    const said = anna.getByRole('status').filter({ has: anna.getByRole('heading') })
    await expect(said).toBeVisible({ timeout: 15_000 })
    conquered = ((await said.getByRole('heading').textContent()) ?? '') === 'België is van jou!'
    await anna.getByRole('button', { name: 'Terug naar de kaart' }).click()
  }
  expect(conquered, 'Anna beats the bot of Belgium within three games').toBe(true)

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
