import { expect, test } from '@playwright/test'

test('one player plays a whole game against two bots, which think in the browser', async ({
  page,
}) => {
  // Up to seventeen rounds of three moves, two of them with a pause of a bot: about a minute at most.
  test.setTimeout(90_000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  await page.getByRole('link', { name: 'Tegen een bot' }).click()
  await expect(page).toHaveURL(/\/bot$/)

  // A bigger field, and the strongest bot with a character of its own, twice.
  await page.getByRole('button', { name: /^Groter/ }).click()
  await page.getByRole('button', { name: 'Bot instellen' }).click()
  await page.getByRole('button', { name: /^Moeilijk/ }).click()
  await page.getByRole('button', { name: /^Wildebras/ }).click()
  await page.getByRole('button', { name: '+ Bot erbij' }).click()
  await expect(page.getByRole('button', { name: 'Bot 2 instellen' })).toBeFocused()
  const worker = page.waitForEvent('worker')
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await expect(page.getByText('Bot 1: Moeilijk, Wildebras')).toBeVisible()
  await expect(page.getByText('Bot 2: Moeilijk, Wildebras')).toBeVisible()

  // Take the first free cell every turn, until somebody has won or the field is full.
  const status = page.getByRole('status')
  const free = page.locator('.cell[aria-disabled="false"]')
  for (let turn = 0; turn < 20; turn++) {
    await expect(status).toContainText(/Jij begint|Jij bent aan de beurt|gewonnen|Gelijkspel/, {
      timeout: 10_000,
    })
    if (/gewonnen|Gelijkspel/.test((await status.textContent()) ?? '')) break
    await free.first().click()
  }
  await expect(status).toContainText(/heeft gewonnen|Je hebt gewonnen|Gelijkspel/)
  await worker

  // The next round is Bot 1's to start, then Bot 2 plays, and then it is your turn.
  await page.getByRole('button', { name: 'Nog een keer' }).click()
  await expect(status).toContainText('Jij bent aan de beurt', { timeout: 10_000 })
  await expect(page.getByRole('button', { name: /: cirkel$/ })).toHaveCount(1)
  await expect(page.getByRole('button', { name: /: vierkant$/ })).toHaveCount(1)
  expect(errors).toEqual([])
})

test('the old address of the game against the computer opens it at /bot, also after a reload', async ({
  page,
}) => {
  await page.goto('/computer')
  await expect(page).toHaveURL(/\/bot$/)
  await page.reload()
  await page.getByRole('button', { name: 'Start', exact: true }).click()
  await page.getByRole('button', { name: 'Rij 2, kolom 2: leeg' }).click()
  await expect(page.getByRole('button', { name: /: cirkel$/ })).toHaveCount(1)
})
