import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { setLanguage } from '../i18n/store.ts'
import { dutchLeaks } from '../i18n/testing.ts'
import type { GameSummary, GamesPage as Page } from '../../shared/protocol.ts'
import { getToken } from '../online/identity.ts'
import type { GamesApi } from './api.ts'
import { GamesPage } from './GamesPage.tsx'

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

function fakeApi(pages: Page[]): GamesApi & { listGames: ReturnType<typeof vi.fn> } {
  const listGames = vi.fn((_token: string, before?: string) => {
    const index = before === undefined ? 0 : Number(before)
    return Promise.resolve(pages[index] ?? { games: [] })
  })
  return { listGames, getGame: vi.fn(() => Promise.resolve(null)) }
}

beforeEach(() => {
  window.history.pushState(null, '', '/spellen')
})

afterEach(() => {
  window.localStorage.clear()
})

describe('GamesPage', () => {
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
