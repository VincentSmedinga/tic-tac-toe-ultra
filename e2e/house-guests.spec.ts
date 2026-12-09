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

const people = (page: Page) => page.getByRole('region', { name: 'Wie er is' }).getByRole('listitem')

const cell = (page: Page, row: number, col: number) =>
  page.getByRole('button', { name: new RegExp(`^Rij ${row.toString()}, kolom ${col.toString()}:`) })

test('a third browser watches a game of two, then plays the next round', async ({ browser }) => {
  const anna = await newPerson(browser)
  await anna.getByRole('button', { name: 'Maak een huis' }).click()
  await comeIn(anna, 'Anna')
  await anna.getByRole('button', { name: 'hart', exact: true }).click()
  const code = (await anna.locator('.room-code').textContent()) ?? ''

  const others: Page[] = []
  for (const [name, shape] of [
    ['Bo', 'ster'],
    ['Cor', 'maan'],
  ] as const) {
    const page = await newPerson(browser)
    await page.goto(`/huis/${code}`)
    await comeIn(page, name)
    await page.getByRole('button', { name: shape, exact: true }).click()
    others.push(page)
  }
  const [bo, cor] = others
  if (!bo || !cor) throw new Error('nobody came')

  // Anna invites Bo, who says yes: they go to their room.
  const invite = anna.getByRole('form', { name: 'Een spel beginnen' })
  await invite.getByRole('checkbox', { name: 'Bo' }).check()
  await invite.getByRole('button', { name: 'Nodig uit' }).click()
  await bo
    .getByRole('region', { name: 'Anna nodigt je uit' })
    .getByRole('button', { name: 'Speel mee' })
    .click()
  await expect(anna).toHaveURL(/\/kamer\/[A-Z]{4}$/)

  // Cor sees the game in the house, and goes to watch it.
  const playing = cor.getByRole('list', { name: 'Nu bezig' })
  await expect(playing.getByRole('listitem')).toContainText('3 × 3, drie op een rij')
  await cor.getByRole('button', { name: 'Kijk mee met Anna en Bo' }).click()
  await expect(cor).toHaveURL(anna.url())
  await expect(cor.getByText('Je kijkt mee.')).toBeVisible()
  await expect(anna.getByText('Cor kijkt mee')).toBeVisible()
  await expect(bo.getByRole('list', { name: 'Kijken mee:' })).toContainText('Cor')

  // Somebody with a name who was never in the house finds the room full, link or not.
  const stranger = await newPerson(browser)
  await stranger.goto('/instellingen')
  await stranger.getByLabel('Je naam (hoeft niet)').fill('Dirk')
  await stranger.goto(anna.url())
  await expect(stranger.getByText('Deze kamer zit vol: alle plekken zijn bezet.')).toBeVisible()
  await expect(anna.getByRole('list', { name: 'Kijken mee:' })).not.toContainText('Dirk')

  // Cor sees every move and can't play.
  await cell(anna, 1, 1).click()
  await expect(cell(cor, 1, 1)).toHaveAccessibleName(/hart/)
  await expect(cell(cor, 2, 2)).toHaveAttribute('aria-disabled', 'true')

  // Anna invites Cor to play from the next round; Cor says yes.
  await anna.getByRole('button', { name: 'Nodig Cor uit voor de volgende ronde' }).click()
  await cor
    .getByRole('region', { name: 'Anna vraagt of je meespeelt' })
    .getByRole('button', { name: 'Speel mee' })
    .click()
  await expect(cor.getByText('Je speelt mee vanaf de volgende ronde.')).toBeVisible()
  await expect(anna.getByText('Cor speelt mee vanaf de volgende ronde.')).toBeVisible()

  // Anna and Bo finish this round: Anna wins on the top row.
  await cell(bo, 2, 1).click()
  await cell(anna, 1, 2).click()
  await cell(bo, 2, 2).click()
  await cell(anna, 1, 3).click()
  await expect(cor.getByText('Anna heeft gewonnen!')).toBeVisible()

  // The next round is played by the three of them: Bo begins, then Cor.
  await anna.getByRole('button', { name: 'Nog een keer' }).click()
  await cell(bo, 1, 1).click()
  await cell(cor, 2, 2).click()
  await expect(cell(anna, 2, 2)).toHaveAccessibleName(/maan/)

  // The house lists the round that was played, with who won.
  const house = await anna.context().newPage()
  await house.goto(`/huis/${code}`)
  await comeIn(house, 'Anna')
  await expect(people(house)).toContainText(['Cor – speelt'])
  await expect(house.getByRole('list', { name: 'Gespeeld' }).getByRole('link')).toContainText(
    'Anna (hart) heeft gewonnen',
  )
})
