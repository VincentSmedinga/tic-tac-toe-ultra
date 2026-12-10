import { expect, test } from '@playwright/test'
import type { Browser, Page } from '@playwright/test'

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

test('one invites another to a world in Asia from a house, they choose countries, start it, come back to the house and find it there', async ({
  browser,
}) => {
  test.setTimeout(90_000)
  const anna = await newPerson(browser)
  const errors: string[] = []
  anna.on('pageerror', (error) => errors.push(error.message))
  await anna.getByRole('button', { name: 'Maak een huis' }).click()
  await comeIn(anna, 'Anna')
  await anna.getByRole('button', { name: 'hart', exact: true }).click()
  const code = (await anna.locator('.room-code').textContent()) ?? ''

  const bo = await newPerson(browser)
  bo.on('pageerror', (error) => errors.push(error.message))
  await bo.goto(`/huis/${code}`)
  await comeIn(bo, 'Bo')
  await bo.getByRole('button', { name: 'ster', exact: true }).click()

  // Anna invites Bo to a world in Asia: a small field is no choice any more.
  const invite = anna.getByRole('form', { name: 'Een spel beginnen' })
  await invite.getByRole('checkbox', { name: 'Bo' }).check()
  await invite.getByRole('button', { name: 'Wereld', exact: true }).click()
  await expect(invite.getByRole('button', { name: /^Klassiek/ })).toHaveCount(0)
  await invite
    .getByRole('group', { name: 'Kaart' })
    .getByRole('button', { name: 'Azië 48 landen' })
    .click()
  await invite.getByRole('button', { name: 'Nodig uit' }).click()

  // Bo is invited to a world in Asia, says yes, and both are in the room that is the world's lobby.
  const invitation = bo.getByRole('region', {
    name: 'Anna nodigt je uit voor een wereld in Azië',
    exact: true,
  })
  await invitation.getByRole('button', { name: 'Speel mee' }).click()
  await expect(anna).toHaveURL(/\/kamer\/[A-Z]{4}$/)
  await expect(bo).toHaveURL(anna.url())
  await expect(anna.getByRole('button', { name: 'Kies op de kaart' })).toBeVisible()
  await expect(bo.getByText(/^Wereld · Azië · veld:/)).toBeVisible()

  // Everybody chooses a country of Asia, and Anna, the first seat, starts the world.
  await chooseCountry(anna, 'Japan')
  await chooseCountry(bo, 'India')
  const start = anna.getByRole('button', { name: 'Start de wereld' })
  await expect(start).not.toHaveAttribute('aria-disabled', 'true')
  await start.click()
  await expect(anna).toHaveURL(/\/wereld\/[\w-]{16}$/)
  await expect(bo).toHaveURL(anna.url())
  const world = anna.getByRole('dialog', { name: 'Wereld met 2' })
  await expect(world.getByText('Bo is er.')).toBeVisible()

  // Closing the world goes back to the house, where nobody is playing any more (Bo has the house
  // closed, and so isn't in the list).
  await world.getByRole('button', { name: 'Sluiten' }).click()
  await expect(anna).toHaveURL(new RegExp(`/huis/${code}$`))
  // The house asks who you are again, with the name filled in.
  await expect(anna.getByLabel('Je naam')).toHaveValue('Anna')
  await comeIn(anna, 'Anna')
  await expect(anna.getByRole('region', { name: 'Wie er is' }).getByRole('listitem')).toHaveText([
    'Anna – jij – vrij',
  ])

  // The house lists the world, going, with a link to it.
  const worlds = anna.getByRole('list', { name: 'Werelden' })
  await expect(worlds.getByRole('listitem')).toContainText(
    'Wereld · Azië · 7 × 7, vijf op een rij · Bezig',
  )
  await worlds.getByRole('link', { name: 'Bekijk de wereld van Anna en Bo' }).click()
  await expect(anna).toHaveURL(bo.url())
  expect(errors).toEqual([])
})
