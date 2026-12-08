import { expect, test } from '@playwright/test'
import type { Browser, Page } from '@playwright/test'

/** The way back to the start from a game: the first tab of the menu at the bottom (issue #132). */
async function home(page: Page) {
  await page
    .getByRole('navigation', { name: 'Hoofdmenu' })
    .getByRole('link', { name: 'Start' })
    .click()
}

/** A player in a browser of their own: separate storage, so a separate token. */
async function newPlayer(browser: Browser, name: string): Promise<Page> {
  const context = await browser.newContext({
    baseURL: test.info().project.use.baseURL,
    locale: 'nl-NL',
  })
  const page = await context.newPage()
  // The name is on the settings page; the start screen is where a player goes next.
  await page.goto('/instellingen')
  await page.getByLabel('Je naam (hoeft niet)').fill(name)
  await page.getByRole('link', { name: 'Start', exact: true }).click()
  return page
}

/** Anna makes a room, Bo joins it with the code: both end up on the board. */
async function startGame(browser: Browser, preset?: RegExp) {
  const anna = await newPlayer(browser, 'Anna')
  if (preset) {
    await anna.getByRole('button', { name: /Aanpassen/ }).click()
    await anna.getByRole('button', { name: preset }).click()
  }
  await anna.getByRole('button', { name: 'Nieuwe kamer' }).click()
  await expect(anna.getByText('Wachten op een tweede speler…')).toBeVisible()
  const code = (await anna.locator('.room-code').textContent()) ?? ''
  expect(code).toMatch(/^[BCDFGHJKLMNPQRSTVWXZ]{4}$/)
  // Choosing a shape is possible while waiting for the other player.
  await anna.getByRole('button', { name: 'kruis', exact: true }).click()

  const bo = await newPlayer(browser, 'Bo')
  await bo.getByLabel('Code van de kamer of het huis').fill(code)
  await bo.getByRole('button', { name: 'Meedoen' }).click()
  await bo.getByRole('button', { name: 'cirkel', exact: true }).click()

  await expect(anna.getByRole('group', { name: 'Speelveld' })).toBeVisible()
  await expect(bo.getByRole('group', { name: 'Speelveld' })).toBeVisible()
  return { anna, bo, code }
}

const cell = (page: Page, row: number, col: number) =>
  page.getByRole('button', { name: new RegExp(`^Rij ${row.toString()}, kolom ${col.toString()}:`) })

test('two players play a whole game, and a rematch, each in their own browser', async ({
  browser,
}) => {
  const { anna, bo } = await startGame(browser)
  await expect(anna.getByText('Jij begint')).toBeVisible()
  await expect(bo.getByText('Anna begint')).toBeVisible()

  // Anna (kruis) wins on the top row; Bo (cirkel) plays the middle row.
  await cell(anna, 1, 1).click()
  await expect(cell(bo, 1, 1)).toHaveAccessibleName('Rij 1, kolom 1: kruis')
  await expect(bo.getByText('Jij bent aan de beurt')).toBeVisible()
  await cell(bo, 2, 1).click()
  await expect(cell(anna, 2, 1)).toHaveAccessibleName('Rij 2, kolom 1: cirkel')
  await cell(anna, 1, 2).click()
  await cell(bo, 2, 2).click()
  await cell(anna, 1, 3).click()

  await expect(anna.getByText('Je hebt gewonnen!')).toBeVisible()
  await expect(bo.getByText('Anna heeft gewonnen!')).toBeVisible()
  for (const col of [1, 2, 3]) await expect(cell(bo, 1, col)).toHaveAttribute('data-winning')

  // Bo may not move after the game, and a rematch lets the other player start.
  await expect(cell(bo, 3, 3)).toHaveAttribute('aria-disabled', 'true')
  await bo.getByRole('button', { name: 'Nog een keer' }).click()
  await expect(bo.getByText('Jij begint')).toBeVisible()
  await expect(anna.getByText('Bo begint')).toBeVisible()
  await expect(cell(anna, 1, 1)).toHaveAccessibleName('Rij 1, kolom 1: leeg')
})

test('a game ends in a draw as soon as nobody can win, with cells left', async ({ browser }) => {
  const { anna, bo } = await startGame(browser)

  // Seven moves leave no line open to anybody: the middle cell and the bottom left stay empty.
  await cell(anna, 1, 1).click()
  await cell(bo, 1, 2).click()
  await cell(anna, 1, 3).click()
  await cell(bo, 2, 1).click()
  await cell(anna, 2, 3).click()
  await cell(bo, 3, 3).click()
  await expect(anna.getByText('Gelijkspel! Niemand kan meer winnen.')).toHaveCount(0)
  await cell(anna, 3, 2).click()

  for (const page of [anna, bo]) {
    await expect(page.getByText('Gelijkspel! Niemand kan meer winnen.')).toBeVisible()
    await expect(page.getByRole('button', { name: 'Nog een keer' })).toBeVisible()
    await expect(cell(page, 2, 2)).toHaveAttribute('aria-disabled', 'true')
  }
  await expect(cell(bo, 2, 2)).toHaveAccessibleName('Rij 2, kolom 2: leeg')

  await bo.getByRole('button', { name: 'Nog een keer' }).click()
  await expect(bo.getByText('Jij begint')).toBeVisible()
  await expect(cell(anna, 3, 2)).toHaveAccessibleName('Rij 3, kolom 2: leeg')
})

test('a player who is not on turn cannot move', async ({ browser }) => {
  const { anna, bo } = await startGame(browser)
  await expect(cell(bo, 2, 2)).toHaveAttribute('aria-disabled', 'true')
  await cell(bo, 2, 2).click({ force: true })
  await expect(cell(anna, 2, 2)).toHaveAccessibleName('Rij 2, kolom 2: leeg')
  await expect(anna.getByText('Jij begint')).toBeVisible()
})

test('a page that is loaded again in the middle of a game comes back to the same seat and game', async ({
  browser,
}) => {
  const { anna, bo } = await startGame(browser)
  await cell(anna, 2, 2).click()
  await expect(cell(bo, 2, 2)).toHaveAccessibleName('Rij 2, kolom 2: kruis')

  await bo.reload()
  await expect(bo.getByRole('group', { name: 'Speelveld' })).toBeVisible()
  await expect(cell(bo, 2, 2)).toHaveAccessibleName('Rij 2, kolom 2: kruis')
  await expect(bo.getByText('Jij bent aan de beurt')).toBeVisible()
  await cell(bo, 1, 1).click()
  await expect(cell(anna, 1, 1)).toHaveAccessibleName('Rij 1, kolom 1: cirkel')
})

test('a player whose connection drops is shown as away, and comes back by themselves', async ({
  browser,
}) => {
  const anna = await newPlayer(browser, 'Anna')
  // Hold on to the WebSocket of Anna's page, so that the test can cut it.
  const sockets: { close: () => Promise<void> }[] = []
  await anna.routeWebSocket(/\/ws$/, (ws) => {
    ws.connectToServer()
    sockets.push({ close: () => ws.close() })
  })
  await anna.getByRole('button', { name: 'Nieuwe kamer' }).click()
  await expect(anna.getByText('Wachten op een tweede speler…')).toBeVisible()
  const code = (await anna.locator('.room-code').textContent()) ?? ''
  await anna.getByRole('button', { name: 'kruis', exact: true }).click()

  const bo = await newPlayer(browser, 'Bo')
  await bo.getByLabel('Code van de kamer of het huis').fill(code)
  await bo.getByRole('button', { name: 'Meedoen' }).click()
  await bo.getByRole('button', { name: 'cirkel', exact: true }).click()
  await expect(bo.getByRole('group', { name: 'Speelveld' })).toBeVisible()
  await cell(anna, 1, 1).click()
  await expect(cell(bo, 1, 1)).toHaveAccessibleName('Rij 1, kolom 1: kruis')

  // The connection of Anna is cut: Bo sees it, Anna sees it and the game stays on her screen.
  await sockets[0]?.close()
  await expect(bo.getByText(/Anna is even weg/)).toBeVisible()
  await expect(anna.getByRole('alert')).toContainText('verbroken')
  await expect(anna.getByRole('group', { name: 'Speelveld' })).toBeVisible()

  // Within seconds Anna is back, in the same seat and with the same game, and Bo sees that too.
  await expect(bo.getByText(/Anna is even weg/)).toBeHidden({ timeout: 15_000 })
  await expect(anna.getByRole('alert')).toBeHidden()
  expect(sockets.length).toBeGreaterThan(1)
  await cell(bo, 2, 2).click()
  await expect(cell(anna, 2, 2)).toHaveAccessibleName('Rij 2, kolom 2: cirkel')
})

test('a player who goes to the start screen finds the way back to the same room and game', async ({
  browser,
}) => {
  const { anna, bo, code } = await startGame(browser)
  await cell(anna, 2, 2).click()
  await expect(cell(bo, 2, 2)).toHaveAccessibleName('Rij 2, kolom 2: kruis')

  // Bo leaves for the start screen: it offers the room, and following it gives the game back.
  await home(bo)
  await expect(bo.getByRole('region', { name: 'Je speelt nog mee' })).toContainText(code)
  await expect(anna.getByText(/Bo is even weg/)).toBeVisible()
  await bo.getByRole('link', { name: `Terug naar kamer ${code}` }).click()
  await expect(cell(bo, 2, 2)).toHaveAccessibleName('Rij 2, kolom 2: kruis')
  await expect(bo.getByText('Jij bent aan de beurt')).toBeVisible()
  await expect(anna.getByText(/Bo is even weg/)).toBeHidden()
})

test('a third player is told the room is full', async ({ browser }) => {
  const { code } = await startGame(browser)
  const third = await newPlayer(browser, 'Cas')
  await third.getByLabel('Code van de kamer of het huis').fill(code)
  await third.getByRole('button', { name: 'Meedoen' }).click()
  await expect(third.getByRole('alert')).toContainText('Deze kamer zit vol')
})

test('a code that does not exist is refused on the start screen', async ({ browser }) => {
  const player = await newPlayer(browser, 'Anna')
  await player.getByLabel('Code van de kamer of het huis').fill('BCDF')
  await player.getByRole('button', { name: 'Meedoen' }).click()
  await expect(player.getByRole('alert')).toContainText('Die kamer bestaat niet')
})

test('a finished game can be watched again, move by move, and gives way to a rematch', async ({
  browser,
}) => {
  const { anna, bo } = await startGame(browser)
  await cell(anna, 1, 1).click()
  await cell(bo, 2, 1).click()
  await cell(anna, 1, 2).click()
  await cell(bo, 2, 2).click()
  await cell(anna, 1, 3).click()
  await expect(bo.getByText('Anna heeft gewonnen!')).toBeVisible()

  await bo.getByRole('button', { name: 'Kijk terug' }).click()
  await expect(bo.getByText('Zet 0 van 5')).toBeVisible()
  await expect(cell(bo, 1, 1)).toHaveAccessibleName('Rij 1, kolom 1: leeg')
  await bo.keyboard.press('ArrowRight')
  await bo.keyboard.press('ArrowRight')
  await expect(bo.getByText('Zet 2 van 5')).toBeVisible()
  await expect(cell(bo, 2, 1)).toHaveAccessibleName('Rij 2, kolom 1: cirkel')
  await bo.getByRole('button', { name: 'Naar het einde' }).click()
  await expect(bo.getByText('Anna (kruis) heeft gewonnen!')).toBeVisible()

  // Anna wants another round: the replay gives way to the new game.
  await anna.getByRole('button', { name: 'Nog een keer' }).click()
  await expect(bo.getByRole('group', { name: 'Speelveld' })).toBeVisible()
  await expect(bo.getByText('Jij begint')).toBeVisible()
})

test('a played game is in the list of both players and opens for anyone with its link', async ({
  browser,
}) => {
  const { anna, bo } = await startGame(browser)
  await cell(anna, 1, 1).click()
  await cell(bo, 2, 1).click()
  await cell(anna, 1, 2).click()
  await cell(bo, 2, 2).click()
  await cell(anna, 1, 3).click()
  await expect(bo.getByText('Anna heeft gewonnen!')).toBeVisible()

  // Both players find it by going to the start screen and the list.
  for (const [player, result, shape] of [
    [anna, '1 gewonnen, 0 verloren en 0 gelijk', 'kruis'],
    [bo, '0 gewonnen, 1 verloren en 0 gelijk', 'cirkel'],
  ] as const) {
    await home(player)
    await player.getByRole('link', { name: 'Spellen' }).click()
    await expect(player.getByRole('heading', { name: 'Gespeelde spellen' })).toBeVisible()
    await expect(player.locator('main').getByRole('listitem')).toHaveCount(1)
    await expect(player.locator('main').getByRole('listitem')).toContainText(
      'Anna (kruis) heeft gewonnen',
    )
    // A few lines about the games of this browser, worked out from the same list.
    const own = player.getByRole('region', { name: 'Jouw statistieken' })
    await expect(own).toContainText(`Je hebt 1 spel gespeeld: ${result}`)
    await expect(own).toContainText(`favoriete vorm is ${shape}`)
  }

  // The link of the game is the right to see it: a browser that never played gets the replay.
  await anna.locator('main').getByRole('listitem').getByRole('link').click()
  await expect(anna.getByText('Zet 0 van 5')).toBeVisible()
  const link = anna.url()
  expect(link).toMatch(/\/spel\/[A-Za-z0-9_-]{16}$/)
  await anna.getByRole('button', { name: 'Naar het einde' }).click()
  await expect(anna.getByText('Anna (kruis) heeft gewonnen!')).toBeVisible()

  const guest = await newPlayer(browser, 'Cor')
  await guest.goto(link)
  await expect(guest.getByText('Zet 0 van 5')).toBeVisible()
  await guest.keyboard.press('End')
  await expect(guest.getByText('Anna (kruis) heeft gewonnen!')).toBeVisible()

  // The guest's own list has nothing: what a browser played is for that browser.
  await guest.getByRole('link', { name: 'Spellen' }).click()
  await expect(guest.getByText(/nog geen spel online gespeeld/)).toBeVisible()
  await expect(guest.getByRole('region', { name: 'Jouw statistieken' })).toHaveCount(0)

  // A link that is no game says so, and playing again from a game makes a room.
  await guest.goto('/spel/zzzzzzzzzzzzzzzz')
  await expect(guest.getByRole('alert')).toContainText('Dit spel bestaat niet')
  await anna.goto(link)
  await anna.getByRole('button', { name: 'Speel opnieuw' }).click()
  await expect(anna.getByText('Wachten op een tweede speler…')).toBeVisible()
})

test('players choose their own shapes, which are kept for the evening and the next room', async ({
  browser,
}) => {
  const anna = await newPlayer(browser, 'Anna')
  await anna.getByRole('button', { name: 'Nieuwe kamer' }).click()
  const code = (await anna.locator('.room-code').textContent()) ?? ''
  await anna.getByRole('button', { name: 'ster', exact: true }).click()
  await expect(anna.getByText('Anna (ster) – jij')).toBeVisible()

  const bo = await newPlayer(browser, 'Bo')
  await bo.getByLabel('Code van de kamer of het huis').fill(code)
  await bo.getByRole('button', { name: 'Meedoen' }).click()

  // The shape of Anna is hers: Bo can't take it, and sees whose it is, and the game waits for Bo.
  await expect(bo.getByText('Kies een vorm om te beginnen.')).toBeVisible()
  await expect(bo.getByRole('button', { name: 'ster, van Anna' })).toBeDisabled()
  await expect(anna.getByText('Bo kiest nog een vorm…')).toBeVisible()
  await expect(anna.getByRole('group', { name: 'Speelveld' })).toBeHidden()
  await bo.getByRole('button', { name: 'hart', exact: true }).click()

  await expect(anna.getByRole('group', { name: 'Speelveld' })).toBeVisible()
  await expect(anna.getByText('Jij begint')).toBeVisible()
  await cell(anna, 2, 2).click()
  await expect(cell(bo, 2, 2)).toHaveAccessibleName('Rij 2, kolom 2: ster')
  await cell(bo, 1, 1).click()
  await expect(cell(anna, 1, 1)).toHaveAccessibleName('Rij 1, kolom 1: hart')

  // A new room of the same browser asks for the same shape: nothing to choose when it is free.
  await home(anna)
  await anna.getByRole('button', { name: 'Nieuwe kamer' }).click()
  await expect(anna.getByText('Anna (ster) – jij')).toBeVisible()
})

test('a room on a bigger field: both see it, and five in a row win', async ({ browser }) => {
  const { anna, bo } = await startGame(browser, /Groter/)
  for (const page of [anna, bo]) {
    await expect(page.getByText('7 × 7, vijf op een rij')).toBeVisible()
    await expect(page.getByRole('button', { name: /^Rij / })).toHaveCount(49)
  }

  // Anna (the cross) plays the top row, Bo the second: four in a row is no win, five is.
  for (const col of [1, 2, 3, 4]) {
    await cell(anna, 1, col).click()
    await expect(cell(bo, 1, col)).toHaveAccessibleName(`Rij 1, kolom ${col.toString()}: kruis`)
    await cell(bo, 2, col).click()
    await expect(cell(anna, 2, col)).toHaveAccessibleName(`Rij 2, kolom ${col.toString()}: cirkel`)
  }
  await expect(anna.getByText('Jij bent aan de beurt')).toBeVisible()
  await cell(anna, 1, 5).click()
  await expect(anna.getByText('Je hebt gewonnen!')).toBeVisible()
  await expect(bo.getByText('Anna heeft gewonnen!')).toBeVisible()
  for (const col of [1, 2, 3, 4, 5]) await expect(cell(bo, 1, col)).toHaveAttribute('data-winning')

  // A rematch is on the same field.
  await bo.getByRole('button', { name: 'Nog een keer' }).click()
  await expect(anna.getByRole('button', { name: /^Rij / })).toHaveCount(49)
})

test('a field that is too big for the screen is scrolled inside its frame, with cells that stay big enough to tap', async ({
  browser,
}) => {
  const { anna } = await startGame(browser, /^Groot /)
  await expect(anna.getByRole('button', { name: /^Rij / })).toHaveCount(225)
  const frame = anna.locator('.board-frame')
  const sizes = await frame.evaluate(`(() => {
    const frame = document.querySelector('.board-frame')
    const cell = document.querySelector('.cell').getBoundingClientRect()
    return {
      scrolls: frame.scrollWidth > frame.clientWidth,
      cell: Math.min(cell.width, cell.height),
      page: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    }
  })()`)
  expect(sizes).toMatchObject({ scrolls: true, page: false })
  expect((sizes as { cell: number }).cell).toBeGreaterThanOrEqual(40)

  // The keyboard goes over the field with the arrow keys, and plays with Enter.
  await cell(anna, 1, 1).focus()
  await anna.keyboard.press('ArrowDown')
  await anna.keyboard.press('ArrowRight')
  await anna.keyboard.press('Enter')
  await expect(cell(anna, 2, 2)).toHaveAccessibleName('Rij 2, kolom 2: kruis')
})

test('three people play in a room of four seats, started by the one who made it', async ({
  browser,
}) => {
  const anna = await newPlayer(browser, 'Anna')
  await anna.getByRole('button', { name: /Aanpassen/ }).click()
  // Classic 3 × 3 takes three players: 5 × 5 with three in a row takes eight, and the game below
  // is played in its top left corner as it would be on 3 × 3.
  await anna.getByRole('button', { name: /Eigen veld/ }).click()
  await anna.getByLabel('Breedte').selectOption('5')
  await anna.getByLabel('Hoogte').selectOption('5')
  await anna.getByLabel('Op een rij').selectOption('3')
  await anna.getByLabel('Aantal spelers').selectOption('4')
  await anna.getByRole('button', { name: 'Nieuwe kamer' }).click()
  await expect(anna.getByText('Wachten op meer spelers…')).toBeVisible()
  await expect(anna.getByText('Plek 4: nog vrij')).toBeVisible()
  const code = (await anna.locator('.room-code').textContent()) ?? ''
  await anna.getByRole('button', { name: 'kruis', exact: true }).click()

  const players = [anna]
  for (const [name, shape] of [
    ['Bo', 'cirkel'],
    ['Cas', 'ster'],
  ] as const) {
    const page = await newPlayer(browser, name)
    await page.getByLabel('Code van de kamer of het huis').fill(code)
    await page.getByRole('button', { name: 'Meedoen' }).click()
    await page.getByRole('button', { name: shape, exact: true }).click()
    players.push(page)
  }
  const [, bo, cas] = players as [(typeof players)[0], (typeof players)[0], (typeof players)[0]]

  // The game does not start by itself while a seat is free; only the one who made the room can start it.
  await expect(anna.getByRole('button', { name: 'Start met 3 spelers' })).toBeEnabled()
  await expect(
    bo.getByText('Anna zet de bots erbij. Wachten tot Anna het spel start…'),
  ).toBeVisible()
  await expect(bo.getByRole('button', { name: /^Start met/ })).toHaveCount(0)
  await anna.getByRole('button', { name: 'Start met 3 spelers' }).click()

  for (const page of players) {
    await expect(page.getByRole('group', { name: 'Speelveld' })).toBeVisible()
    await expect(page.locator('.players-row .player')).toHaveCount(3)
  }
  await expect(anna.getByText('Jij begint')).toBeVisible()

  // A fourth person who comes now is told that the game has started.
  const late = await newPlayer(browser, 'Dirk')
  await late.getByLabel('Code van de kamer of het huis').fill(code)
  await late.getByRole('button', { name: 'Meedoen' }).click()
  await expect(late.getByRole('alert')).toContainText('al begonnen')

  // They take turns in the order of the seats: the cross, the circle, the star.
  await cell(anna, 2, 2).click()
  await cell(bo, 1, 1).click()
  await cell(cas, 1, 2).click()
  await expect(cell(anna, 1, 1)).toHaveAccessibleName('Rij 1, kolom 1: cirkel')
  await expect(cell(anna, 1, 2)).toHaveAccessibleName('Rij 1, kolom 2: ster')
  await expect(anna.getByText('Jij bent aan de beurt')).toBeVisible()
  await expect(cas.getByText('Anna is aan de beurt')).toBeVisible()

  // The cross wins with the others playing elsewhere; a rematch starts with the circle.
  for (const [page, row, col] of [
    [anna, 2, 1],
    [bo, 3, 1],
    [cas, 3, 2],
    [anna, 2, 3],
  ] as const) {
    await cell(page, row, col).click()
  }
  await expect(anna.getByText('Je hebt gewonnen!')).toBeVisible()
  await expect(bo.getByText('Anna heeft gewonnen!')).toBeVisible()
  await cas.getByRole('button', { name: 'Nog een keer' }).click()
  await expect(bo.getByText('Jij begint')).toBeVisible()
  await expect(anna.locator('.players-row .player')).toHaveCount(3)
})

/** Anna (kruis) wins on the top row. */
async function annaWins(anna: Page, bo: Page) {
  await cell(anna, 1, 1).click()
  await cell(bo, 2, 1).click()
  await cell(anna, 1, 2).click()
  await cell(bo, 2, 2).click()
  await cell(anna, 1, 3).click()
  await expect(bo.getByText('Anna heeft gewonnen!')).toBeVisible()
}

test('a player who leaves after the game is gone from the room, and the game stays in the list', async ({
  browser,
}) => {
  const { anna, bo, code } = await startGame(browser)
  await annaWins(anna, bo)

  // Bo is asked first, can stay, and then leaves: the start screen has no way back to the room.
  await bo.getByRole('button', { name: 'Stoppen' }).click()
  await expect(bo.getByRole('group', { name: /Stoppen\?$/ })).toBeVisible()
  await bo.getByRole('button', { name: 'Blijven' }).click()
  await expect(bo.getByRole('button', { name: 'Nog een keer' })).toBeVisible()
  await bo.getByRole('button', { name: 'Stoppen' }).click()
  await bo
    .getByRole('group', { name: /Stoppen\?$/ })
    .getByRole('button', { name: 'Stoppen' })
    .click()
  await expect(bo.getByRole('button', { name: 'Nieuwe kamer' })).toBeVisible()
  await expect(bo.getByRole('region', { name: 'Je speelt nog mee' })).toHaveCount(0)

  // Anna is told, can no longer play on, and can still watch the game again.
  await expect(anna.getByText('Bo heeft het spel verlaten.')).toBeVisible()
  await expect(anna.getByText(/Bo is even weg/)).toHaveCount(0)
  await expect(anna.getByRole('button', { name: 'Nog een keer' })).toHaveCount(0)
  await anna.getByRole('button', { name: 'Kijk terug' }).click()
  await expect(anna.getByText('Zet 0 van 5')).toBeVisible()

  // The game stays in the list of the one who left.
  await bo.getByRole('link', { name: 'Spellen' }).click()
  await expect(bo.locator('main').getByRole('listitem')).toHaveCount(1)
  await expect(bo.locator('main').getByRole('listitem')).toContainText(
    'Anna (kruis) heeft gewonnen',
  )

  // The seat is not coming back: the link of the room says so.
  await bo.goto(`/kamer/${code}`)
  await expect(bo.getByRole('alert')).toContainText('Je hebt dit spel verlaten')
})

test('a room whose last person has left is gone, with the game kept', async ({ browser }) => {
  const { anna, bo, code } = await startGame(browser)
  await annaWins(anna, bo)
  for (const player of [bo, anna]) {
    await player.getByRole('button', { name: 'Stoppen' }).click()
    await player
      .getByRole('group', { name: /Stoppen\?$/ })
      .getByRole('button', { name: 'Stoppen' })
      .click()
    await expect(player.getByRole('button', { name: 'Nieuwe kamer' })).toBeVisible()
  }

  // The room is deleted as soon as the archive has the game, which is a moment later.
  const guest = await newPlayer(browser, 'Cor')
  await expect(async () => {
    await guest.goto(`/kamer/${code}`)
    await expect(guest.getByRole('alert')).toContainText('bestaat niet', { timeout: 1000 })
  }).toPass({ timeout: 15_000 })

  await anna.getByRole('link', { name: 'Spellen' }).click()
  await expect(anna.locator('main').getByRole('listitem')).toHaveCount(1)
})

test('three people play on after one has left, with the shapes of the two who are left', async ({
  browser,
}) => {
  const anna = await newPlayer(browser, 'Anna')
  await anna.getByRole('button', { name: /Aanpassen/ }).click()
  await anna.getByLabel('Aantal spelers').selectOption('3')
  await anna.getByRole('button', { name: 'Nieuwe kamer' }).click()
  const code = (await anna.locator('.room-code').textContent()) ?? ''
  await anna.getByRole('button', { name: 'kruis', exact: true }).click()
  const players = [anna]
  for (const [name, shape] of [
    ['Bo', 'cirkel'],
    ['Cas', 'ster'],
  ] as const) {
    const page = await newPlayer(browser, name)
    await page.getByLabel('Code van de kamer of het huis').fill(code)
    await page.getByRole('button', { name: 'Meedoen' }).click()
    await page.getByRole('button', { name: shape, exact: true }).click()
    players.push(page)
  }
  const [, bo, cas] = players as [Page, Page, Page]
  await expect(anna.getByRole('group', { name: 'Speelveld' })).toBeVisible()

  // The cross wins with the others playing elsewhere.
  for (const [page, row, col] of [
    [anna, 1, 1],
    [bo, 3, 1],
    [cas, 3, 2],
    [anna, 1, 2],
    [bo, 2, 1],
    [cas, 2, 3],
    [anna, 1, 3],
  ] as const) {
    await cell(page, row, col).click()
  }
  await expect(anna.getByText('Je hebt gewonnen!')).toBeVisible()

  await bo.getByRole('button', { name: 'Stoppen' }).click()
  await bo
    .getByRole('group', { name: /Stoppen\?$/ })
    .getByRole('button', { name: 'Stoppen' })
    .click()
  await expect(bo.getByRole('button', { name: 'Nieuwe kamer' })).toBeVisible()
  await expect(anna.getByText('Bo heeft het spel verlaten.')).toBeVisible()
  await expect(cas.getByText('Bo heeft het spel verlaten.')).toBeVisible()

  // The two who are left go on: the board has the cross and the star, and the star starts.
  await cas.getByRole('button', { name: 'Nog een keer' }).click()
  await expect(anna.locator('.players-row .player')).toHaveCount(2)
  await expect(cas.getByText('Jij begint')).toBeVisible()
  await cell(cas, 2, 2).click()
  await expect(cell(anna, 2, 2)).toHaveAccessibleName('Rij 2, kolom 2: ster')
  await expect(anna.getByText('Jij bent aan de beurt')).toBeVisible()
})
