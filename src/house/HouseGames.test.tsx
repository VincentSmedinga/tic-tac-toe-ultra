import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { HouseState } from '../../shared/house-protocol.ts'
import type { GameSummary } from '../../shared/protocol.ts'
import type { ShapeId } from '../../shared/shapes.ts'
import type { WorldView } from '../../shared/world-protocol.ts'
import { setLanguage } from '../i18n/store.ts'
import { dutchLeaks } from '../i18n/testing.ts'
import { HouseView } from './HousePage.tsx'

/** Anna (you) is free; Bas and Cor play a game in room BCDF, which Dirk watches. */
function house(status: 'free' | 'playing' = 'free'): HouseState {
  return {
    type: 'state',
    code: '123456',
    you: 'a',
    members: [
      { id: 'a', name: 'Anna', shape: 'heart', status },
      { id: 'b', name: 'Bas', shape: 'cross', status: 'playing' },
      { id: 'c', name: 'Cor', shape: 'circle', status: 'playing' },
      { id: 'd', name: 'Dirk', shape: 'moon', status: 'watching' },
    ],
    games: [
      {
        room: 'BCDF',
        field: { width: 7, height: 7, winLength: 5 },
        players: ['b', 'c'],
        guests: ['d'],
      },
    ],
    played: 1,
  }
}

const PLAYED: GameSummary[] = [
  {
    id: 'playedplayedplay',
    finishedAt: Date.UTC(2026, 11, 9, 19, 30),
    players: [
      { id: 'cross', name: 'Bas' },
      { id: 'circle', name: 'Cor' },
    ],
    result: { kind: 'won', winner: 'circle' },
    width: 3,
    height: 3,
    moves: 7,
  },
]

afterEach(() => {
  window.history.pushState(null, '', '/')
})

const FIELD = { width: 7, height: 7, winLength: 5 }

/** Three worlds started in the house: Bas and Cor's is going, Anna's and Bas's won, one over. */
const WORLDS: NonNullable<HouseState['worlds']> = [
  {
    id: 'goinggoinggoing1',
    map: 'asia',
    field: FIELD,
    players: [
      { name: 'Bas', shape: 'cross' },
      { name: 'Cor', shape: 'circle' },
    ],
  },
  {
    id: 'wonwonwonwonwon1',
    map: 'europe',
    field: FIELD,
    players: [
      { name: 'Anna', shape: 'heart' },
      { name: 'Bas', shape: 'cross' },
    ],
  },
  {
    id: 'overoveroverove1',
    map: 'europe',
    field: { width: 9, height: 9, winLength: 5 },
    players: [
      { name: 'Anna', shape: 'heart' },
      { name: 'Cor', shape: 'circle' },
    ],
  },
]

/** How a world goes, as `GET /api/worlds/:id` answers. */
function view(
  id: string,
  players: [string, ShapeId][],
  end: { winner: string | null } | null,
): WorldView {
  return {
    id,
    map: 'europe',
    squires: [],
    field: FIELD,
    players: players.map(([name, shape], index) => ({
      id: String(index + 1),
      name,
      shape,
      country: index === 0 ? 'NLD' : 'BEL',
      lives: 3,
    })),
    owners: {},
    battles: [],
    fights: [],
    startedAt: Date.UTC(2026, 11, 9),
    endedAt: end === null ? null : Date.UTC(2026, 11, 10),
    winner: end?.winner ?? null,
  }
}

const VIEWS: Record<string, WorldView | 'failed'> = {
  goinggoinggoing1: view(
    'goinggoinggoing1',
    [
      ['Bas', 'cross'],
      ['Cor', 'circle'],
    ],
    null,
  ),
  wonwonwonwonwon1: view(
    'wonwonwonwonwon1',
    [
      ['Anna', 'heart'],
      ['Bas', 'cross'],
    ],
    { winner: '2' },
  ),
  overoveroverove1: 'failed',
}

describe('the games of a house', () => {
  it('lists the games being played, with who plays, the field and who watches', () => {
    render(<HouseView state={house()} send={vi.fn()} played={PLAYED} />)
    const playing = screen.getByRole('list', { name: 'Nu bezig' })
    const [game] = within(playing).getAllByRole('listitem')
    expect(game).toHaveTextContent('Bas')
    expect(game).toHaveTextContent('Cor')
    expect(game).toHaveTextContent('7 × 7, vijf op een rij · 1 kijkt mee')
  })

  it('names the bots of a game after its people, as a played game does', async () => {
    const state = house()
    const withBots: HouseState = {
      ...state,
      games: (state.games ?? []).map((game) => ({ ...game, bots: ['square', 'diamond'] })),
    }
    render(<HouseView state={withBots} send={vi.fn()} played={[]} />)
    const [game] = within(screen.getByRole('list', { name: 'Nu bezig' })).getAllByRole('listitem')
    expect(game).toHaveTextContent(/^BasCorBot 1Bot 2/)
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: 'Kijk mee met Bas, Cor, Bot 1 en Bot 2' }))
    expect(window.location.pathname).toBe('/kamer/BCDF')
  })

  it('goes to the room of a game to watch it', async () => {
    render(<HouseView state={house()} send={vi.fn()} played={[]} />)
    await userEvent.setup().click(screen.getByRole('button', { name: 'Kijk mee met Bas en Cor' }))
    expect(window.location.pathname).toBe('/kamer/BCDF')
  })

  it('offers no "Kijk mee" to somebody who plays', () => {
    render(<HouseView state={house('playing')} send={vi.fn()} played={[]} />)
    expect(screen.queryByRole('button', { name: /Kijk mee/ })).toBeNull()
  })

  it('lists the played games with who won, each a link to watch it again', () => {
    render(<HouseView state={house()} send={vi.fn()} played={PLAYED} />)
    const played = screen.getByRole('list', { name: 'Gespeeld' })
    const link = within(played).getByRole('link')
    expect(link).toHaveAttribute('href', '/spel/playedplayedplay')
    expect(link).toHaveTextContent(/Cor \(cirkel\) heeft gewonnen/)
  })

  it('lists the worlds of the house as "Wereld", with who plays, how it goes and a link', () => {
    render(
      <HouseView
        state={{ ...house(), worlds: WORLDS }}
        send={vi.fn()}
        played={[]}
        worlds={VIEWS}
      />,
    )
    const worlds = within(screen.getByRole('list', { name: 'Werelden' })).getAllByRole('listitem')
    expect(worlds.map((item) => item.querySelector('.game-when')?.textContent)).toEqual([
      'Wereld · Azië · 7 × 7, vijf op een rij · Bezig',
      'Wereld · Europa · 7 × 7, vijf op een rij · Bas heeft gewonnen',
      // A world that could not be asked shows no more than the house knows.
      'Wereld · Europa · 9 × 9, vijf op een rij',
    ])
    expect(worlds[0]).toHaveTextContent('Bas')
    expect(worlds[0]).toHaveTextContent('Cor')
    const link = screen.getByRole('link', { name: 'Bekijk de wereld van Bas en Cor' })
    expect(link).toHaveAttribute('href', '/wereld/goinggoinggoing1')
    // Somebody who plays can look at a world too.
    expect(link).toHaveTextContent('Bekijk')
  })

  it('says a world is over when nobody won it, and shows a world before it is asked', () => {
    const over = view(
      'overoveroverove1',
      [
        ['Anna', 'heart'],
        ['Cor', 'circle'],
      ],
      { winner: null },
    )
    render(
      <HouseView
        state={{ ...house(), games: [], played: 0, worlds: WORLDS }}
        send={vi.fn()}
        played={[]}
        worlds={{ overoveroverove1: over }}
      />,
    )
    // The worlds are enough for "Spellen in het huis".
    expect(screen.getByRole('heading', { name: 'Spellen in het huis' })).toBeVisible()
    const worlds = within(screen.getByRole('list', { name: 'Werelden' })).getAllByRole('listitem')
    expect(worlds[0]?.querySelector('.game-when')).toHaveTextContent(
      /^Wereld · Azië · 7 × 7, vijf op een rij$/,
    )
    expect(worlds[2]).toHaveTextContent('Wereld · Europa · 9 × 9, vijf op een rij · Voorbij')
  })

  it('numbers a name in a world that somebody before in the house has', () => {
    const worlds: NonNullable<HouseState['worlds']> = [
      {
        id: 'annasworldannas1',
        map: 'europe',
        field: FIELD,
        players: [
          { name: 'Anna', shape: 'heart' },
          { name: 'Anna', number: 2, shape: 'star' },
        ],
      },
    ]
    const won = view(
      'annasworldannas1',
      [
        ['Anna', 'heart'],
        ['Anna', 'star'],
      ],
      { winner: '2' },
    )
    render(
      <HouseView
        state={{ ...house(), worlds }}
        send={vi.fn()}
        played={[]}
        worlds={{ annasworldannas1: won }}
      />,
    )
    const row = within(screen.getByRole('list', { name: 'Werelden' })).getByRole('listitem')
    // The winner too, as the house calls them.
    expect(row).toHaveTextContent('Anna (2) heeft gewonnen')
    expect(row.querySelector('.game-players')).toHaveTextContent('AnnaAnna (2)')
    expect(
      screen.getByRole('link', { name: 'Bekijk de wereld van Anna en Anna (2)' }),
    ).toBeVisible()
  })

  it('shows nothing while the house has no games', () => {
    const state = { ...house(), games: [], played: 0 }
    render(<HouseView state={state} send={vi.fn()} played={[]} />)
    expect(screen.queryByRole('heading', { name: 'Spellen in het huis' })).toBeNull()
  })

  it('says so when the played games could not be fetched', () => {
    render(<HouseView state={house()} send={vi.fn()} played={null} playedFailed />)
    expect(screen.getByRole('alert')).toHaveTextContent(
      'De gespeelde spellen zijn nu niet op te halen.',
    )
  })
})

describe.each([
  {
    language: 'en',
    title: 'Games in the house',
    playing: 'Being played',
    played: 'Played',
    field: '7 × 7, five in a row · 1 watching',
    watch: 'Watch Bas and Cor',
    won: /Cor \(circle\) won/,
    worlds: 'Worlds',
    worldRows: [
      'World · Asia · 7 × 7, five in a row · Going on',
      'World · Europe · 7 × 7, five in a row · Bas won',
      'World · Europe · 9 × 9, five in a row',
    ],
    view: 'See the world of Bas and Cor',
  },
  {
    language: 'fy',
    title: 'Spultsjes yn it hûs',
    playing: 'No dwaande',
    played: 'Spile',
    field: '7 × 7, fiif op in rige · 1 sjocht mei',
    watch: 'Sjoch mei by Bas en Cor',
    won: /Cor \(.+\) hat wûn/,
    worlds: 'Wrâlden',
    worldRows: [
      'Wrâld · Aazje · 7 × 7, fiif op in rige · Dwaande',
      'Wrâld · Europa · 7 × 7, fiif op in rige · Bas hat wûn',
      'Wrâld · Europa · 9 × 9, fiif op in rige',
    ],
    view: 'Besjoch de wrâld fan Bas en Cor',
  },
] as const)(
  'the games of a house in $language',
  ({ language, title, playing, played, field, watch, won, worlds, worldRows, view: viewLabel }) => {
    afterEach(() => {
      setLanguage('nl')
    })

    it('lists the games being played and the played ones in the language', () => {
      setLanguage(language)
      render(<HouseView state={house()} send={vi.fn()} played={PLAYED} />)
      expect(screen.getByRole('heading', { name: title })).toBeVisible()
      expect(
        within(screen.getByRole('list', { name: playing })).getByRole('listitem'),
      ).toHaveTextContent(field)
      expect(screen.getByRole('button', { name: watch })).toBeVisible()
      expect(
        within(screen.getByRole('list', { name: played })).getByRole('link'),
      ).toHaveTextContent(won)
      expect(dutchLeaks(language)).toEqual([])
    })

    it('lists the worlds of the house in the language', () => {
      setLanguage(language)
      render(
        <HouseView
          state={{ ...house(), worlds: WORLDS }}
          send={vi.fn()}
          played={[]}
          worlds={VIEWS}
        />,
      )
      const rows = within(screen.getByRole('list', { name: worlds })).getAllByRole('listitem')
      expect(rows.map((item) => item.querySelector('.game-when')?.textContent)).toEqual(worldRows)
      expect(screen.getByRole('link', { name: viewLabel })).toBeVisible()
      expect(dutchLeaks(language)).toEqual([])
    })
  },
)
