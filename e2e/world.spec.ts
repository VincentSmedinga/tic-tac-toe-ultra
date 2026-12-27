import { expect, test } from '@playwright/test'
import type { Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'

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
  await expect(page.getByText('Nederland · Gemiddelde start')).toBeVisible()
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
  await expect(going.getByText('Europa · vanuit Nederland')).toBeVisible()
  await going.getByRole('button', { name: 'Verder spelen' }).click()
  await expect(page).toHaveURL(address)

  // Spellen lists the world, with its small map, and leads back to it.
  await page.goto('/spellen')
  const worlds = page.getByRole('region', { name: 'Werelden' })
  const card = worlds.getByRole('link', { name: /^Europa Jij vanuit Nederland .* Verder spelen/ })
  await expect(card).toContainText(countries ?? '')
  await expect(card.locator('svg.world-mini path.world-land').first()).toBeVisible()
  await card.click()
  await expect(page).toHaveURL(address)
  expect(errors).toEqual([])
})

test('one player starts a world in Asia, plays a battle in it and finds it in Spellen under Azië', async ({
  page,
}) => {
  test.setTimeout(120_000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/bot')
  await page.getByRole('button', { name: 'Wereld', exact: true }).click()

  // The map first: Europa is chosen, and Azië is the other tile.
  const maps = page.getByRole('group', { name: 'Kaart' })
  await expect(maps.getByRole('button', { name: 'Europa 47 landen' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await maps.getByRole('button', { name: 'Azië 48 landen' }).click()
  await expect(maps.getByRole('button', { name: 'Azië 48 landen' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(page.getByText(/alle 48 landen van jou/)).toBeVisible()

  // Japan, chosen from Lijst on the map of Asia.
  await page.getByRole('button', { name: 'Kies op de kaart' }).click()
  const choosing = page.getByRole('dialog', { name: 'Kies je land' })
  await expect(choosing.getByText('Azië · 48 landen')).toBeVisible()
  await choosing.getByRole('button', { name: 'Lijst' }).click()
  const all = page.getByRole('dialog', { name: 'Alle landen' })
  await all.getByRole('listitem').filter({ hasText: 'Japan' }).getByRole('button').click()
  await expect(page.getByText('Japan · Gemiddeld')).toBeVisible()
  await page.getByRole('button', { name: 'Start de wereld' }).click()
  await expect(page).toHaveURL(/\/wereld\/[\w-]{16}$/)

  // The world is Asia's: its name in the bar and its 48 countries.
  const world = page.getByRole('dialog', { name: 'Azië' })
  await expect(world.getByText('1 van 48 landen')).toBeVisible()
  await expect(
    world.getByRole('img', { name: /^De kaart van Azië\. Jij hebt Japan\./ }),
  ).toBeVisible()

  // Attack Taiwan, an easy neighbour over sea, from Lijst.
  await world.getByRole('button', { name: 'Lijst' }).click()
  await page
    .getByRole('dialog', { name: 'Aanvallen' })
    .getByRole('button', { name: 'Val Taiwan aan' })
    .click()
  await expect(page.getByRole('heading', { name: 'Aanval op Taiwan' })).toBeVisible()
  await expect(page.getByText(/^Taiwan · Makkelijk · /)).toBeVisible()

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

  // The world of Asia answers, and the map follows what it says.
  const result = page.getByRole('status').filter({ has: page.getByRole('heading') })
  await expect(result).toBeVisible({ timeout: 15_000 })
  const said = (await result.getByRole('heading').textContent()) ?? ''
  await page.getByRole('button', { name: 'Terug naar de kaart' }).click()
  if (said === 'Taiwan is van jou!') {
    await expect(page.getByText('2 van 48 landen')).toBeVisible()
  } else {
    expect(said === 'Gelijkspel! Er verandert niets' || said.startsWith('Taiwan wint.')).toBe(true)
    await expect(page.getByText('1 van 48 landen')).toBeVisible()
  }

  // Spellen lists it under the name of its map, with the small map of Asia.
  await page.goto('/spellen')
  const card = page
    .getByRole('region', { name: 'Werelden' })
    .getByRole('link', { name: /^Azië Jij vanuit Japan .* Verder spelen/ })
  await expect(card).toContainText('van 48 landen')
  await expect(card.locator('svg.world-mini path.world-land').first()).toBeVisible()
  expect(errors).toEqual([])
})

test('one player starts a world on Eurasia, plays a battle in it and finds it in Spellen under Eurazië', async ({
  page,
}) => {
  test.setTimeout(120_000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/bot')
  await page.getByRole('button', { name: 'Wereld', exact: true }).click()

  // Three tiles, Europa chosen first; Eurazië is the third.
  const maps = page.getByRole('group', { name: 'Kaart' })
  await expect(maps.getByRole('button')).toHaveText([
    'Europa 47 landen',
    'Azië 48 landen',
    'Eurazië 93 landen',
  ])
  await expect(maps.getByRole('button', { name: 'Europa 47 landen' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await maps.getByRole('button', { name: 'Eurazië 93 landen' }).click()
  await expect(maps.getByRole('button', { name: 'Eurazië 93 landen' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(page.getByText(/alle 93 landen van jou/)).toBeVisible()

  // The Netherlands, chosen from Lijst on the map of Eurasia.
  await page.getByRole('button', { name: 'Kies op de kaart' }).click()
  const choosing = page.getByRole('dialog', { name: 'Kies je land' })
  await expect(choosing.getByText('Eurazië · 93 landen')).toBeVisible()
  await choosing.getByRole('button', { name: 'Lijst' }).click()
  const all = page.getByRole('dialog', { name: 'Alle landen' })
  await all.getByRole('listitem').filter({ hasText: 'Nederland' }).getByRole('button').click()
  await expect(page.getByText(/^Nederland · \w+ start$/)).toBeVisible()
  await page.getByRole('button', { name: 'Start de wereld' }).click()
  await expect(page).toHaveURL(/\/wereld\/[\w-]{16}$/)

  // The world is Eurasia's: its name in the bar and its 93 countries.
  const world = page.getByRole('dialog', { name: 'Eurazië' })
  await expect(world.getByText('1 van 93 landen')).toBeVisible()
  await expect(
    world.getByRole('img', {
      name: /^De kaart van Europa, Azië en Noord-Afrika\. Jij hebt Nederland\./,
    }),
  ).toBeVisible()

  // Attack Belgium, an easy neighbour, from Lijst.
  await world.getByRole('button', { name: 'Lijst' }).click()
  await page
    .getByRole('dialog', { name: 'Aanvallen' })
    .getByRole('button', { name: 'Val België aan' })
    .click()
  await expect(page.getByRole('heading', { name: 'Aanval op België' })).toBeVisible()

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

  // The world answers, and the map follows what it says.
  const result = page.getByRole('status').filter({ has: page.getByRole('heading') })
  await expect(result).toBeVisible({ timeout: 15_000 })
  const said = (await result.getByRole('heading').textContent()) ?? ''
  await page.getByRole('button', { name: 'Terug naar de kaart' }).click()
  if (said === 'België is van jou!') {
    await expect(page.getByText('2 van 93 landen')).toBeVisible()
  } else {
    expect(said === 'Gelijkspel! Er verandert niets' || said.startsWith('België wint.')).toBe(true)
    await expect(page.getByText('1 van 93 landen')).toBeVisible()
  }

  // Spellen lists it under the name of its map, with the small map of Eurasia.
  await page.goto('/spellen')
  const card = page
    .getByRole('region', { name: 'Werelden' })
    .getByRole('link', { name: /^Eurazië Jij vanuit Nederland .* Verder spelen/ })
  await expect(card).toContainText('van 93 landen')
  await expect(card.locator('svg.world-mini path.world-land').first()).toBeVisible()
  expect(errors).toEqual([])
})

/** The lines of three of a 7 × 7 field, as cells `[row, column]` from 1. */
const LINES = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, -1],
].flatMap(([down = 0, right = 0]) =>
  Array.from({ length: 49 }, (_, at) =>
    [0, 1, 2].map((step) => [Math.floor(at / 7) + 1 + down * step, (at % 7) + 1 + right * step]),
  ).filter((line) => line.every(([y = 0, x = 0]) => y >= 1 && y <= 7 && x >= 1 && x <= 7)),
)

/**
 * The cell your side takes on a field of three in a row, read from the names of the cells: your
 * three when you have it, else the bot's three stopped, else the cell that leaves the most ways to
 * your three. Moving first and alone, this always wins.
 */
function move(labels: readonly string[]): [number, number] {
  const field = new Map(
    labels.map((label) => {
      const [, y = '', x = '', what = ''] = /^Rij (\d+), kolom (\d+): (.*)$/.exec(label) ?? []
      return [`${y},${x}`, what === 'leeg' ? 'free' : what.startsWith('kruis') ? 'mine' : 'theirs']
    }),
  )
  const at = ([y = 0, x = 0]: readonly number[]) => field.get(`${String(y)},${String(x)}`)
  /** The free cells that would make a three for this side, with one more cell taken. */
  const wins = (side: string, taken?: readonly number[]) => {
    const is = (cell: readonly number[]) =>
      taken && cell[0] === taken[0] && cell[1] === taken[1] ? side : at(cell)
    return LINES.filter(
      (line) =>
        line.filter((cell) => is(cell) === side).length === 2 &&
        line.some((cell) => is(cell) === 'free'),
    ).flatMap((line) => line.filter((cell) => is(cell) === 'free'))
  }
  const free = [...field]
    .filter(([, what]) => what === 'free')
    .map(([key]) => key.split(',').map(Number))
  // The middle first, so that there is room on both sides.
  const middle = ([y = 0, x = 0]: number[]) => Math.abs(y - 4) + Math.abs(x - 4)
  const ways = (cell: number[]) => new Set(wins('mine', cell).map(String)).size
  const [best = []] = [...free].sort((a, b) => ways(b) - ways(a) || middle(a) - middle(b))
  const [y = 0, x = 0] = wins('mine')[0] ?? wins('theirs')[0] ?? best
  return [y, x]
}

/** Plays your side of a battle until the world has said how it ended, and answers what it said. */
async function playBattle(page: Page): Promise<string> {
  const result = page.getByRole('status').filter({ has: page.getByRole('heading') })
  const myTurn = page
    .locator('.game-status')
    .filter({ hasText: /Jij begint|Jij bent aan de beurt/ })
  for (let turn = 0; turn < 25; turn++) {
    await expect(myTurn.or(result).first()).toBeVisible({ timeout: 20_000 })
    if (await result.isVisible()) break
    const cells = await page.locator('.cell').all()
    const labels = await Promise.all(
      cells.map(async (cell) => (await cell.getAttribute('aria-label')) ?? ''),
    )
    const [y, x] = move(labels)
    const taken = page.locator(`.cell[aria-label^="Rij ${String(y)}, kolom ${String(x)}:"]`)
    await taken.click()
    await expect(taken).not.toHaveAttribute('aria-label', /leeg$/)
  }
  await expect(result).toBeVisible({ timeout: 15_000 })
  return (await result.getByRole('heading').textContent()) ?? ''
}

test('one player names a squire, takes it along in an attack and plays the team battle', async ({
  page,
}) => {
  test.setTimeout(150_000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))

  // A world on three in a row, where who begins wins: so the two countries are sure to be yours.
  const token = randomUUID()
  await page.addInitScript((value) => {
    localStorage.setItem('tic-tac-toe-ultra.token', value)
  }, token)
  const headers = { 'X-Player-Token': token }
  const made = await page.request.post('/api/worlds', {
    headers,
    data: { field: { width: 7, height: 7, winLength: 3 }, country: 'NLD', shape: 'cross' },
  })
  const { id } = (await made.json()) as { id: string }
  await page.goto(`/wereld/${id}`)

  const attackButton = (country: string) => page.getByRole('button', { name: `Val ${country} aan` })
  const card = page.getByRole('region', { name: 'Gekozen land' })
  const choose = async (country: string) => {
    await page.getByRole('button', { name: new RegExp(`^${country}, `) }).focus()
    await page.keyboard.press('Enter')
    await expect(card).toBeVisible()
  }
  const back = async () => {
    await page.getByRole('button', { name: 'Terug naar de kaart' }).click()
  }

  // Belgium, alone: there is no squire yet.
  await choose('België')
  await expect(card.getByText(/^Je hebt nog geen schildknaap\./)).toBeVisible()
  await attackButton('België').click()
  expect(await playBattle(page)).toBe('België is van jou!')
  await back()

  // Belgium is named a squire, and stays home: "Niemand".
  const named = await page.request.post(`/api/worlds/${id}/squires`, {
    headers,
    data: { country: 'BEL' },
  })
  expect(named.ok()).toBe(true)
  await page.reload()
  await choose('Luxemburg')
  await expect(card.getByText('België · Makkelijk')).toBeVisible()
  await card.getByRole('button', { name: 'Wissel' }).click()
  const sheet = page.getByRole('dialog', { name: 'Wie gaat er mee?' })
  await sheet.getByRole('radio', { name: /^Niemand/ }).click()
  await expect(card.getByText('Jij valt aan zonder schildknaap')).toBeVisible()
  await attackButton('Luxemburg').click()
  expect(await playBattle(page)).toBe('Luxemburg is van jou!')
  await back()

  // Luxembourg is named from the sheet and goes along against France.
  await choose('Frankrijk')
  await card.getByRole('button', { name: 'Wissel' }).click()
  await sheet.getByRole('button', { name: 'Maak schildknaap van Luxemburg' }).click()
  await sheet.getByRole('radio', { name: /^Luxemburg/ }).click()
  await expect(card.getByText('Luxemburg · Makkelijk')).toBeVisible()
  const begun = page.waitForResponse((response) => response.url().endsWith(`/${id}/attacks`))
  await attackButton('Frankrijk').click()
  expect(await (await begun).json()).toMatchObject({ helpers: { attacker: { country: 'LUX' } } })
  await expect(page.getByRole('group', { name: 'Jij + Luxemburg' })).toBeVisible()

  // The world takes the moves of the team battle, whatever the end.
  const said = await playBattle(page)
  await back()
  await expect(
    page.getByText(said === 'Frankrijk is van jou!' ? '4 van 47 landen' : '3 van 47 landen'),
  ).toBeVisible()
  expect(errors).toEqual([])
})
