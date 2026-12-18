import { describe, expect, it } from 'vitest'
import { replayGame } from './game/index.ts'
import type { Stats, StoredGame } from './protocol.ts'
import { statsSchema } from './protocol.ts'
import { WEEKS, computeOwnStats, computeStats } from './stats.ts'

// Dutch time is two hours ahead of UTC until the clocks change on 25 October 2026.
const at = (day: number, hour: number, minute = 0): number =>
  Date.UTC(2026, 9, day, hour - 2, minute)
const NOW = at(18, 12) // Sunday 18 October 2026, noon

type Cells = readonly (readonly [number, number])[]

/** A finished game: the players move in turn through `cells`, and the engine says how it ended. */
function game(
  id: string,
  players: readonly string[],
  cells: Cells,
  finishedAt: number,
  extra: {
    startedAfter?: number
    width?: number
    height?: number
    winLength?: number
    outline?: 'pyramid'
    /** The players that are bots. */
    bots?: readonly string[]
  } = {},
): StoredGame {
  const config = {
    width: extra.width ?? 3,
    height: extra.height ?? 3,
    winLength: extra.winLength ?? 3,
    players: [...players],
    ...(extra.outline === undefined ? {} : { outline: extra.outline }),
  }
  const moves = cells.map(([x, y], index) => ({
    player: players[index % players.length] ?? '',
    x,
    y,
  }))
  const replayed = replayGame(config, moves)
  if (!replayed.ok) throw new Error(`the made-up game ${id} is not legal`)
  const { status } = replayed.state
  return {
    id: id.padEnd(16, '-'),
    finishedAt,
    ...(extra.startedAfter === undefined ? {} : { startedAt: finishedAt - extra.startedAfter }),
    config,
    moves,
    players: players.map((player) =>
      extra.bots?.includes(player)
        ? { id: player, ai: { level: 'hard', character: 'wild' } }
        : { id: player },
    ),
    result: status.kind === 'won' ? { kind: 'won', winner: status.winner } : { kind: 'draw' },
  }
}

// X wins the top row in five moves; the players X and O are the cross and the circle.
const TOP_ROW = game(
  'top-row',
  ['X', 'O'],
  [
    [0, 0],
    [0, 1],
    [1, 0],
    [1, 1],
    [2, 0],
  ],
  at(18, 10),
  { startedAfter: 60_000 },
)
// Nine moves, nobody wins; no start time was kept. Stored before a game ended once nobody could win,
// so it was played on to a full field: it must still be read back as the draw it is.
const DRAW = game(
  'draw',
  ['heart', 'star'],
  [
    [0, 0],
    [1, 0],
    [2, 0],
    [0, 1],
    [1, 1],
    [0, 2],
    [2, 1],
    [2, 2],
    [1, 2],
  ],
  at(17, 21, 30),
)
// The circle wins the diagonal. It ended at half past midnight on Monday, Dutch time (Sunday in UTC).
const DIAGONAL = game(
  'diagonal',
  ['cross', 'circle'],
  [
    [1, 0],
    [0, 0],
    [2, 0],
    [1, 1],
    [0, 1],
    [2, 2],
  ],
  at(12, 0, 30),
)
// Three in a row on a field of 5 × 5.
const BIG = game(
  'big',
  ['heart', 'star'],
  [
    [2, 2],
    [0, 0],
    [3, 2],
    [0, 1],
    [4, 2],
  ],
  at(18, 11),
  { width: 5, height: 5, startedAfter: 40_000 },
)
const GAMES = [TOP_ROW, DRAW, DIAGONAL, BIG]
// A draw that ended after seven moves, with two cells still empty, as a game ends now.
const EARLY_DRAW = game(
  'early-draw',
  ['cross', 'circle'],
  [
    [0, 0],
    [1, 0],
    [2, 0],
    [0, 1],
    [2, 1],
    [2, 2],
    [1, 2],
  ],
  at(17, 9),
)

describe('statistics', () => {
  it('keep an outline apart from the rectangle of the same size', () => {
    // Five along the bottom row, which both fields have.
    const bottom = [0, 1, 2, 3].flatMap((x) => [[x, 6] as const, [x + 4, 5] as const])
    const cells: Cells = [...bottom, [4, 6]]
    const size = { width: 13, height: 7, winLength: 5 }
    const onPyramid = game('pyramid', ['cross', 'circle'], cells, at(17, 9), {
      ...size,
      outline: 'pyramid',
    })
    const onRectangle = game('rectangle', ['cross', 'circle'], cells, at(17, 10), size)
    const stats = statsSchema.parse(computeStats([onPyramid, onRectangle], NOW))
    expect(stats.kinds.map(({ outline, games }) => [outline, games])).toEqual([
      [undefined, 1],
      ['pyramid', 1],
    ])
    for (const kind of stats.kinds) {
      expect(kind.firstMoves[6 * 13]).toBe(1)
      expect(kind.winningCells.reduce((sum, count) => sum + count, 0)).toBe(5)
    }
    expect(stats.fun.longestGame).toEqual({
      moves: 9,
      width: 13,
      height: 7,
      outline: 'pyramid',
    })
  })

  it('count a draw that ended with cells left like any other', () => {
    const stats = computeStats([EARLY_DRAW], NOW)
    expect(stats).toMatchObject({ games: 1, won: 0, drawn: 1 })
    expect(stats.moves).toMatchObject({ shortest: 7, longest: 7 })
  })

  it('are valid for what the schema allows', () => {
    expect(statsSchema.safeParse(computeStats(GAMES, NOW)).success).toBe(true)
    expect(statsSchema.safeParse(computeStats([], NOW)).success).toBe(true)
  })

  it('count nothing when there are no games', () => {
    const stats = computeStats([], NOW)
    expect(stats).toMatchObject({ games: 0, won: 0, drawn: 0, duration: null, moves: null })
    expect(stats.weeks).toHaveLength(WEEKS)
    expect(stats.kinds).toEqual([])
    expect(stats.fun).toEqual({
      fastestWin: null,
      longestGame: null,
      longestRun: null,
      favouritePair: null,
    })
  })

  it('count the games, how many were won and how many drawn', () => {
    expect(computeStats(GAMES, NOW)).toMatchObject({ games: 4, won: 3, drawn: 1 })
  })

  it('count the games per week, the last twelve, in Dutch time', () => {
    const { weeks } = computeStats(GAMES, NOW)
    expect(weeks[0]?.start).toBe('2026-07-27')
    expect(weeks.at(-1)).toEqual({ start: '2026-10-12', won: 3, drawn: 1 })
    expect(weeks.slice(0, -1).every(({ won, drawn }) => won + drawn === 0)).toBe(true)
  })

  it('leave out games older than the weeks they show, but still count them', () => {
    const old = game(
      'old',
      ['cross', 'circle'],
      [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
        [0, 2],
      ],
      at(1, 12) - 200 * 86_400_000,
    )
    const stats = computeStats([old], NOW)
    expect(stats.games).toBe(1)
    expect(stats.weeks.every(({ won, drawn }) => won + drawn === 0)).toBe(true)
  })

  it('work out how long games take from the games that have a start time only', () => {
    expect(computeStats(GAMES, NOW).duration).toEqual({
      games: 2,
      average: 50_000,
      median: 50_000,
      shortest: 40_000,
      longest: 60_000,
    })
  })

  it('ignore a start time that comes after the end', () => {
    const wrong = { ...TOP_ROW, startedAt: TOP_ROW.finishedAt + 1 }
    expect(computeStats([wrong], NOW).duration).toBeNull()
  })

  it('work out how many moves games take', () => {
    expect(computeStats(GAMES, NOW).moves).toEqual({
      games: 4,
      average: 6.25,
      median: 5.5,
      shortest: 5,
      longest: 9,
    })
  })

  it('count how often each shape played, won and drew, reading X and O as cross and circle', () => {
    expect(computeStats(GAMES, NOW).shapes).toEqual([
      { shape: 'circle', games: 2, won: 1, drawn: 0 },
      { shape: 'cross', games: 2, won: 1, drawn: 0 },
      { shape: 'heart', games: 2, won: 1, drawn: 1 },
      { shape: 'star', games: 2, won: 0, drawn: 1 },
    ])
  })

  it('say whether starting wins', () => {
    expect(computeStats(GAMES, NOW).starter).toEqual({ won: 2, lost: 1, drawn: 1 })
  })

  it('keep the numbers of each kind of game, with where it starts and where it is won', () => {
    const { kinds } = computeStats(GAMES, NOW)
    expect(kinds).toHaveLength(2)
    expect(kinds[0]).toMatchObject({
      width: 3,
      height: 3,
      winLength: 3,
      players: 2,
      games: 3,
      won: 2,
      drawn: 1,
      starter: { won: 1, lost: 1, drawn: 1 },
      firstMoves: [2, 1, 0, 0, 0, 0, 0, 0, 0],
      winningCells: [2, 1, 1, 0, 1, 0, 0, 0, 1],
    })
    expect(kinds[0]?.averageMoves).toBeCloseTo(20 / 3)
    expect(kinds[1]).toMatchObject({
      width: 5,
      height: 5,
      games: 1,
      starter: { won: 1, lost: 0, drawn: 0 },
    })
    expect(kinds[1]?.firstMoves[12]).toBe(1)
    expect(kinds[1]?.winningCells.flatMap((count, index) => (count > 0 ? [index] : []))).toEqual([
      12, 13, 14,
    ])
  })

  it('count the rooms and the rounds of each, from the rooms that are known', () => {
    expect(computeStats(GAMES, NOW, { made: 6, rounds: [1, 3, 1, 7] }).rooms).toEqual({
      made: 6,
      played: 4,
      rematches: 2,
      averageRounds: 3,
      mostRounds: 7,
      rounds: [2, 0, 1, 0, 1],
    })
  })

  it('say no rooms when none were counted, and never fewer made than played', () => {
    expect(computeStats(GAMES, NOW).rooms).toEqual({
      made: 0,
      played: 0,
      rematches: 0,
      averageRounds: 0,
      mostRounds: 0,
      rounds: [0, 0, 0, 0, 0],
    })
    expect(computeStats(GAMES, NOW, { made: 1, rounds: [2, 1] }).rooms.made).toBe(2)
  })

  it('count the days of the week (Monday first) and the hours of the day, in Dutch time', () => {
    const { weekdays, hours } = computeStats(GAMES, NOW)
    expect(weekdays).toEqual([1, 0, 0, 0, 0, 1, 2])
    expect(hours[0]).toBe(1)
    expect(hours[10]).toBe(1)
    expect(hours[11]).toBe(1)
    expect(hours[21]).toBe(1)
    expect(hours.reduce((sum, count) => sum + count, 0)).toBe(4)
  })

  it('pick the fun ones', () => {
    expect(computeStats(GAMES, NOW).fun).toEqual({
      fastestWin: { shape: 'heart', milliseconds: 40_000, moves: 5 },
      longestGame: { moves: 9, width: 3, height: 3 },
      longestRun: { shape: 'circle', wins: 1 },
      favouritePair: { shapes: ['circle', 'cross'], games: 2 },
    })
  })

  it('find the longest run of wins of a shape, in the order the games ended', () => {
    const win = (id: string, finishedAt: number) =>
      game(
        id,
        ['cross', 'circle'],
        [
          [0, 0],
          [0, 1],
          [1, 0],
          [1, 1],
          [2, 0],
        ],
        finishedAt,
      )
    const lose = (id: string, finishedAt: number) =>
      game(
        id,
        ['cross', 'circle'],
        [
          [1, 0],
          [0, 0],
          [2, 0],
          [1, 1],
          [0, 1],
          [2, 2],
        ],
        finishedAt,
      )
    // The games are given out of order on purpose.
    const run = (stats: Stats) => stats.fun.longestRun
    expect(run(computeStats([win('c', 3), lose('b', 2), win('a', 1), win('d', 4)], NOW))).toEqual({
      shape: 'cross',
      wins: 2,
    })
    expect(run(computeStats([win('a', 1), win('b', 2), lose('c', 3), win('d', 4)], NOW))).toEqual({
      shape: 'cross',
      wins: 2,
    })
    expect(run(computeStats([win('a', 1), lose('b', 2), win('c', 3)], NOW))?.wins).toBe(1)
  })
})

describe('statistics of games with bots', () => {
  const TOP: Cells = [
    [0, 0],
    [0, 1],
    [1, 0],
    [1, 1],
    [2, 0],
  ]
  const SECOND_WINS: Cells = [
    [1, 0],
    [0, 0],
    [2, 0],
    [1, 1],
    [0, 1],
    [2, 2],
  ]
  const FULL_DRAW: Cells = [
    [0, 0],
    [1, 0],
    [2, 0],
    [0, 1],
    [1, 1],
    [0, 2],
    [2, 1],
    [2, 2],
    [1, 2],
  ]
  // The circle and the star are bots. The circle wins twice in a row, and quicker than anybody.
  const BOT_GAMES = [
    game('heart-draws', ['heart', 'star'], FULL_DRAW, at(17, 20), { bots: ['star'] }),
    game('bot-wins', ['cross', 'circle'], SECOND_WINS, at(18, 9), {
      bots: ['circle'],
      startedAfter: 5_000,
    }),
    game('bot-wins-again', ['cross', 'circle'], SECOND_WINS, at(18, 9, 30), {
      bots: ['circle'],
      startedAfter: 5_000,
    }),
    game('cross-wins', ['cross', 'heart'], TOP, at(18, 10), { startedAfter: 60_000 }),
    game('heart-wins', ['heart', 'star'], TOP, at(18, 11), {
      bots: ['star'],
      startedAfter: 30_000,
    }),
  ]
  const stats = computeStats(BOT_GAMES, NOW)

  it('are valid for what the schema allows', () => {
    expect(statsSchema.parse(stats)).toEqual(stats)
  })

  it('count a game with bots in every total', () => {
    expect(stats).toMatchObject({ games: 5, won: 4, drawn: 1 })
    expect(stats.weeks.at(-1)).toMatchObject({ won: 4, drawn: 1 })
    expect(stats.weekdays.reduce((sum, count) => sum + count, 0)).toBe(5)
    expect(stats.hours.reduce((sum, count) => sum + count, 0)).toBe(5)
    expect(stats.duration?.games).toBe(4)
    expect(stats.moves?.games).toBe(5)
    expect(stats.starter).toEqual({ won: 2, lost: 2, drawn: 1 })
    expect(stats.kinds).toHaveLength(1)
    expect(stats.kinds[0]).toMatchObject({ games: 5, won: 4, drawn: 1 })
  })

  it("leave a bot's shape, wins and runs out of everything that names a shape", () => {
    expect(stats.shapes).toEqual([
      { shape: 'cross', games: 3, won: 1, drawn: 0 },
      { shape: 'heart', games: 3, won: 1, drawn: 1 },
    ])
    expect(stats.fun.favouritePair).toEqual({ shapes: ['cross', 'heart'], games: 1 })
    expect(stats.fun.fastestWin).toEqual({ shape: 'heart', milliseconds: 30_000, moves: 5 })
    expect(stats.fun.longestRun).toEqual({ shape: 'cross', wins: 1 })
  })

  it('count a bot game as lost for the person who played it', () => {
    const run = (games: StoredGame[]) => computeStats(games, NOW).fun.longestRun
    const [, botWins, botWinsAgain, crossWins] = BOT_GAMES as [
      StoredGame,
      StoredGame,
      StoredGame,
      StoredGame,
    ]
    // The cross won, lost to the bot, and won again: a run of one, never two.
    const lostToBot = { ...botWins, finishedAt: at(18, 11) }
    const later = { ...crossWins, id: 'cross-wins-again', finishedAt: at(18, 12) }
    expect(run([crossWins, lostToBot, later])).toEqual({ shape: 'cross', wins: 1 })
    expect(run([botWins, botWinsAgain])).toBeNull()
  })
})

describe('the statistics of one browser', () => {
  it('count nothing when it played nothing', () => {
    expect(computeOwnStats([])).toEqual({
      games: 0,
      won: 0,
      lost: 0,
      drawn: 0,
      unknown: 0,
      favourite: null,
    })
  })

  it('count the games it won, lost and drew, as the player it was in each', () => {
    // TOP_ROW: X wins; DIAGONAL: the circle wins; DRAW: nobody; BIG: the heart wins.
    expect(
      computeOwnStats([
        { game: TOP_ROW, player: 'X' },
        { game: DIAGONAL, player: 'cross' },
        { game: DRAW, player: 'star' },
        { game: BIG, player: 'heart' },
      ]),
    ).toEqual({
      games: 4,
      won: 2,
      lost: 1,
      drawn: 1,
      unknown: 0,
      // The X of the old game is the cross, which is the shape it played most.
      favourite: { shape: 'cross', games: 2 },
    })
  })

  it('count a game of which the player is not known as played, not as won or lost', () => {
    const stats = computeOwnStats([
      { game: TOP_ROW, player: null },
      { game: DIAGONAL, player: 'circle' },
    ])
    expect(stats).toMatchObject({ games: 2, won: 1, lost: 0, unknown: 1 })
    expect(stats.favourite).toEqual({ shape: 'circle', games: 1 })
  })

  it('find the shape it played most, reading X as the cross', () => {
    const stats = computeOwnStats([
      { game: TOP_ROW, player: 'X' },
      { game: DIAGONAL, player: 'cross' },
      { game: DRAW, player: 'star' },
    ])
    expect(stats.favourite).toEqual({ shape: 'cross', games: 2 })
  })
})

describe('a game with a helper', () => {
  // The same game as TOP_ROW, with a helper for the cross: its third mark is the helper's.
  const TEAM: StoredGame = {
    ...TOP_ROW,
    config: { ...TOP_ROW.config, helpers: ['X'] },
    moves: TOP_ROW.moves.map((move, index) => (index === 2 ? { ...move, helper: true } : move)),
  }

  it('is read by its sides: it changes no count', () => {
    expect(computeStats([TEAM], NOW)).toEqual(computeStats([TOP_ROW], NOW))
    expect(computeOwnStats([{ game: TEAM, player: 'X' }])).toEqual(
      computeOwnStats([{ game: TOP_ROW, player: 'X' }]),
    )
  })
})

describe('a team battle against a bot', () => {
  const HARD = { level: 'hard', character: 'wild' } as const
  const BATTLE: StoredGame = {
    ...TOP_ROW,
    config: { ...TOP_ROW.config, helpers: ['X', 'O'] },
    moves: TOP_ROW.moves.map((move, index) => (index >= 2 ? { ...move, helper: true } : move)),
    players: [
      { id: 'X', helper: { country: 'DEU', ai: HARD } },
      { id: 'O', ai: HARD, country: 'FRA', helper: { country: 'POL', ai: HARD } },
    ],
  }

  it('counts once, for the shape of its leader alone', () => {
    const stats = computeStats([BATTLE], NOW)
    expect(stats).toMatchObject({ games: 1, won: 1 })
    expect(stats.shapes).toEqual([expect.objectContaining({ games: 1, won: 1 })])
  })
})

describe('a game with tools', () => {
  // Cross starts in the middle of the top row, circle erases it, and cross wins the second row.
  const config = {
    width: 7,
    height: 7,
    winLength: 3,
    players: ['cross', 'circle'],
    tools: true as const,
  }
  const moves = [
    { player: 'cross', x: 3, y: 0 },
    { player: 'circle', x: 3, y: 0, kind: 'erase' as const },
    { player: 'cross', x: 0, y: 1 },
    { player: 'circle', x: 0, y: 3 },
    { player: 'cross', x: 1, y: 1 },
    { player: 'circle', x: 1, y: 3 },
    { player: 'cross', x: 2, y: 1 },
  ]
  const kept: StoredGame = {
    id: 'tools'.padEnd(16, '-'),
    finishedAt: at(10, 12),
    config,
    moves,
    players: [{ id: 'cross' }, { id: 'circle' }],
    result: { kind: 'won', winner: 'cross' },
  }

  it('counts like any game, with its turns as its length', () => {
    const stats = computeStats([kept], NOW)
    expect(statsSchema.parse(stats)).toEqual(stats)
    expect(stats).toMatchObject({
      games: 1,
      won: 1,
      moves: { shortest: 7, longest: 7 },
      starter: { won: 1 },
      fun: { longestGame: { moves: 7 } },
    })
    const [kind] = stats.kinds
    expect(kind?.averageMoves).toBe(7)
    // The opening cell, although its pawn was erased, and the cells of the winning row.
    expect(kind?.firstMoves.flatMap((count, index) => (count > 0 ? [index] : []))).toEqual([3])
    expect(kind?.winningCells.flatMap((count, index) => (count > 0 ? [index] : []))).toEqual([
      7, 8, 9,
    ])
  })
})
