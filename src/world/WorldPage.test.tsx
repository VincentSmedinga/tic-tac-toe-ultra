import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ASIA } from '../../shared/world/asia.ts'
import { EUROPE } from '../../shared/world/europe.ts'
import type { MapId } from '../../shared/world/maps.ts'
import { setLanguage } from '../i18n/store.ts'
import { dutchLeaks } from '../i18n/testing.ts'
import { getLastWorld, getToken } from '../online/identity.ts'
import * as route from '../online/route.ts'
import type { Thinker } from '../play/think.ts'
import { WorldPage } from './WorldPage.tsx'
import { realGeometry } from './testMap.ts'
import { fakeWorld, WORLD_ID, worldWith } from './testApi.ts'
import type { FakeWorld } from './testApi.ts'

vi.mock('../online/route.ts', async (original) => ({
  ...(await original<typeof route>()),
  canGoBack: vi.fn(() => false),
}))

const load = vi.fn((id: MapId) => Promise.resolve(realGeometry(id)))
const atOnce = () => 0

type Cells = readonly (readonly [number, number])[]

/** A bot that plays these cells (row, column, from 1) one after the other. */
function bot(cells: Cells = []): Thinker {
  const left = [...cells]
  return () => {
    const next = left.shift()
    return Promise.resolve(next ? { y: next[0] - 1, x: next[1] - 1 } : null)
  }
}

/** Five in a row on the first row, played against a bot that never gets more than four. */
const WIN: Cells = [
  [1, 1],
  [1, 2],
  [1, 3],
  [1, 4],
  [1, 5],
]
const BOT_LOSING: Cells = [
  [7, 1],
  [7, 2],
  [7, 3],
  [7, 4],
]
/** Five marks that are never five in a row, against a bot that gets its five. */
const SPREAD: Cells = [
  [1, 1],
  [1, 3],
  [1, 5],
  [3, 1],
  [3, 3],
]
const BOT_WINNING: Cells = [...BOT_LOSING, [7, 5]]

/**
 * A field on which every cell can be filled without seven in a row, in the pattern of the pairs of
 * columns: 25 cells for you, 24 for the bot.
 */
const DRAW = (() => {
  const mine: [number, number][] = []
  const theirs: [number, number][] = []
  for (let y = 1; y <= 7; y += 1) {
    for (let x = 1; x <= 7; x += 1) {
      const owner = (Math.floor((x - 1) / 2) + (y - 1)) % 2
      ;(owner === 0 ? mine : theirs).push([y, x])
    }
  }
  return { mine, theirs }
})()

const cell = (y: number, x: number) =>
  screen.getByRole('button', {
    name: new RegExp(`^(Rij|Row|Rige) ${y.toString()}, (kolom|column) ${x.toString()}:`),
  })

/** Lets the bot think and play its move: no pause, an answer at once. */
const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 5))
  })

async function playOut(user: ReturnType<typeof userEvent.setup>, mine: Cells) {
  for (const [y, x] of mine) {
    await user.click(cell(y, x))
    await settle()
  }
}

/** What the page shows for a world of this server: the map, once it is drawn. */
async function opened(fake: FakeWorld, think: Thinker = bot()) {
  const user = userEvent.setup()
  const view = render(
    <WorldPage id={WORLD_ID} api={fake.api} think={think} pause={atOnce} load={load} />,
  )
  await waitFor(() => {
    expect(document.querySelector('svg.world-map')).not.toBeNull()
  })
  return { user, ...view }
}

/** A world of this browser with the countries of `own`, which a battle can be played in. */
function going(own: readonly string[] = ['NLD'], extra: Parameters<typeof worldWith>[1] = {}) {
  return fakeWorld({ world: worldWith(own, extra), token: getToken() })
}

/** A world on which a game can only end in a draw. */
const drawing = () =>
  fakeWorld({
    world: worldWith(['NLD'], { field: { width: 7, height: 7, winLength: 7 } }),
    token: getToken(),
  })

const land = (code: string) => {
  const found = document.querySelector(`path.world-land[data-code="${code}"]`)
  if (!found) throw new Error(`no land for ${code}`)
  return found
}

async function attack(user: ReturnType<typeof userEvent.setup>, code: string, name: string) {
  await user.click(land(code))
  await user.click(screen.getByRole('button', { name: `Val ${name} aan` }))
}

const button = (name: string | RegExp) => screen.getByRole('button', { name })

beforeEach(() => {
  setLanguage('nl')
  vi.mocked(route.canGoBack).mockReturnValue(false)
})

afterEach(() => {
  window.localStorage.clear()
  setLanguage('nl')
})

describe('a world at its address', () => {
  it('shows the map of the world, with your countries and your lives', async () => {
    await opened(going(['NLD', 'BEL']))
    expect(screen.getByRole('dialog', { name: 'Europa' })).toBeVisible()
    expect(screen.getByText('2 van 47 landen')).toBeVisible()
    expect(screen.getByRole('img', { name: '3 van 3 levens over' })).toBeVisible()
  })

  it('is the world that "Tegen een bot" offers to go on with', async () => {
    await opened(going())
    expect(getLastWorld()).toBe(WORLD_ID)
  })

  it('says so when there is no such world, and leads to Spellen', async () => {
    const user = userEvent.setup()
    render(<WorldPage id="no-such-world-id0" api={going().api} load={load} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Deze wereld bestaat niet.')
    await user.click(button('Naar Spellen'))
    expect(window.location.pathname).toBe('/spellen')
  })

  it('can’t be loaded: says so, with Probeer opnieuw, and loads when tried again', async () => {
    const fake = going()
    fake.failNext('getWorld', 'network')
    const user = userEvent.setup()
    render(<WorldPage id={WORLD_ID} api={fake.api} load={load} />)
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'De wereld kon niet geladen worden. Je voortgang is niet weg.',
    )
    await user.click(button('Probeer opnieuw'))
    await waitFor(() => {
      expect(document.querySelector('svg.world-map')).not.toBeNull()
    })
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('shows somebody who is no player of it the map and the cards, without a way to attack', async () => {
    window.localStorage.setItem('tic-tac-toe-ultra.token', 'a-token-of-another-browser')
    const fake = fakeWorld({ world: worldWith(['NLD']), token: 'the-token-of-the-player' })
    const { user } = await opened(fake)
    expect(screen.queryByRole('img', { name: /levens over/ })).toBeNull()
    await user.click(land('BEL'))
    const chosen = within(screen.getByRole('region', { name: 'Gekozen land' }))
    expect(chosen.getByRole('heading', { name: 'België' })).toBeVisible()
    expect(chosen.queryByRole('button', { name: /aan$/ })).toBeNull()
    expect(getLastWorld()).toBeNull()
  })

  it('goes back to where you came from with ✕, or to Spellen when there is nothing to go back to', async () => {
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => undefined)
    vi.mocked(route.canGoBack).mockReturnValue(true)
    const first = await opened(going())
    await first.user.click(button('Sluiten'))
    expect(back).toHaveBeenCalledOnce()
    first.unmount()

    vi.mocked(route.canGoBack).mockReturnValue(false)
    const second = await opened(going())
    await second.user.click(button('Sluiten'))
    expect(back).toHaveBeenCalledOnce()
    expect(window.location.pathname).toBe('/spellen')
    back.mockRestore()
  })
})

describe('a battle', () => {
  it('begins with the attack on the country and a game titled after it, with you to start', async () => {
    const fake = going()
    const { user } = await opened(fake)
    await attack(user, 'BEL', 'België')
    expect(fake.calls).toContain('attack:BEL')
    expect(await screen.findByRole('heading', { name: 'Aanval op België' })).toBeVisible()
    // The bot is called by its country, with its level and character.
    expect(screen.getByText(/^België · Makkelijk · /)).toBeVisible()
    expect(screen.getByRole('img', { name: '3 van 3 levens over' })).toBeVisible()
    expect(screen.getByText('Jij')).toBeVisible()
    expect(screen.getByText('Jij begint')).toBeVisible()
    expect(screen.getByText('7 × 7, vijf op een rij')).toBeVisible()
  })

  it('makes the country yours when you win, and says how many you have and who you border', async () => {
    const fake = going()
    const { user } = await opened(fake, bot(BOT_LOSING))
    await attack(user, 'BEL', 'België')
    await screen.findByRole('heading', { name: 'Aanval op België' })
    await playOut(user, WIN)

    const heading = await screen.findByRole('heading', { name: 'België is van jou!' })
    expect(heading).toHaveFocus()
    expect(heading.closest('[role="status"]')).not.toBeNull()
    expect(screen.getByText('Je hebt nu 2 landen.')).toBeVisible()
    expect(screen.getByText(/^Je grenst nu aan .*Frankrijk/)).toBeVisible()
    expect(fake.calls.at(-1)).toBe('handIn')
    expect(fake.world().owners.BEL).toEqual({ kind: 'player', id: '1' })

    await user.click(button('Terug naar de kaart'))
    expect(screen.getByText('2 van 47 landen')).toBeVisible()
    expect(land('BEL')).toHaveAttribute('data-holder', 'me')
  })

  it('moves the mark of the advice to another country once the battle is won', async () => {
    const fake = going()
    const { user } = await opened(fake, bot(BOT_LOSING))
    const marked = () => document.querySelector('path.world-target[aria-label$=", advies"]')
    // The advice for a player with only the Netherlands is Belgium, the easy country that opens most.
    expect(marked()).toHaveAttribute('data-code', 'BEL')
    await attack(user, 'BEL', 'België')
    await screen.findByRole('heading', { name: 'Aanval op België' })
    await playOut(user, WIN)
    await screen.findByRole('heading', { name: 'België is van jou!' })
    await user.click(button('Terug naar de kaart'))
    await waitFor(() => {
      expect(marked()).not.toHaveAttribute('data-code', 'BEL')
    })
    expect(marked()).not.toBeNull()
    expect(document.querySelectorAll('path.world-advice-line')).toHaveLength(1)
  })

  it('costs a life and no country when you lose, and says how many lives are left', async () => {
    const fake = going()
    const { user } = await opened(fake, bot(BOT_WINNING))
    await attack(user, 'BEL', 'België')
    await screen.findByRole('heading', { name: 'Aanval op België' })
    await playOut(user, SPREAD)

    const heading = await screen.findByRole('heading', {
      name: 'België wint. Je verliest een leven, maar geen land.',
    })
    expect(heading).toHaveFocus()
    expect(screen.getAllByText('2 van 3 levens over')[0]).toBeVisible()
    expect(fake.world().owners.BEL).toEqual({ kind: 'bot', country: 'BEL' })

    await user.click(button('Terug naar de kaart'))
    expect(screen.getByText('1 van 47 landen')).toBeVisible()
    expect(screen.getByRole('img', { name: '2 van 3 levens over' })).toBeVisible()
  })

  it('changes nothing in a draw, and attacks the same country again with Nog een keer', async () => {
    const { mine, theirs } = DRAW
    const fake = drawing()
    const { user } = await opened(fake, bot(theirs))
    await attack(user, 'BEL', 'België')
    await screen.findByRole('heading', { name: 'Aanval op België' })
    await playOut(user, mine)

    expect(
      await screen.findByRole('heading', { name: 'Gelijkspel! Er verandert niets' }),
    ).toBeVisible()
    expect(fake.world().owners.BEL).toEqual({ kind: 'bot', country: 'BEL' })
    expect(fake.world().players[0]?.lives).toBe(3)

    await user.click(button('Nog een keer'))
    expect(await screen.findByRole('heading', { name: 'Aanval op België' })).toBeVisible()
    expect(fake.calls.filter((call) => call === 'attack:BEL')).toHaveLength(2)
    // A new game, with nothing played yet.
    expect(cell(1, 1)).toHaveAccessibleName(/leeg/)
  }, 20_000)

  it('says nothing was won or lost before the world has answered, and tries again when it could not be saved', async () => {
    const fake = going()
    fake.failNext('handIn', 'network')
    const { user } = await opened(fake, bot(BOT_LOSING))
    await attack(user, 'BEL', 'België')
    await screen.findByRole('heading', { name: 'Aanval op België' })
    await playOut(user, WIN)

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Het potje kon niet worden opgeslagen. Je zetten zijn bewaard.',
    )
    expect(screen.queryByText('België is van jou!')).toBeNull()
    expect(fake.world().owners.BEL).toEqual({ kind: 'bot', country: 'BEL' })

    await user.click(button('Probeer opnieuw'))
    expect(await screen.findByRole('heading', { name: 'België is van jou!' })).toBeVisible()
    expect(fake.calls.filter((call) => call === 'handIn')).toHaveLength(2)
  })

  it('loads the map again when the world refuses the hand-in, which may have arrived before', async () => {
    const fake = going()
    // The first hand-in reaches the world, but its answer is lost; the second is then refused.
    const real = fake.api.handIn
    let lost = false
    const api: FakeWorld['api'] = {
      ...fake.api,
      handIn: async (...given) => {
        const answer = await real(...given)
        if (lost) return answer
        lost = true
        return { ok: false, error: 'network' }
      },
    }
    const { user } = await opened({ ...fake, api }, bot(BOT_LOSING))
    await attack(user, 'BEL', 'België')
    await screen.findByRole('heading', { name: 'Aanval op België' })
    await playOut(user, WIN)
    await screen.findByRole('button', { name: 'Probeer opnieuw' })
    await user.click(button('Probeer opnieuw'))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'De wereld liet deze aanval niet toe. Op de kaart zie je wat er veranderd is.',
    )
    const loads = fake.calls.filter((call) => call === 'getWorld').length

    await user.click(button('Terug naar de kaart'))
    await waitFor(() => {
      expect(screen.getByText('2 van 47 landen')).toBeVisible()
    })
    expect(land('BEL')).toHaveAttribute('data-holder', 'me')
    expect(fake.calls.filter((call) => call === 'getWorld')).toHaveLength(loads + 1)
  })

  it('keeps the map on the screen while the world is loaded again, and shows the world as it is then', async () => {
    const fake = going()
    // The first hand-in reaches the world, but its answer is lost; the second is then refused.
    const real = fake.api.handIn
    let lost = false
    let release: () => void = () => undefined
    let slow = false
    const api: FakeWorld['api'] = {
      ...fake.api,
      handIn: async (...given) => {
        const answer = await real(...given)
        if (lost) return answer
        lost = true
        return { ok: false, error: 'network' }
      },
      getWorld: async (...given) => {
        if (slow) await new Promise<void>((resolve) => (release = resolve))
        return fake.api.getWorld(...given)
      },
    }
    const { user } = await opened({ ...fake, api }, bot(BOT_LOSING))
    await attack(user, 'BEL', 'België')
    await screen.findByRole('heading', { name: 'Aanval op België' })
    await playOut(user, WIN)
    await user.click(await screen.findByRole('button', { name: 'Probeer opnieuw' }))
    await screen.findByRole('button', { name: 'Terug naar de kaart' })

    slow = true
    await user.click(button('Terug naar de kaart'))
    // The old map stays, with the country still as it was, until the answer comes.
    expect(document.querySelector('svg.world-map')).not.toBeNull()
    expect(screen.getByText('1 van 47 landen')).toBeVisible()
    expect(land('BEL')).not.toHaveAttribute('data-holder', 'me')
    await act(async () => {
      release()
      await Promise.resolve()
    })
    await waitFor(() => {
      expect(screen.getByText('2 van 47 landen')).toBeVisible()
    })
    expect(land('BEL')).toHaveAttribute('data-holder', 'me')
  })

  it('shows the world as it is after a hand-in that failed, also when an earlier battle was won', async () => {
    const fake = going()
    const real = fake.api.handIn
    let hands = 0
    const api: FakeWorld['api'] = {
      ...fake.api,
      // The second battle's first hand-in arrives, but its answer is lost.
      handIn: async (...given) => {
        const answer = await real(...given)
        hands += 1
        return hands === 2 ? { ok: false, error: 'network' } : answer
      },
    }
    const { user } = await opened({ ...fake, api }, bot([...BOT_LOSING, ...BOT_LOSING]))
    await attack(user, 'BEL', 'België')
    await screen.findByRole('heading', { name: 'Aanval op België' })
    await playOut(user, WIN)
    await screen.findByRole('heading', { name: 'België is van jou!' })
    await user.click(button('Terug naar de kaart'))

    await attack(user, 'FRA', 'Frankrijk')
    await screen.findByRole('heading', { name: 'Aanval op Frankrijk' })
    await playOut(user, WIN)
    await user.click(await screen.findByRole('button', { name: 'Probeer opnieuw' }))
    await user.click(await screen.findByRole('button', { name: 'Terug naar de kaart' }))
    await waitFor(() => {
      expect(screen.getByText('3 van 47 landen')).toBeVisible()
    })
    expect(land('FRA')).toHaveAttribute('data-holder', 'me')
  }, 20_000)

  it('offers only Probeer opnieuw after a lost hand-in', async () => {
    const fake = going()
    fake.failNext('handIn', 'network')
    const { user } = await opened(fake, bot(BOT_LOSING))
    await attack(user, 'BEL', 'België')
    await screen.findByRole('heading', { name: 'Aanval op België' })
    await playOut(user, WIN)
    await screen.findByRole('button', { name: 'Probeer opnieuw' })
    expect(screen.queryByRole('button', { name: 'Stop de aanval' })).toBeNull()
  })

  it('loads nothing again after a battle that was handed in, or left before it ended', async () => {
    const fake = going()
    const { user } = await opened(fake, bot(BOT_LOSING))
    await attack(user, 'BEL', 'België')
    await screen.findByRole('heading', { name: 'Aanval op België' })
    await playOut(user, WIN)
    await screen.findByRole('heading', { name: 'België is van jou!' })
    await user.click(button('Terug naar de kaart'))
    expect(fake.calls.filter((call) => call === 'getWorld')).toHaveLength(1)
    expect(screen.getByText('2 van 47 landen')).toBeVisible()

    await attack(user, 'FRA', 'Frankrijk')
    await screen.findByRole('heading', { name: 'Aanval op Frankrijk' })
    await user.click(button('Stop de aanval'))
    expect(fake.calls.filter((call) => call === 'getWorld')).toHaveLength(1)
  })

  it('hands in nothing when you stop halfway, so the world is as it was', async () => {
    const fake = going()
    const { user } = await opened(fake)
    await attack(user, 'BEL', 'België')
    await screen.findByRole('heading', { name: 'Aanval op België' })
    await user.click(cell(1, 1))
    await user.click(button('Stop de aanval'))
    expect(screen.getByRole('dialog', { name: 'Europa' })).toBeVisible()
    expect(fake.calls).not.toContain('handIn')
    expect(fake.world().owners.BEL).toEqual({ kind: 'bot', country: 'BEL' })
    expect(screen.getByText('1 van 47 landen')).toBeVisible()
  })

  it('says in words when the world refuses the attack, and leads back to the map', async () => {
    const fake = going()
    fake.failNext('attack', 'not-neighbour')
    const { user } = await opened(fake)
    await attack(user, 'BEL', 'België')
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'De wereld liet deze aanval niet toe. Op de kaart zie je wat er veranderd is.',
    )
    await user.click(button('Terug naar de kaart'))
    expect(screen.getByRole('dialog', { name: 'Europa' })).toBeVisible()
  })

  it('says so when there is no connection to begin an attack', async () => {
    const fake = going()
    fake.failNext('attack', 'network')
    const { user } = await opened(fake)
    await attack(user, 'BEL', 'België')
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Even geen verbinding. Probeer het nog eens.',
    )
  })

  it('has the replay of the game with Kijk terug', async () => {
    const { user } = await opened(going(), bot(BOT_LOSING))
    await attack(user, 'BEL', 'België')
    await screen.findByRole('heading', { name: 'Aanval op België' })
    await playOut(user, WIN)
    await screen.findByRole('heading', { name: 'België is van jou!' })
    await user.click(button('Kijk terug'))
    expect(await screen.findByRole('button', { name: 'Terug' })).toBeVisible()
    await user.click(button('Terug'))
    expect(screen.getByRole('heading', { name: 'België is van jou!' })).toBeVisible()
  })
})

describe('the end of a world', () => {
  /** Every country but Malta is yours, and the battle for Malta is the one to win or lose. */
  const nearlyAll = EUROPE.map(({ code }) => code).filter((code) => code !== 'MLT')

  it('is won with the last country: all 47, in the days it took', async () => {
    const fake = fakeWorld({ world: worldWith(nearlyAll), token: getToken() })
    const { user } = await opened(fake, bot(BOT_LOSING))
    await attack(user, 'MLT', 'Malta')
    await screen.findByRole('heading', { name: 'Aanval op Malta' })
    await playOut(user, WIN)
    const heading = await screen.findByRole('heading', {
      name: /^Europa is van jou! Alle 47 landen, in 2 dagen\.$/,
    })
    expect(heading).toHaveFocus()
    expect(button('Nieuwe wereld')).toBeVisible()
    expect(button('Naar Spellen')).toBeVisible()
    expect(fake.world().winner).toBe('1')
  })

  it('is over with the last life: the country that won takes all your countries', async () => {
    const fake = fakeWorld({ world: worldWith(['NLD', 'DEU'], { lives: 1 }), token: getToken() })
    const { user } = await opened(fake, bot(BOT_WINNING))
    await attack(user, 'BEL', 'België')
    await screen.findByRole('heading', { name: 'Aanval op België' })
    await playOut(user, SPREAD)
    expect(
      await screen.findByRole('heading', {
        name: 'Je levens zijn op. België won het laatste potje en krijgt al je landen.',
      }),
    ).toHaveFocus()
    expect(fake.world().owners.NLD).toEqual({ kind: 'bot', country: 'BEL' })
  })

  it('opens an ended world on how it ended, with the map to look at', async () => {
    const fake = fakeWorld({ world: worldWith(nearlyAll), token: getToken() })
    const first = await opened(fake, bot(BOT_LOSING))
    await attack(first.user, 'MLT', 'Malta')
    await screen.findByRole('heading', { name: 'Aanval op Malta' })
    await playOut(first.user, WIN)
    await screen.findByRole('heading', { name: /^Europa is van jou!/ })
    first.unmount()

    render(<WorldPage id={WORLD_ID} api={fake.api} load={load} />)
    expect(await screen.findByRole('heading', { name: /^Europa is van jou!/ })).toBeVisible()
    await userEvent.setup().click(button('Bekijk de kaart'))
    await waitFor(() => {
      expect(document.querySelector('svg.world-map')).not.toBeNull()
    })
    expect(screen.getByText('47 van 47 landen')).toBeVisible()
    expect(screen.queryByRole('button', { name: /aan$/ })).toBeNull()
  })

  it('says only that it has ended to somebody who is no player of it', async () => {
    const fake = fakeWorld({ world: worldWith(nearlyAll), token: getToken() })
    const first = await opened(fake, bot(BOT_LOSING))
    await attack(first.user, 'MLT', 'Malta')
    await screen.findByRole('heading', { name: 'Aanval op Malta' })
    await playOut(first.user, WIN)
    await screen.findByRole('heading', { name: /^Europa is van jou!/ })
    first.unmount()

    window.localStorage.setItem('tic-tac-toe-ultra.token', 'a-token-of-another-browser')
    render(<WorldPage id={WORLD_ID} api={fake.api} load={load} />)
    expect(await screen.findByRole('heading', { name: 'Deze wereld is afgelopen.' })).toBeVisible()
    expect(screen.queryByText(/levens zijn op/)).toBeNull()
    expect(screen.queryByText(/van jou/)).toBeNull()
  })

  it('leads to a new world, and to Spellen', async () => {
    const fake = fakeWorld({ world: worldWith(nearlyAll), token: getToken() })
    const first = await opened(fake, bot(BOT_LOSING))
    await attack(first.user, 'MLT', 'Malta')
    await screen.findByRole('heading', { name: 'Aanval op Malta' })
    await playOut(first.user, WIN)
    await screen.findByRole('heading', { name: /^Europa is van jou!/ })
    await first.user.click(button('Nieuwe wereld'))
    expect(window.location.pathname).toBe('/bot')
    expect(window.localStorage.getItem('tic-tac-toe-ultra.bot-mode')).toBe('world')
    first.unmount()

    render(<WorldPage id={WORLD_ID} api={fake.api} load={load} />)
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Naar Spellen' }))
    expect(window.location.pathname).toBe('/spellen')
  })
})

describe('a world in Asia', () => {
  /** Every country of Asia but Bahrain is yours, and the battle for Bahrain is the last one. */
  const nearlyAsia = ASIA.map(({ code }) => code).filter((code) => code !== 'BHR')
  const inAsia = (own: readonly string[], extra: Parameters<typeof worldWith>[1] = {}) =>
    fakeWorld({
      world: worldWith(own, { ...extra, mapId: 'asia' }),
      token: getToken(),
      mapId: 'asia',
    })

  it('opens on the map of Asia, with its name and its 48 countries', async () => {
    load.mockClear()
    await opened(inAsia(['JPN']))
    const world = screen.getByRole('dialog', { name: 'Azië' })
    expect(within(world).getByText('1 van 48 landen')).toBeVisible()
    expect(
      within(world).getByRole('img', { name: /^De kaart van Azië\. Jij hebt Japan\./ }),
    ).toBeVisible()
    expect(load.mock.calls.map(([id]) => id)).not.toContain('europe')
  })

  it('says Wereld and loads no map until the world has come, then opens on Asia', async () => {
    load.mockClear()
    const fake = inAsia(['JPN'])
    let arrive: (value?: undefined) => void = () => undefined
    const came = new Promise<undefined>((resolve) => {
      arrive = resolve
    })
    const getWorld = fake.api.getWorld.bind(fake.api)
    const api = {
      ...fake.api,
      getWorld: async (...args: Parameters<typeof getWorld>) => {
        await came
        return getWorld(...args)
      },
    }
    render(<WorldPage id={WORLD_ID} api={api} think={bot()} pause={atOnce} load={load} />)
    expect(await screen.findByRole('dialog', { name: 'Wereld' })).toBeVisible()
    await settle()
    expect(load).not.toHaveBeenCalled()
    arrive(undefined)
    expect(await screen.findByRole('dialog', { name: 'Azië' })).toBeVisible()
    expect(load.mock.calls.map(([id]) => id)).toEqual(['asia'])
  })

  it('plays a battle against an Asian neighbour, which gives you the country', async () => {
    const fake = inAsia(['JPN'])
    const { user } = await opened(fake, bot(BOT_LOSING))
    await attack(user, 'TWN', 'Taiwan')
    await screen.findByRole('heading', { name: 'Aanval op Taiwan' })
    await playOut(user, WIN)
    expect(await screen.findByRole('heading', { name: 'Taiwan is van jou!' })).toBeVisible()
    expect(fake.world().owners.TWN).toEqual({ kind: 'player', id: '1' })
    await user.click(button('Terug naar de kaart'))
    expect(await screen.findByText('2 van 48 landen')).toBeVisible()
  })

  it('is won with all 48 countries, and says that Asia is yours over a map in your colour', async () => {
    const fake = inAsia(nearlyAsia)
    const { user } = await opened(fake, bot(BOT_LOSING))
    await attack(user, 'BHR', 'Bahrein')
    await screen.findByRole('heading', { name: 'Aanval op Bahrein' })
    await playOut(user, WIN)
    const heading = await screen.findByRole('heading', {
      name: /^Azië is van jou! Alle 48 landen, in 2 dagen\.$/,
    })
    expect(heading).toHaveFocus()
    expect(fake.world().winner).toBe('1')
    const map = await vi.waitFor(() => {
      const found = document.querySelector('.world-end-map svg.world-mini')
      if (!found) throw new Error('no map yet')
      return found
    })
    expect(map).toHaveAttribute('aria-hidden', 'true')
    expect(map.querySelectorAll('path.world-land[data-holder="me"]')).toHaveLength(48)
  })

  it.each([
    { id: 'en', heading: /^Asia is yours! All 48 countries, in 2 days\.$/, name: 'Asia' },
    { id: 'fy', heading: /^Aazje is fan dy! Alle 48 lannen, yn 2 dagen\.$/, name: 'Aazje' },
  ] as const)('is won in $id without Dutch on it', async ({ id, heading, name }) => {
    setLanguage(id)
    const fake = inAsia(nearlyAsia)
    const { user } = await opened(fake, bot(BOT_LOSING))
    expect(screen.getByRole('dialog', { name })).toBeVisible()
    expect(dutchLeaks(id)).toEqual([])
    await user.click(land('BHR'))
    await user.click(screen.getByRole('button', { name: /^(Attack|Fal) / }))
    await screen.findByRole('heading', { name: /^(Attack on|Oanfal op) / })
    await playOut(user, WIN)
    expect(await screen.findByRole('heading', { name: heading })).toBeVisible()
    expect(dutchLeaks(id)).toEqual([])
  })
})

describe.each([
  {
    id: 'en',
    title: 'Attack on Belgium',
    attack: 'Attack Belgium',
    won: 'Belgium is yours!',
    count: 'You now have 2 countries.',
    lost: 'Belgium wins. You lose a life, but no country.',
    over: 'Your lives are gone. Belgium won the last game and takes all your countries.',
    back: 'Back to the map',
    draw: 'A draw! Nothing changes',
    again: 'Once more',
  },
  {
    id: 'fy',
    title: 'Oanfal op België',
    attack: 'Fal België oan',
    won: 'België is fan dy!',
    count: 'Do hast no 2 lannen.',
    lost: 'België wint. Do ferliest in libben, mar gjin lân.',
    over: 'Dyn libbens binne op. België wûn it lêste spul en krijt al dyn lannen.',
    back: 'Werom nei de kaart',
    draw: 'Gelikspul! Der feroaret neat',
    again: 'Noch ien kear',
  },
] as const)(
  'a world in $id',
  ({ id, title, attack: attackName, won, count, lost, over, back, draw, again }) => {
    it('has a battle won without Dutch on it', async () => {
      setLanguage(id)
      const { user } = await opened(going(), bot(BOT_LOSING))
      await user.click(land('BEL'))
      expect(dutchLeaks(id)).toEqual([])
      await user.click(button(attackName))
      expect(await screen.findByRole('heading', { name: title })).toBeVisible()
      expect(dutchLeaks(id)).toEqual([])
      await playOut(user, WIN)
      expect(await screen.findByRole('heading', { name: won })).toBeVisible()
      expect(screen.getByText(count)).toBeVisible()
      expect(dutchLeaks(id)).toEqual([])
      await user.click(button(back))
      expect(dutchLeaks(id)).toEqual([])
    })

    it('has a battle drawn without Dutch on it', async () => {
      setLanguage(id)
      const { user } = await opened(drawing(), bot(DRAW.theirs))
      await user.click(land('BEL'))
      await user.click(button(attackName))
      await screen.findByRole('heading', { name: title })
      await playOut(user, DRAW.mine)
      expect(await screen.findByRole('heading', { name: draw })).toBeVisible()
      expect(button(again)).toBeVisible()
      expect(dutchLeaks(id)).toEqual([])
    }, 20_000)

    it('has a battle lost without Dutch on it', async () => {
      setLanguage(id)
      const { user } = await opened(going(), bot(BOT_WINNING))
      await user.click(land('BEL'))
      await user.click(button(attackName))
      await screen.findByRole('heading', { name: title })
      await playOut(user, SPREAD)
      expect(await screen.findByRole('heading', { name: lost })).toBeVisible()
      expect(dutchLeaks(id)).toEqual([])
    })

    it('has a world that is over without Dutch on it', async () => {
      setLanguage(id)
      const fake = fakeWorld({ world: worldWith(['NLD', 'DEU'], { lives: 1 }), token: getToken() })
      const { user } = await opened(fake, bot(BOT_WINNING))
      await user.click(land('BEL'))
      await user.click(button(attackName))
      await screen.findByRole('heading', { name: title })
      await playOut(user, SPREAD)
      expect(await screen.findByRole('heading', { name: over })).toBeVisible()
      expect(dutchLeaks(id)).toEqual([])
    })

    it('has a world that is won without Dutch on it', async () => {
      setLanguage(id)
      const nearlyAll = EUROPE.map(({ code }) => code).filter((code) => code !== 'MLT')
      const fake = fakeWorld({ world: worldWith(nearlyAll), token: getToken() })
      const { user } = await opened(fake, bot(BOT_LOSING))
      await user.click(land('MLT'))
      await user.click(screen.getByRole('button', { name: /^(Attack|Fal) / }))
      await screen.findByRole('heading', { name: /^(Attack on|Oanfal op) / })
      await playOut(user, WIN)
      expect(
        await screen.findByRole('heading', { name: /^(Europe is yours|Europa is fan dy)/ }),
      ).toBeVisible()
      expect(dutchLeaks(id)).toEqual([])
    })
  },
)
