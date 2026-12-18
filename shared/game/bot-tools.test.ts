import { describe, expect, it } from 'vitest'
import { removalsAgainst } from './bot-tools.ts'
import { BOT_CHARACTERS, windowsOf } from './bot-value.ts'
import { BOT_LEVELS, chooseMove } from './bot.ts'
import type { Bot, BotLevel, BotMove, Random } from './bot.ts'
import { applyMove, createGame } from './game.ts'
import type { GameConfig, GameState, PlayerId } from './game.ts'
import { OUTLINES } from './outline.ts'

/** The same numbers for the same seed (mulberry32). */
function seeded(seed: number): Random {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const PLAYERS = 'abcdefghijkl'.split('')

/** The time a test that plays whole games gets: CI is several times slower than a laptop. */
const WHOLE_GAMES = 60_000

function field(size: number, winLength: number, players = 2): GameConfig {
  return { width: size, height: size, winLength, players: PLAYERS.slice(0, players), tools: true }
}

function play(state: GameState, { x, y, kind }: BotMove): GameState {
  if (state.status.kind !== 'playing') throw new Error('the game is over')
  const move = { player: state.status.next, x, y, ...(kind === undefined ? {} : { kind }) }
  const result = applyMove(state, move)
  if (!result.ok)
    throw new Error(`${result.error}: ${kind ?? 'mark'} at ${x.toString()},${y.toString()}`)
  return result.state
}

/** The position after each player's marks were put in turn, the first player starting. */
function position(config: GameConfig, ...marks: [number, number][][]): GameState {
  let state = createGame(config)
  const rounds = Math.max(...marks.map((own) => own.length))
  for (let round = 0; round < rounds; round++) {
    for (const own of marks) {
      const mark = own[round]
      if (mark) state = play(state, { x: mark[0], y: mark[1] })
    }
  }
  return state
}

function choose(state: GameState, level: BotLevel, seed = 0): BotMove {
  if (state.status.kind !== 'playing') throw new Error('the game is over')
  const bot: Bot = { level, character: 'balanced' }
  const move = chooseMove(state, state.status.next, bot, seeded(seed))
  if (!move) throw new Error('no move')
  return move
}

const careful = ['medium', 'hard'] as const

describe('the computer player with tools', () => {
  // `b` has an open row of three, four in a row wins: two cells to win on. `a` is to move.
  const open = position(
    field(9, 4),
    [
      [0, 0],
      [8, 0],
      [0, 8],
    ],
    [
      [3, 4],
      [4, 4],
      [5, 4],
    ],
  )

  it.each(careful)('erases when a mark can’t block everything: %s', (level) => {
    for (let seed = 0; seed < 10; seed++) {
      const move = choose(open, level, seed)
      expect(move.kind).toBe('erase')
      expect(move.y).toBe(4)
      // The middle mark or one next to it: either end alone leaves two, which wins nothing yet.
      expect([3, 4, 5]).toContain(move.x)
      const after = play(open, move)
      for (let x = 0; x < 9; x++) {
        const next = applyMove(after, { player: 'b', x, y: 4 })
        expect(next.ok && next.state.status.kind === 'won').toBe(false)
      }
    }
  })

  it.each(careful)('bombs when the eraser is used: %s', (level) => {
    // `a` has erased a mark of `b` before, and `b` has three in a row again.
    let state = play(open, { x: 4, y: 4, kind: 'erase' })
    state = play(state, { x: 4, y: 4 })
    const move = choose(state, level)
    expect(move.kind).toBe('bomb')
  })

  it.each(careful)('blocks a single threat with a mark: %s', (level) => {
    const state = position(
      field(9, 4),
      [
        [2, 4],
        [8, 0],
        [0, 8],
      ],
      [
        [3, 4],
        [4, 4],
        [5, 4],
      ],
    )
    expect(choose(state, level)).toEqual({ x: 6, y: 4 })
  })

  it.each(careful)('takes its own win before it uses a tool: %s', (level) => {
    const state = position(
      field(9, 4),
      [
        [0, 0],
        [1, 0],
        [2, 0],
      ],
      [
        [3, 4],
        [4, 4],
        [5, 4],
      ],
    )
    expect(choose(state, level)).toEqual({ x: 3, y: 0 })
  })

  it('uses the bomb when two lines cross out of the eraser’s reach', () => {
    // Three players, three in a row: `b` and `c` each have two marks side by side.
    const state = position(
      field(7, 3, 3),
      [
        [0, 6],
        [6, 0],
      ],
      [
        [1, 1],
        [2, 1],
      ],
      [
        [1, 2],
        [2, 2],
      ],
    )
    const move = choose(state, 'medium')
    expect(move.kind).toBe('bomb')
    expect(play(state, move).status.kind).toBe('playing')
  })

  it('marks as before when no removal takes every winning cell away', () => {
    const state = position(
      field(11, 3),
      [
        [0, 10],
        [10, 10],
      ],
      [
        [1, 1],
        [2, 1],
      ],
    )
    const spread = play(play(state, { x: 8, y: 8 }), { x: 8, y: 1 })
    const two = play(play(spread, { x: 5, y: 10 }), { x: 9, y: 1 })
    expect(choose(two, 'medium').kind).toBeUndefined()
  })

  it('takes the bomb that costs it none of its own marks', () => {
    // The same two crossing lines, with a mark of `a` right above the first of them.
    const state = position(
      field(7, 3, 3),
      [
        [1, 0],
        [6, 0],
      ],
      [
        [1, 1],
        [2, 1],
      ],
      [
        [1, 2],
        [2, 2],
      ],
    )
    const costly = removalsAgainst(state, windowsOf(state.config), 'a').find(
      (removal) => removal.x === 1 && removal.y === 1 && removal.kind === 'bomb',
    )
    expect(costly).toMatchObject({ safe: true, gain: 2 })
    for (let seed = 0; seed < 20; seed++) {
      const move = choose(state, 'medium', seed)
      expect(move.kind).toBe('bomb')
      expect(move).not.toMatchObject({ x: 1, y: 1 })
    }
  })

  it('does not count a removal that opens another line', () => {
    // `b` has an open column of three; its middle mark shuts a row of `c`.
    const state = position(
      field(7, 4, 3),
      [
        [0, 6],
        [6, 6],
        [6, 0],
      ],
      [
        [3, 1],
        [3, 2],
        [3, 3],
      ],
      [
        [1, 2],
        [2, 2],
        [4, 2],
      ],
    )
    const removals = removalsAgainst(state, windowsOf(state.config), 'a')
    const erase = (y: number) =>
      removals.find((removal) => removal.kind === 'erase' && removal.x === 3 && removal.y === y)
    expect(erase(2)?.safe).toBe(false)
    expect(erase(1)?.safe).toBe(true)
    for (let seed = 0; seed < 10; seed++)
      expect(choose(state, 'medium', seed)).not.toMatchObject({ x: 3, y: 2 })
  })

  it('uses a tool only now and then at easy, and never without a threat', () => {
    const quiet = position(field(9, 4), [[0, 0]], [[4, 4]])
    let used = 0
    for (let seed = 0; seed < 200; seed++) {
      if (choose(open, 'easy', seed).kind !== undefined) used++
      expect(choose(quiet, 'easy', seed).kind).toBeUndefined()
    }
    expect(used).toBeGreaterThan(10)
    expect(used).toBeLessThan(60)
  })

  it.each(BOT_LEVELS)('has a move on a big field that a bomb emptied: %s', (level) => {
    let state = position(field(19, 5), [[9, 9]], [[9, 10]])
    state = play(state, { x: 9, y: 9, kind: 'bomb' })
    expect(state.cells.every((mark) => mark === null)).toBe(true)
    expect(play(state, choose(state, level)).status.kind).toBe('playing')
  })

  const fields: [string, GameConfig, number][] = [
    ['3 × 3', field(3, 3), 100],
    ['5 × 5, four in a row', field(5, 4), 100],
    ['7 × 7 with three players', field(7, 5, 3), 120],
    ['a narrow 3 × 9', { ...field(9, 4), width: 3 }, 100],
    ['the pyramid', { ...field(13, 5), ...OUTLINES.pyramid, outline: 'pyramid' }, 60],
    ['the plus', { ...field(9, 5), outline: 'plus' }, 60],
    ['19 × 19 with twelve players', field(19, 5, 12), 80],
  ]

  it.each(fields)(
    'only makes moves the engine accepts: %s',
    (_, { width, height, winLength, players, outline }, limit) => {
      const config: GameConfig = {
        width,
        height,
        winLength,
        players,
        tools: true,
        ...(outline ? { outline } : {}),
      }
      for (const level of BOT_LEVELS) {
        for (const [seed, character] of BOT_CHARACTERS.entries()) {
          const random = seeded(seed)
          let state = createGame(config)
          while (state.status.kind === 'playing' && state.moveCount < limit) {
            const player: PlayerId = state.status.next
            const move = chooseMove(state, player, { level, character }, random)
            if (!move) throw new Error('no move')
            // `play` throws on a move the engine refuses.
            state = play(state, move)
          }
        }
      }
    },
    WHOLE_GAMES,
  )
})
