import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setLanguage } from '../i18n/store.ts'
import { dutchLeaks } from '../i18n/testing.ts'
import type { GameSummary, GamesPage as Page } from '../../shared/protocol.ts'
import type { ListedWorld } from '../../shared/world-protocol.ts'
import type { MapId } from '../../shared/world/maps.ts'
import { getToken } from '../online/identity.ts'
import type { GamesApi } from './api.ts'
import { GamesPage } from './GamesPage.tsx'
import { exampleGames } from '../stats/exampleGames.ts'
import { clearRecordedGames, recordGame } from '../stats/playStyleRecord.ts'
import { realGeometry } from '../world/testMap.ts'
import {
  ASIA_GOING,
  EURASIA_GOING,
  SHARED_GOING,
  SOLO_GOING,
  SOLO_OVER,
  SOLO_WON,
} from './worlds-fixture.ts'

const idOf = (n: number) => n.toString().padStart(16, 'g')

function summary(n: number, overrides: Partial<GameSummary> = {}): GameSummary {
  return {
    id: idOf(n),
    finishedAt: Date.UTC(2026, 9, 18, 12, n),
    players: [{ id: 'X', name: 'Anna' }, { id: 'O' }],
    result: { kind: 'won', winner: 'X' },
    width: 3,
    height: 3,
    moves: 5,
    ...overrides,
  }
}

const HARD = { level: 'hard', character: 'attacker' } as const
const EASY = { level: 'easy', character: 'wild' } as const

/** Anna and two bots: the heart before her, the star after her, which won. */
const TWO_BOTS = summary(1, {
  players: [
    { id: 'heart', ai: HARD },
    { id: 'cross', name: 'Anna' },
    { id: 'star', ai: EASY },
  ],
  result: { kind: 'won', winner: 'star' },
  width: 5,
  height: 5,
})

function fakeApi(
  pages: Page[],
  worlds: ListedWorld[] = [],
): GamesApi & { listGames: ReturnType<typeof vi.fn>; listWorlds: ReturnType<typeof vi.fn> } {
  const listGames = vi.fn((_token: string, before?: string) => {
    const index = before === undefined ? 0 : Number(before)
    return Promise.resolve(pages[index] ?? { games: [] })
  })
  return {
    listGames,
    getGame: vi.fn(() => Promise.resolve(null)),
    listWorlds: vi.fn((_token: string) => Promise.resolve(worlds)),
  }
}

beforeEach(() => {
  window.history.pushState(null, '', '/spellen')
})

afterEach(() => {
  window.localStorage.clear()
})

describe('GamesPage', () => {
  it('has no card "Zo speel jij": it moved to Statistieken', async () => {
    for (const game of exampleGames({ level: 'medium', character: 'builder' }, 4)) recordGame(game)
    render(<GamesPage api={fakeApi([{ games: [] }])} />)
    await screen.findByText(/nog geen spel online gespeeld/)
    expect(screen.queryByRole('region', { name: 'Zo speel jij' })).not.toBeInTheDocument()
    clearRecordedGames()
  })

  it('asks for the games of this browser', async () => {
    const api = fakeApi([{ games: [] }])
    render(<GamesPage api={api} />)
    expect(screen.getByRole('status')).toHaveTextContent('Spellen ophalen')
    await screen.findByText(/nog geen spel online gespeeld/)
    expect(api.listGames).toHaveBeenCalledWith(getToken())
  })

  it('shows a few lines about the games of this browser above its list', async () => {
    const ownStats = {
      getOwnStats: vi.fn(() =>
        Promise.resolve({ games: 1, won: 1, lost: 0, drawn: 0, unknown: 0, favourite: null }),
      ),
    }
    render(<GamesPage api={fakeApi([{ games: [summary(1)] }])} ownStats={ownStats} />)
    const own = await screen.findByRole('region', { name: 'Jouw statistieken' })
    expect(own).toHaveTextContent('Je hebt 1 spel gespeeld: 1 gewonnen, 0 verloren en 0 gelijk.')
    expect(ownStats.getOwnStats).toHaveBeenCalledWith(getToken())
  })

  it('shows no lines about the games of this browser when it has no games', async () => {
    const ownStats = { getOwnStats: vi.fn(() => Promise.reject(new Error('never asked for'))) }
    render(<GamesPage api={fakeApi([{ games: [] }])} ownStats={ownStats} />)
    await screen.findByText(/nog geen spel online gespeeld/)
    expect(screen.queryByRole('region', { name: 'Jouw statistieken' })).not.toBeInTheDocument()
    expect(ownStats.getOwnStats).not.toHaveBeenCalled()
  })

  it('says so when there are none, and that a game on one screen is not kept', async () => {
    render(<GamesPage api={fakeApi([{ games: [] }])} />)
    expect(await screen.findByText(/nog geen spel online gespeeld/)).toBeVisible()
    expect(screen.getByText(/niet bewaard/)).toBeVisible()
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
  })

  it('lists the games with when, who and how it ended, each a link to the game', async () => {
    const games = [
      summary(2),
      summary(1, { result: { kind: 'draw' }, players: [{ id: 'X' }, { id: 'O', name: 'Bo' }] }),
    ]
    render(<GamesPage api={fakeApi([{ games }])} />)
    const items = await screen.findAllByRole('listitem')
    const [firstItem, secondItem] = items
    if (!firstItem || !secondItem) throw new Error('expected two games')

    const first = within(firstItem).getByRole('link')
    expect(first).toHaveAttribute('href', `/spel/${idOf(2)}`)
    expect(first).toHaveTextContent('Anna (kruis)')
    expect(first).toHaveTextContent('Cirkel')
    expect(first).toHaveTextContent('Anna (kruis) heeft gewonnen')
    expect(first).toHaveTextContent(/2026/)

    const second = within(secondItem).getByRole('link')
    expect(second).toHaveTextContent('Bo (cirkel)')
    expect(second).toHaveTextContent('Gelijkspel')
  })

  it('shows the shapes the players chose, also in games kept before shapes could be chosen', async () => {
    const chosen = summary(2, {
      players: [{ id: 'star', name: 'Anna' }, { id: 'heart' }],
      result: { kind: 'won', winner: 'heart' },
    })
    render(<GamesPage api={fakeApi([{ games: [chosen, summary(1)] }])} />)
    const [first, second] = await screen.findAllByRole('link', { name: /2026/ })
    expect(first).toHaveTextContent('Anna (ster)')
    expect(first).toHaveTextContent('Hart heeft gewonnen')
    expect(second).toHaveTextContent('Anna (kruis)')
  })

  it('names a bot "Bot", and bots "Bot 1", "Bot 2" in the order of the players', async () => {
    const oneBot = summary(2, {
      players: [
        { id: 'cross', name: 'Anna' },
        { id: 'circle', ai: HARD },
      ],
      result: { kind: 'won', winner: 'circle' },
    })
    render(<GamesPage api={fakeApi([{ games: [oneBot, TWO_BOTS] }])} />)
    const [first, second] = await screen.findAllByRole('link', { name: /2026/ })
    expect(first).toHaveTextContent('Anna (kruis)')
    expect(first).toHaveTextContent('Bot (cirkel) heeft gewonnen')
    expect(second).toHaveTextContent('Bot 1 (hart)')
    expect(second).toHaveTextContent('Bot 2 (ster) heeft gewonnen')
  })

  it('never calls a bot by a typed name', async () => {
    const named = summary(1, {
      players: [
        { id: 'cross', name: 'Anna' },
        { id: 'circle', name: 'Robbie', ai: HARD },
      ],
    })
    render(<GamesPage api={fakeApi([{ games: [named] }])} />)
    const [link] = await screen.findAllByRole('link', { name: /2026/ })
    expect(link).toHaveTextContent('Bot (cirkel)')
    expect(link).not.toHaveTextContent('Robbie')
  })

  it('names the size of a field that is not the classic one', async () => {
    render(<GamesPage api={fakeApi([{ games: [summary(1, { width: 12, height: 10 })] }])} />)
    expect(await screen.findByText(/veld van 12 bij 10/)).toBeVisible()
  })

  it.each([
    ['nl', /veld Piramide/],
    ['en', /Pyramid field/],
    ['fy', /fjild Piramide/],
  ] as const)('names a field with an outline instead of its size (%s)', async (language, name) => {
    setLanguage(language)
    const onPyramid = summary(1, { width: 13, height: 7, outline: 'pyramid' })
    render(<GamesPage api={fakeApi([{ games: [onPyramid] }])} />)
    expect(await screen.findByText(name)).toBeVisible()
    expect(screen.queryByText(/13/)).not.toBeInTheDocument()
  })

  it('shows more games when asked, after the ones that are there', async () => {
    const api = fakeApi([{ games: [summary(2)], next: '1' }, { games: [summary(1)] }])
    render(<GamesPage api={api} />)
    await screen.findByRole('list')
    expect(screen.getAllByRole('listitem')).toHaveLength(1)

    await userEvent.setup().click(screen.getByRole('button', { name: 'Meer spellen' }))
    expect(await screen.findAllByRole('listitem')).toHaveLength(2)
    expect(api.listGames).toHaveBeenLastCalledWith(getToken(), '1')
    expect(screen.queryByRole('button', { name: 'Meer spellen' })).not.toBeInTheDocument()
  })

  it('has no button for more when everything is shown', async () => {
    render(<GamesPage api={fakeApi([{ games: [summary(1)] }])} />)
    await screen.findByRole('list')
    expect(screen.queryByRole('button', { name: 'Meer spellen' })).not.toBeInTheDocument()
  })

  it('keeps what is shown when the next page fails, and lets it be asked again', async () => {
    const api = fakeApi([{ games: [summary(2)], next: '1' }, { games: [summary(1)] }])
    render(<GamesPage api={api} />)
    await screen.findByRole('list')
    api.listGames.mockRejectedValueOnce(new Error('offline'))
    const user = userEvent.setup()
    await user.click(screen.getByRole('button', { name: 'Meer spellen' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('volgende spellen')
    expect(screen.getAllByRole('listitem')).toHaveLength(1)

    await user.click(screen.getByRole('button', { name: 'Meer spellen' }))
    expect(await screen.findAllByRole('listitem')).toHaveLength(2)
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('says so when the games cannot be fetched, and tries again on request', async () => {
    const api = fakeApi([{ games: [summary(1)] }])
    api.listGames.mockRejectedValueOnce(new Error('offline'))
    render(<GamesPage api={api} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('niet op te halen')

    await userEvent.setup().click(screen.getByRole('button', { name: 'Opnieuw proberen' }))
    expect(await screen.findByRole('list')).toBeVisible()
  })
})

/** The map at once, as the app has it after its file has come. */
const loadMap = (id: MapId) => Promise.resolve(realGeometry(id))

describe('the worlds on Spellen', () => {
  it('shows no part "Werelden" for a browser without a world, and never fetches the map', async () => {
    const api = fakeApi([{ games: [summary(1)] }])
    const map = vi.fn(loadMap)
    render(<GamesPage api={api} loadMap={map} />)
    await screen.findAllByRole('link', { name: /2026/ })
    expect(api.listWorlds).toHaveBeenCalledWith(getToken())
    expect(screen.queryByRole('heading', { name: 'Werelden' })).not.toBeInTheDocument()
    expect(map).not.toHaveBeenCalled()
  })

  it('shows a world played alone above the played games: where from, countries, field and lives', async () => {
    render(<GamesPage api={fakeApi([{ games: [summary(1)] }], [SOLO_GOING])} loadMap={loadMap} />)
    const part = await screen.findByRole('region', { name: 'Werelden' })
    const card = within(part).getByRole('link')
    expect(card).toHaveAttribute('href', `/wereld/${SOLO_GOING.id}`)
    // The card is one link, and its words are its name; the small map says nothing more.
    expect(card).toHaveAccessibleName(
      'Europa Jij vanuit Nederland 12 van 47 landen · 7 × 7 2 van 3 levens over Verder spelen',
    )
    expect(within(card).queryByRole('button')).not.toBeInTheDocument()
    const games = screen.getByRole('heading', { name: 'Gespeelde spellen' })
    expect(part.compareDocumentPosition(games) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('draws a small map of who holds what, hidden from a screen reader', async () => {
    const { container } = render(
      <GamesPage api={fakeApi([{ games: [] }], [SOLO_GOING])} loadMap={loadMap} />,
    )
    await screen.findByRole('region', { name: 'Werelden' })
    const map = await vi.waitFor(() => {
      const svg = container.querySelector('svg.world-mini')
      if (!svg) throw new Error('no map yet')
      return svg
    })
    expect(map).toHaveAttribute('aria-hidden', 'true')
    expect(map.querySelectorAll('path.world-land[data-holder="me"]')).toHaveLength(12)
    expect(map.querySelectorAll('path.world-land[data-holder="bot"]')).toHaveLength(35)
    expect(map.querySelector('[tabindex], [role="button"]')).toBeNull()
  })

  it('shows the words of a card without the map while the map loads, or when it does not come', async () => {
    const never = () => new Promise<never>(() => undefined)
    const { container, unmount } = render(
      <GamesPage api={fakeApi([{ games: [] }], [SOLO_GOING])} loadMap={never} />,
    )
    expect(await screen.findByRole('link', { name: /Jij vanuit Nederland/ })).toBeVisible()
    expect(container.querySelector('svg.world-mini')).toBeNull()
    unmount()

    const failing = vi.fn(() => Promise.reject(new Error('offline')))
    render(<GamesPage api={fakeApi([{ games: [] }], [SOLO_GOING])} loadMap={failing} />)
    expect(await screen.findByRole('link', { name: /Jij vanuit Nederland/ })).toBeVisible()
    // The map is asked for in an effect, which may run after the card is on the screen.
    await vi.waitFor(() => {
      expect(failing).toHaveBeenCalledOnce()
    })
  })

  it('names who a shared world is with, and where you began', async () => {
    render(<GamesPage api={fakeApi([{ games: [] }], [SHARED_GOING])} loadMap={loadMap} />)
    const card = await screen.findByRole('link', { name: /Met Sanne en Ties/ })
    expect(card).toHaveTextContent('Jij vanuit Nederland')
    expect(card).toHaveTextContent('3 van 47 landen · 7 × 7')
    expect(within(card).getByRole('img', { name: '3 van 3 levens over' })).toBeVisible()
    expect(card).toHaveTextContent('Verder spelen')
  })

  it('says of a world that ended that it was won, or is over, with "Bekijk"', async () => {
    render(<GamesPage api={fakeApi([{ games: [] }], [SOLO_WON, SOLO_OVER])} loadMap={loadMap} />)
    const won = await screen.findByRole('link', { name: /Jij vanuit Malta/ })
    expect(won).toHaveTextContent('Gewonnen!')
    expect(won).toHaveTextContent('47 van 47 landen · 3 november')
    expect(won).toHaveTextContent('Bekijk')
    expect(won).not.toHaveTextContent('Verder spelen')
    expect(within(won).queryByRole('img')).not.toBeInTheDocument()

    const over = screen.getByRole('link', { name: /Jij vanuit Nederland/ })
    expect(over).toHaveTextContent('Voorbij')
    expect(over).toHaveTextContent('0 van 47 landen · 3 november')
    expect(over).toHaveTextContent('Bekijk')
  })

  it('is over, not won, for a player of a shared world that somebody else won', async () => {
    const lost = {
      ...SHARED_GOING,
      status: 'won' as const,
      endedAt: SHARED_GOING.changedAt,
      players: SHARED_GOING.players.map((player) => ({
        ...player,
        countries: player.id === '1' ? 47 : 0,
      })),
    }
    render(<GamesPage api={fakeApi([{ games: [] }], [lost])} loadMap={loadMap} />)
    const card = await screen.findByRole('link', { name: /Met Sanne en Ties/ })
    expect(card).toHaveTextContent('Voorbij')
    expect(card).not.toHaveTextContent('Gewonnen!')
  })

  it('names the map of every world, and draws each on its own map', async () => {
    const map = vi.fn(loadMap)
    const { container } = render(
      <GamesPage api={fakeApi([{ games: [] }], [ASIA_GOING, SOLO_GOING])} loadMap={map} />,
    )
    const asia = await screen.findByRole('link', { name: /^Azië Jij vanuit Japan/ })
    expect(asia).toHaveTextContent('3 van 48 landen · 7 × 7')
    expect(screen.getByRole('link', { name: /^Europa Jij vanuit Nederland/ })).toBeVisible()
    await vi.waitFor(() => {
      expect(container.querySelectorAll('svg.world-mini')).toHaveLength(2)
    })
    // Each small map is its own map's, in the players' colours: Japan, Korea and Taiwan are yours.
    expect(asia.querySelectorAll('path.world-land[data-holder="me"]')).toHaveLength(3)
    expect(asia.querySelectorAll('path.world-land[data-holder="bot"]')).toHaveLength(45)
    expect(map.mock.calls.map(([id]) => id).sort()).toEqual(['asia', 'europe'])
  })

  it('names a world on Eurasia, draws it on its own map and fetches that file for it', async () => {
    const map = vi.fn(loadMap)
    const { container } = render(
      <GamesPage api={fakeApi([{ games: [] }], [EURASIA_GOING])} loadMap={map} />,
    )
    const eurasia = await screen.findByRole('link', { name: /^Eurazië Jij vanuit Nederland/ })
    expect(eurasia).toHaveTextContent('3 van 93 landen · 7 × 7')
    await vi.waitFor(() => {
      expect(container.querySelectorAll('svg.world-mini')).toHaveLength(1)
    })
    expect(eurasia.querySelectorAll('path.world-land[data-holder="me"]')).toHaveLength(3)
    expect(map).toHaveBeenCalledExactlyOnceWith('eurasia')
  })

  it('fetches only the maps the worlds are on', async () => {
    const map = vi.fn(loadMap)
    render(<GamesPage api={fakeApi([{ games: [] }], [SOLO_GOING, SOLO_WON])} loadMap={map} />)
    await screen.findByRole('region', { name: 'Werelden' })
    await vi.waitFor(() => {
      expect(map).toHaveBeenCalledOnce()
    })
    expect(map).toHaveBeenCalledWith('europe')
  })

  it('puts the worlds that are going first, then the ones that ended, each as the server ordered them', async () => {
    const worlds = [SOLO_WON, SHARED_GOING, SOLO_OVER, SOLO_GOING]
    render(<GamesPage api={fakeApi([{ games: [] }], worlds)} loadMap={loadMap} />)
    const part = await screen.findByRole('region', { name: 'Werelden' })
    expect(
      within(part)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href')),
    ).toEqual([SHARED_GOING, SOLO_GOING, SOLO_WON, SOLO_OVER].map(({ id }) => `/wereld/${id}`))
  })

  it('shows the games as ever when the worlds cannot be fetched', async () => {
    const api = fakeApi([{ games: [summary(1)] }])
    api.listWorlds.mockRejectedValueOnce(new Error('offline'))
    render(<GamesPage api={api} loadMap={loadMap} />)
    expect(await screen.findAllByRole('link', { name: /2026/ })).toHaveLength(1)
    expect(screen.queryByRole('heading', { name: 'Werelden' })).not.toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe.each([
  {
    language: 'en',
    title: 'Worlds',
    solo: 'Europe You from Netherlands 12 of 47 countries · 7 × 7 2 of 3 lives left Keep playing',
    shared: /^Europe With Sanne and Ties You from Netherlands 3 of 47 countries/,
    won: /^Europe Won! You from Malta 47 of 47 countries · 3 November Look$/,
    over: /^Europe Over You from Netherlands 0 of 47 countries · 3 November Look$/,
    asia: 'Asia You from Japan 3 of 48 countries · 7 × 7 3 of 3 lives left Keep playing',
  },
  {
    language: 'fy',
    title: 'Wrâlden',
    solo: 'Europa Do begûn yn Nederlân 12 fan 47 lannen · 7 × 7 2 fan 3 libbens oer Fierder spylje',
    shared: /^Europa Mei Sanne en Ties Do begûn yn Nederlân 3 fan 47 lannen/,
    won: /^Europa Wûn! Do begûn yn Malta 47 fan 47 lannen · 3 novimber Besjoch$/i,
    over: /^Europa Foarby Do begûn yn Nederlân 0 fan 47 lannen · 3 novimber Besjoch$/i,
    asia: 'Aazje Do begûn yn Japan 3 fan 48 lannen · 7 × 7 3 fan 3 libbens oer Fierder spylje',
  },
] as const)('the worlds on Spellen in $language', (text) => {
  const { language } = text

  it('shows no worlds, and then the games only', async () => {
    setLanguage(language)
    render(<GamesPage api={fakeApi([{ games: [summary(1)] }])} loadMap={loadMap} />)
    await screen.findAllByRole('link', { name: /2026/ })
    expect(screen.queryByRole('heading', { name: text.title })).not.toBeInTheDocument()
    expect(dutchLeaks(language)).toEqual([])
  })

  it('shows a world played alone that is going', async () => {
    setLanguage(language)
    render(<GamesPage api={fakeApi([{ games: [] }], [SOLO_GOING])} loadMap={loadMap} />)
    const part = await screen.findByRole('region', { name: text.title })
    expect(within(part).getByRole('link')).toHaveAccessibleName(text.solo)
    expect(dutchLeaks(language)).toEqual([])
  })

  it('shows a shared world', async () => {
    setLanguage(language)
    render(<GamesPage api={fakeApi([{ games: [] }], [SHARED_GOING])} loadMap={loadMap} />)
    const part = await screen.findByRole('region', { name: text.title })
    expect(within(part).getByRole('link')).toHaveAccessibleName(text.shared)
    expect(dutchLeaks(language)).toEqual([])
  })

  it('shows a world in Asia under the name of its map', async () => {
    setLanguage(language)
    render(<GamesPage api={fakeApi([{ games: [] }], [ASIA_GOING])} loadMap={loadMap} />)
    const part = await screen.findByRole('region', { name: text.title })
    expect(within(part).getByRole('link')).toHaveAccessibleName(text.asia)
    expect(dutchLeaks(language)).toEqual([])
  })

  it('shows a world won and one that is over', async () => {
    setLanguage(language)
    render(<GamesPage api={fakeApi([{ games: [] }], [SOLO_WON, SOLO_OVER])} loadMap={loadMap} />)
    const part = await screen.findByRole('region', { name: text.title })
    const [won, over] = within(part).getAllByRole('link')
    expect(won).toHaveAccessibleName(text.won)
    expect(over).toHaveAccessibleName(text.over)
    expect(dutchLeaks(language)).toEqual([])
  })
})

describe.each([
  {
    language: 'en',
    title: 'Games played',
    loading: 'Fetching games…',
    empty: 'You have not played an online game on this device yet.',
    own: 'Your statistics',
    result: 'Anna (cross) won',
    bots: ['Bot 1 (heart)', 'Bot 2 (star) won'],
    draw: 'A draw',
    field: /field of 5 by 5/,
    failed: 'The games cannot be fetched just now. Please try again in a moment.',
    retry: 'Try again',
    more: 'More games',
    month: /Oct/,
  },
  {
    language: 'fy',
    title: 'Spile spultsjes',
    loading: 'Spultsjes ophelje…',
    empty: 'Do hast op dit apparaat noch gjin spultsje online spile.',
    own: 'Dyn statistiken',
    result: 'Anna (krús) hat wûn',
    bots: ['Bot 1 (hert)', 'Bot 2 (stjer) hat wûn'],
    draw: 'Lykspul',
    field: /fjild fan 5 by 5/,
    failed: 'De spultsjes binne no net op te heljen. Besykje it sa noch ris.',
    retry: 'Opnij besykje',
    more: 'Mear spultsjes',
    month: /2026/,
  },
] as const)('the played games in $language', (text) => {
  const { language } = text

  it('says it is fetching, and that there are none', async () => {
    setLanguage(language)
    render(<GamesPage api={fakeApi([{ games: [] }])} />)
    expect(screen.getByRole('heading', { name: text.title })).toBeVisible()
    expect(screen.getByRole('status')).toHaveTextContent(text.loading)
    expect(await screen.findByText(text.empty)).toBeVisible()
    expect(dutchLeaks(language)).toEqual([])
  })

  it('lists the games with the result, the field and the date in the language', async () => {
    setLanguage(language)
    const ownStats = {
      getOwnStats: vi.fn(() =>
        Promise.resolve({ games: 2, won: 1, lost: 0, drawn: 1, unknown: 0, favourite: null }),
      ),
    }
    const games = [
      summary(2, { width: 5, height: 5 }),
      summary(1, { result: { kind: 'draw' }, players: [{ id: 'X' }, { id: 'O', name: 'Bo' }] }),
    ]
    render(<GamesPage api={fakeApi([{ games, next: '1' }, { games: [] }])} ownStats={ownStats} />)
    const [first, second] = await screen.findAllByRole('link', { name: /2026/ })
    expect(first).toHaveTextContent(text.result)
    expect(first).toHaveTextContent(text.field)
    expect(first).toHaveTextContent(text.month)
    expect(second).toHaveTextContent(text.draw)
    expect(await screen.findByRole('region', { name: text.own })).toBeVisible()
    expect(screen.getByRole('button', { name: text.more })).toBeVisible()
    expect(dutchLeaks(language)).toEqual([])
  })

  it('names the bots of a game in the language', async () => {
    setLanguage(language)
    render(<GamesPage api={fakeApi([{ games: [TWO_BOTS] }])} />)
    const [link] = await screen.findAllByRole('link', { name: /2026/ })
    for (const bot of text.bots) expect(link).toHaveTextContent(bot)
    expect(dutchLeaks(language)).toEqual([])
  })

  it('says it cannot fetch the games, with a button to try again', async () => {
    setLanguage(language)
    const api = fakeApi([])
    api.listGames.mockRejectedValueOnce(new Error('offline'))
    render(<GamesPage api={api} />)
    expect(await screen.findByRole('alert')).toHaveTextContent(text.failed)
    expect(screen.getByRole('button', { name: text.retry })).toBeVisible()
    expect(dutchLeaks(language)).toEqual([])
  })
})
