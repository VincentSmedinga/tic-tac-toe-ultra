import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { setLanguage, textFor } from '../i18n/store.ts'
import { dutchLeaks } from '../i18n/testing.ts'
import type { StoredGame } from '../../shared/protocol.ts'
import type { RoomApi } from '../online/api.ts'
import type { GamesApi } from './api.ts'
import { GamePage } from './GamePage.tsx'

const GAME: StoredGame = {
  id: 'abcdefghijklmnop',
  finishedAt: Date.UTC(2026, 9, 18, 12, 30),
  config: { width: 3, height: 3, winLength: 3, players: ['X', 'O'] },
  moves: [
    { player: 'X', x: 0, y: 0 },
    { player: 'O', x: 0, y: 1 },
    { player: 'X', x: 1, y: 0 },
    { player: 'O', x: 1, y: 1 },
    { player: 'X', x: 2, y: 0 },
  ],
  players: [{ id: 'X', name: 'Anna' }, { id: 'O' }],
  result: { kind: 'won', winner: 'X' },
}

/** Anna and Cirkel with two bots on a field of 5 × 5, where a bot has a character. */
const WITH_BOTS: StoredGame = {
  ...GAME,
  config: { width: 5, height: 5, winLength: 4, players: ['cross', 'heart', 'circle', 'star'] },
  moves: [{ player: 'cross', x: 2, y: 2 }],
  players: [
    { id: 'cross', name: 'Anna' },
    { id: 'heart', ai: { level: 'hard', character: 'attacker' } },
    { id: 'circle' },
    { id: 'star', ai: { level: 'easy', character: 'wild' } },
  ],
  result: { kind: 'draw' },
}

/** The classic game, won by a bot: on nine cells a bot has no character. */
const BOT_WINS: StoredGame = {
  ...GAME,
  players: [
    { id: 'X', ai: { level: 'medium', character: 'balanced' } },
    { id: 'O', name: 'Bo' },
  ],
}

/** A battle of a world: Anna, who typed no name there, beats France on 7 × 7. */
const BATTLE: StoredGame = {
  ...GAME,
  id: 'battlebattlebatt',
  config: { width: 7, height: 7, winLength: 5, players: ['cross', 'circle'] },
  moves: [0, 1, 2, 3, 4].flatMap((x) => [
    { player: 'cross', x, y: 0 },
    ...(x < 4 ? [{ player: 'circle', x, y: 6 }] : []),
  ]),
  players: [
    { id: 'cross' },
    { id: 'circle', ai: { level: 'hard', character: 'wild' }, country: 'FRA' },
  ],
  result: { kind: 'won', winner: 'cross' },
  worldId: 'worldworldworldw',
}

function apis(game: StoredGame | null = GAME) {
  const games: GamesApi = {
    listGames: vi.fn(() => Promise.resolve({ games: [] })),
    getGame: vi.fn(() => Promise.resolve(game)),
    listWorlds: vi.fn(() => Promise.resolve([])),
  }
  const rooms: RoomApi = {
    createRoom: vi.fn(() => Promise.resolve('BCDF')),
    roomExists: vi.fn(() => Promise.resolve(true)),
  }
  return { games, rooms }
}

beforeEach(() => {
  window.history.pushState(null, '', `/spel/${GAME.id}`)
})

describe('GamePage', () => {
  it('asks for the game by its id, and shows its replay with the names', async () => {
    const { games, rooms } = apis()
    render(<GamePage id={GAME.id} api={games} rooms={rooms} />)
    expect(screen.getByRole('status')).toHaveTextContent('Spel ophalen')

    expect(await screen.findByRole('region', { name: 'Spel terugkijken' })).toBeVisible()
    expect(games.getGame).toHaveBeenCalledWith(GAME.id)
    expect(screen.getByRole('heading', { name: /Spel van .*2026/ })).toBeVisible()
    expect(screen.getByText('Zet 0 van 5')).toBeVisible()

    await userEvent.setup().click(screen.getByRole('button', { name: 'Naar het einde' }))
    expect(screen.getByRole('status')).toHaveTextContent('Anna (kruis) heeft gewonnen!')
  })

  it('names no players above a game without bots', async () => {
    const { games, rooms } = apis()
    render(<GamePage id={GAME.id} api={games} rooms={rooms} />)
    await screen.findByRole('region', { name: 'Spel terugkijken' })
    expect(screen.queryByRole('list', { name: 'Spelers' })).not.toBeInTheDocument()
  })

  it('names the players of a game with bots, each bot with its level and character', async () => {
    const { games, rooms } = apis(WITH_BOTS)
    render(<GamePage id={WITH_BOTS.id} api={games} rooms={rooms} />)
    const players = await screen.findByRole('list', { name: 'Spelers' })
    expect(
      within(players)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual([
      'Anna (kruis)',
      'Bot 1 (hart) · Moeilijk · Aanvaller',
      'Cirkel',
      'Bot 2 (ster) · Makkelijk · Wildebras',
    ])
  })

  it('gives a bot only its level on nine cells, and its name in the replay', async () => {
    const { games, rooms } = apis(BOT_WINS)
    render(<GamePage id={BOT_WINS.id} api={games} rooms={rooms} />)
    const players = await screen.findByRole('list', { name: 'Spelers' })
    expect(players).toHaveTextContent('Bot (kruis) · Gemiddeld')
    expect(players).not.toHaveTextContent('Gewoon')
    await userEvent.setup().click(screen.getByRole('button', { name: 'Naar het einde' }))
    expect(screen.getByRole('status')).toHaveTextContent('Bot (kruis) heeft gewonnen!')
  })

  describe('of a battle of a world', () => {
    it('calls the bot by its country, with its level and character, in the list of players', async () => {
      const { games, rooms } = apis(BATTLE)
      render(<GamePage id={BATTLE.id} api={games} rooms={rooms} />)
      const players = await screen.findByRole('list', { name: 'Spelers' })
      expect(
        within(players)
          .getAllByRole('listitem')
          .map((item) => item.textContent),
      ).toEqual(['Kruis', 'Frankrijk · Moeilijk · Wildebras'])
      expect(document.body).not.toHaveTextContent(/\bBot\b/)
    })

    it('calls the bot by its country in the replay and the summary', async () => {
      const { games, rooms } = apis({ ...BATTLE, result: { kind: 'won', winner: 'circle' } })
      const lost = BATTLE.moves.map((move) => ({
        ...move,
        player: move.player === 'cross' ? 'circle' : 'cross',
      }))
      vi.mocked(games.getGame).mockResolvedValue({
        ...BATTLE,
        config: { ...BATTLE.config, players: ['circle', 'cross'] },
        moves: lost,
        result: { kind: 'won', winner: 'circle' },
      })
      render(<GamePage id={BATTLE.id} api={games} rooms={rooms} />)
      const user = userEvent.setup()
      await user.click(await screen.findByRole('button', { name: 'Naar het einde' }))
      expect(screen.getByRole('status')).toHaveTextContent('Frankrijk (cirkel) heeft gewonnen!')
      const summary = await screen.findByRole('region', { name: 'Samenvatting' })
      expect(summary).toHaveTextContent('Frankrijk (cirkel)')
      expect(document.body).not.toHaveTextContent(/\bBot\b/)
    })

    it('links to its world with "Naar de wereld"', async () => {
      const { games, rooms } = apis(BATTLE)
      render(<GamePage id={BATTLE.id} api={games} rooms={rooms} />)
      expect(await screen.findByRole('link', { name: 'Naar de wereld' })).toHaveAttribute(
        'href',
        `/wereld/${BATTLE.worldId ?? ''}`,
      )
    })

    it('has no such link on the page of any other game', async () => {
      const { games, rooms } = apis(WITH_BOTS)
      render(<GamePage id={WITH_BOTS.id} api={games} rooms={rooms} />)
      await screen.findByRole('list', { name: 'Spelers' })
      expect(screen.queryByRole('link', { name: 'Naar de wereld' })).not.toBeInTheDocument()
    })
  })

  it('sums the game up, without sending or storing anything about it', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch')
    const { games, rooms } = apis()
    render(<GamePage id={GAME.id} api={games} rooms={rooms} />)

    // The old players X and O are the cross and the circle, and Anna sat in the cross's seat.
    expect(await screen.findByRole('heading', { name: 'Samenvatting' })).toBeVisible()
    expect(screen.getByRole('article', { name: 'Anna (kruis)' })).toBeVisible()
    expect(screen.getByRole('article', { name: 'Cirkel' })).toBeVisible()
    // Only the game itself was asked for: the ranks are worked out here, from its moves.
    expect(games.getGame).toHaveBeenCalledTimes(1)
    expect(games.listGames).not.toHaveBeenCalled()
    expect(fetch).not.toHaveBeenCalled()
    fetch.mockRestore()
  })

  it('says so when there is no such game', async () => {
    const { games, rooms } = apis(null)
    render(<GamePage id="zzzzzzzzzzzzzzzz" api={games} rooms={rooms} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('bestaat niet')
    expect(screen.queryByRole('region', { name: 'Spel terugkijken' })).not.toBeInTheDocument()
  })

  it('says so when the game cannot be fetched, and tries again on request', async () => {
    const { games, rooms } = apis()
    vi.mocked(games.getGame).mockRejectedValueOnce(new Error('offline'))
    render(<GamePage id={GAME.id} api={games} rooms={rooms} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('niet op te halen')

    await userEvent.setup().click(screen.getByRole('button', { name: 'Opnieuw proberen' }))
    expect(await screen.findByRole('region', { name: 'Spel terugkijken' })).toBeVisible()
  })

  it('gives the link to the game, to copy', async () => {
    const { games, rooms } = apis()
    render(<GamePage id={GAME.id} api={games} rooms={rooms} />)
    expect(await screen.findByText(`${window.location.origin}/spel/${GAME.id}`)).toBeVisible()
    expect(screen.getByRole('button', { name: 'Kopieer link' })).toBeVisible()
  })

  describe('playing again', () => {
    it('makes a new room and goes there', async () => {
      const { games, rooms } = apis()
      render(<GamePage id={GAME.id} api={games} rooms={rooms} />)
      await userEvent.setup().click(await screen.findByRole('button', { name: 'Speel opnieuw' }))
      expect(rooms.createRoom).toHaveBeenCalledOnce()
      expect(window.location.pathname).toBe('/kamer/BCDF')
    })

    it('makes it on the same field as the game that was played', async () => {
      const big: StoredGame = {
        ...GAME,
        config: { width: 7, height: 5, winLength: 5, players: ['cross', 'circle'] },
        moves: [],
      }
      const { games, rooms } = apis(big)
      render(<GamePage id={GAME.id} api={games} rooms={rooms} />)
      await userEvent.setup().click(await screen.findByRole('button', { name: 'Speel opnieuw' }))
      expect(rooms.createRoom).toHaveBeenCalledWith({ width: 7, height: 5, winLength: 5 })
    })

    it('keeps bom en gum', async () => {
      const { games, rooms } = apis(WITH_TOOLS)
      render(<GamePage id={GAME.id} api={games} rooms={rooms} />)
      await userEvent.setup().click(await screen.findByRole('button', { name: 'Speel opnieuw' }))
      expect(rooms.createRoom).toHaveBeenCalledWith({
        width: 7,
        height: 7,
        winLength: 5,
        tools: true,
      })
    })

    it('makes it on the same outline too', async () => {
      const field = { width: 9, height: 9, winLength: 5, outline: 'plus' as const }
      const onPlus: StoredGame = {
        ...GAME,
        config: { ...field, players: ['cross', 'circle'] },
        moves: [],
      }
      const { games, rooms } = apis(onPlus)
      render(<GamePage id={GAME.id} api={games} rooms={rooms} />)
      await userEvent.setup().click(await screen.findByRole('button', { name: 'Speel opnieuw' }))
      expect(rooms.createRoom).toHaveBeenCalledWith(field)
    })

    it('says so when no room can be made, and stays', async () => {
      const { games, rooms } = apis()
      vi.mocked(rooms.createRoom).mockRejectedValueOnce(new Error('offline'))
      render(<GamePage id={GAME.id} api={games} rooms={rooms} />)
      await userEvent.setup().click(await screen.findByRole('button', { name: 'Speel opnieuw' }))
      expect(await screen.findByRole('alert')).toHaveTextContent('kamer lukt nu niet')
      expect(window.location.pathname).toBe(`/spel/${GAME.id}`)
    })
  })
})

describe.each([
  {
    language: 'en',
    loading: 'Fetching the game…',
    title: /Game of .*2026/,
    replay: 'Watching a game again',
    won: 'Anna (cross) has won!',
    again: 'Play again',
    share: 'Show this game to someone else with this link:',
    copy: 'Copy link',
    missing: /does not exist/,
    failed: /cannot be fetched/,
    players: 'Players',
    bots: ['Bot 1 (heart) · Hard · Attacker', 'Bot 2 (star) · Easy · Daredevil'],
    country: 'France · Hard · Daredevil',
    toWorld: 'To the world',
  },
  {
    language: 'fy',
    loading: 'Spultsje ophelje…',
    title: /Spultsje fan .*2026/,
    replay: 'Spultsje werom sjen',
    won: 'Anna (krús) hat wûn!',
    again: 'Spylje opnij',
    share: 'Lit dit spultsje oan immen oars sjen mei dizze link:',
    copy: 'Kopiearje link',
    missing: /bestiet net/,
    failed: /net op te heljen/,
    players: 'Spilers',
    bots: ['Bot 1 (hert) · Dreech · Oanfaller', 'Bot 2 (stjer) · Maklik · Wyldebras'],
    country: 'Frankryk · Dreech · Wyldebras',
    toWorld: 'Nei de wrâld',
  },
] as const)('the page of a game in $language', (text) => {
  const { language } = text

  it('shows the replay, the buttons and the link in the language', async () => {
    setLanguage(language)
    const { games, rooms } = apis()
    render(<GamePage id={GAME.id} api={games} rooms={rooms} />)
    expect(screen.getByRole('status')).toHaveTextContent(text.loading)
    expect(await screen.findByRole('region', { name: text.replay })).toBeVisible()
    expect(screen.getByRole('heading', { name: text.title })).toBeVisible()
    expect(screen.getByRole('button', { name: text.again })).toBeVisible()
    expect(screen.getByText(text.share)).toBeVisible()
    expect(screen.getByRole('button', { name: text.copy })).toBeVisible()
    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: language === 'en' ? 'To the end' : 'Nei it ein' }))
    expect(screen.getByRole('status')).toHaveTextContent(text.won)
    expect(dutchLeaks(language)).toEqual([])
  })

  it('names the players of a game with bots in the language', async () => {
    setLanguage(language)
    const { games, rooms } = apis(WITH_BOTS)
    render(<GamePage id={WITH_BOTS.id} api={games} rooms={rooms} />)
    const players = await screen.findByRole('list', { name: text.players })
    for (const bot of text.bots) expect(players).toHaveTextContent(bot)
    expect(dutchLeaks(language)).toEqual([])
  })

  it('names the country of a battle of a world, and links to the world, in the language', async () => {
    setLanguage(language)
    const { games, rooms } = apis(BATTLE)
    render(<GamePage id={BATTLE.id} api={games} rooms={rooms} />)
    expect(await screen.findByRole('list', { name: text.players })).toHaveTextContent(text.country)
    expect(screen.getByRole('link', { name: text.toWorld })).toBeVisible()
    expect(dutchLeaks(language)).toEqual([])
  })

  it('says so when there is no such game, or it cannot be fetched', async () => {
    setLanguage(language)
    const { games, rooms } = apis(null)
    const { unmount } = render(<GamePage id="zzzzzzzzzzzzzzzz" api={games} rooms={rooms} />)
    expect(await screen.findByRole('alert')).toHaveTextContent(text.missing)
    expect(dutchLeaks(language)).toEqual([])
    unmount()

    vi.mocked(games.getGame).mockRejectedValueOnce(new Error('offline'))
    render(<GamePage id={GAME.id} api={games} rooms={rooms} />)
    expect(await screen.findByRole('alert')).toHaveTextContent(text.failed)
    expect(dutchLeaks(language)).toEqual([])
  })
})

describe('the page of a game on a field with an outline', () => {
  const onPlus: StoredGame = {
    ...GAME,
    config: { width: 9, height: 9, winLength: 5, outline: 'plus', players: ['cross', 'circle'] },
    moves: [{ player: 'cross', x: 4, y: 4 }],
    players: [{ id: 'cross' }, { id: 'circle' }],
    result: { kind: 'draw' },
  }

  it.each([
    ['nl', 'Plus, vijf op een rij', /^Rij /],
    ['en', 'Plus, five in a row', /^Row /],
    ['fy', 'Plus, fiif op in rige', /^Rige /],
  ] as const)('names the field and replays it in its form (%s)', async (language, name, cells) => {
    setLanguage(language)
    const { games, rooms } = apis(onPlus)
    render(<GamePage id={onPlus.id} api={games} rooms={rooms} />)
    expect(await screen.findByText(name)).toBeVisible()
    expect(screen.getAllByRole('button', { name: cells })).toHaveLength(45)
    if (language !== 'nl') expect(dutchLeaks(language)).toEqual([])
  })
})

/** A battle of a world with squires: Anna and Germany beat France and Poland along the top. */
const TEAM_BATTLE: StoredGame = {
  ...BATTLE,
  id: 'teamteamteamteam',
  config: { ...BATTLE.config, helpers: ['cross', 'circle'] },
  moves: [0, 1, 2, 3, 4].flatMap((x) => {
    const helper = x % 2 === 1 ? { helper: true as const } : {}
    return [
      { player: 'cross', x, y: 0, ...helper },
      ...(x < 4 ? [{ player: 'circle', x, y: 6, ...helper }] : []),
    ]
  }),
  players: [
    { id: 'cross', helper: { country: 'DEU', ai: { level: 'medium', character: 'defender' } } },
    {
      id: 'circle',
      ai: { level: 'hard', character: 'wild' },
      country: 'FRA',
      helper: { country: 'POL', ai: { level: 'easy', character: 'balanced' } },
    },
  ],
}

describe.each([
  ['nl', 'Kruis + Duitsland', 'Frankrijk + Polen'],
  ['en', 'Cross + Germany', 'France + Poland'],
  ['fy', 'Krús + Dútslân', 'Frankryk + Poalen'],
] as const)('the page of a battle with squires in %s', (language, mine, theirs) => {
  beforeEach(() => {
    setLanguage(language)
  })

  it('shows the two sides with how each country plays, in place of the list of players', async () => {
    const { games, rooms } = apis(TEAM_BATTLE)
    render(<GamePage id={TEAM_BATTLE.id} api={games} rooms={rooms} />)
    const france = await screen.findByRole('group', { name: theirs })
    expect(screen.getByRole('group', { name: mine })).toBeVisible()
    const t = textFor(language)
    expect(france).toHaveTextContent(
      `${t('computer.level.hard')} · ${t('computer.character.wild')}`,
    )
    expect(france).toHaveTextContent(
      `${t('computer.level.easy')} · ${t('computer.character.balanced')}`,
    )
    expect(screen.queryByRole('list', { name: /Spelers|Players|Spilers/ })).toBeNull()
    expect(dutchLeaks(language)).toEqual([])
  })

  it('ranks the moves here, from the game alone: nothing about ranks is sent or stored', async () => {
    const fetch = vi.spyOn(globalThis, 'fetch')
    const { games, rooms } = apis(TEAM_BATTLE)
    render(<GamePage id={TEAM_BATTLE.id} api={games} rooms={rooms} />)
    // The summary has a block per side, worked out from the moves.
    const title = textFor(language)('summary.title')
    expect(await screen.findByRole('heading', { name: title })).toBeVisible()
    expect(screen.getAllByRole('article')).toHaveLength(2)
    expect(games.getGame).toHaveBeenCalledTimes(1)
    expect(games.listGames).not.toHaveBeenCalled()
    expect(fetch).not.toHaveBeenCalled()
    fetch.mockRestore()
  })
})

/** Anna and Cirkel on 7 × 7 with the eraser and the bomb: Anna wins the top row after a tool turn. */
const WITH_TOOLS: StoredGame = {
  ...GAME,
  config: { width: 7, height: 7, winLength: 5, players: ['cross', 'circle'], tools: true },
  moves: [
    { player: 'cross', x: 0, y: 0 },
    { player: 'circle', x: 0, y: 2 },
    { player: 'cross', x: 0, y: 2, kind: 'erase' },
    ...[0, 1, 2, 3].flatMap((x) => [
      { player: 'circle', x, y: 4 },
      { player: 'cross', x: x + 1, y: 0 },
    ]),
  ],
  players: [{ id: 'cross', name: 'Anna' }, { id: 'circle' }],
  result: { kind: 'won', winner: 'cross' },
}

describe('the page of a game with bom en gum', () => {
  it.each([
    [
      'nl',
      '7 × 7, vijf op een rij · met bom en gum',
      '11 beurten',
      'Bij een spel met bom en gum worden de zetten niet beoordeeld.',
    ],
    [
      'en',
      '7 × 7, five in a row · with bomb and eraser',
      '11 turns',
      'In a game with bomb and eraser the moves are not judged.',
    ],
    [
      'fy',
      '7 × 7, fiif op in rige · mei bom en gom',
      '11 beurten',
      'By in spultsje mei bom en gom wurde de sets net beoardiele.',
    ],
  ] as const)(
    'says so, counts turns and judges nothing, in %s',
    async (language, field, turns, unjudged) => {
      setLanguage(language)
      const { games, rooms } = apis(WITH_TOOLS)
      render(<GamePage id={WITH_TOOLS.id} api={games} rooms={rooms} />)
      expect(await screen.findByText(field)).toBeVisible()
      expect(screen.getByText(turns)).toBeVisible()
      expect(screen.getByText(unjudged)).toBeVisible()
      expect(document.querySelector('.replay-ranks, .summary')).toBeNull()
      expect(dutchLeaks(language)).toEqual([])
    },
  )

  it('says nothing of the sort of a game without tools', async () => {
    setLanguage('nl')
    const { games, rooms } = apis()
    render(<GamePage id={GAME.id} api={games} rooms={rooms} />)
    await screen.findByRole('region', { name: 'Spel terugkijken' })
    expect(screen.queryByText(/met bom en gum|beurt|beoordeeld\./)).not.toBeInTheDocument()
  })
})
