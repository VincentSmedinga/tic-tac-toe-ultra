import { describe, expect, it } from 'vitest'
import {
  analyseGame,
  applyMove,
  blastCells,
  createGame,
  removedBy,
  replayGame,
  replayStates,
  stateAfter,
  summariseGame,
  toolsLeft,
} from './index.ts'
import type { GameConfig, GameState, Move, PlayerId, Tool } from './index.ts'

const config: GameConfig = {
  width: 7,
  height: 7,
  winLength: 5,
  players: ['A', 'B'],
  tools: true,
}

/** A turn as it is written here: a mark, or a tool with its cell. */
type Turn = readonly [x: number, y: number, kind?: Tool]

function move(state: GameState, [x, y, kind]: Turn): Move {
  const player = state.status.kind === 'playing' ? state.status.next : 'A'
  return { player, x, y, ...(kind === undefined ? {} : { kind }) }
}

function play(state: GameState, turns: readonly Turn[]): GameState {
  for (const turn of turns) {
    const result = applyMove(state, move(state, turn))
    if (!result.ok) throw new Error(`${turn.join(',')} was refused: ${result.error}`)
    state = result.state
  }
  return state
}

const refusal = (state: GameState, turn: Turn) => {
  const result = applyMove(state, move(state, turn))
  return result.ok ? null : result.error
}

const marks = (state: GameState) =>
  state.cells.flatMap((player, index) =>
    player === null
      ? []
      : [
          `${player}${(index % state.config.width).toString()}${Math.floor(index / state.config.width).toString()}`,
        ],
  )

// A plus of pawns around (2, 2) with one diagonal neighbour, (3, 3), and A to move.
const cluster = play(createGame(config), [
  [2, 2],
  [2, 1],
  [3, 2],
  [2, 3],
  [1, 2],
  [3, 3],
])

describe('a game with tools', () => {
  it('gives every player one of each, and nobody any without the setting', () => {
    const start = createGame(config)
    expect(toolsLeft(start, 'A')).toEqual(['erase', 'bomb'])
    expect(toolsLeft(start, 'B')).toEqual(['erase', 'bomb'])
    const without = createGame({ width: 7, height: 7, winLength: 5, players: ['A', 'B'] })
    expect(toolsLeft(without, 'A')).toEqual([])
    expect(without.config).not.toHaveProperty('tools')
  })

  it('erases one pawn of another side, as the turn of the player', () => {
    const state = play(cluster, [[2, 1, 'erase']])
    expect(marks(state)).toEqual(['A12', 'A22', 'A32', 'B23', 'B33'])
    expect(state.removed).toEqual([{ x: 2, y: 1, player: 'B' }])
    expect(state.status).toEqual({ kind: 'playing', next: 'B' })
    expect(state.moveCount).toBe(7)
    expect(state.moves.at(-1)).toEqual({ player: 'A', x: 2, y: 1, kind: 'erase' })
    expect(toolsLeft(state, 'A')).toEqual(['bomb'])
    expect(toolsLeft(state, 'B')).toEqual(['erase', 'bomb'])
  })

  it('bombs a pawn and the pawns straight next to it, its own too', () => {
    // Aimed at B's pawn above the middle: that pawn and A's own below it go, nothing diagonal.
    expect(removedBy(cluster, 'bomb', { x: 2, y: 1 }, 'A')).toEqual([
      { x: 2, y: 1, player: 'B' },
      { x: 2, y: 2, player: 'A' },
    ])
    const state = play(cluster, [[2, 2, 'bomb']])
    expect(marks(state)).toEqual(['B33'])
    expect(state.removed).toEqual([
      { x: 2, y: 2, player: 'A' },
      { x: 2, y: 1, player: 'B' },
      { x: 3, y: 2, player: 'A' },
      { x: 2, y: 3, player: 'B' },
      { x: 1, y: 2, player: 'A' },
    ])
    expect(state.status).toEqual({ kind: 'playing', next: 'B' })
    expect(toolsLeft(state, 'A')).toEqual(['erase'])
  })

  it('lets an emptied cell be marked at once, and forgets what was removed', () => {
    const state = play(cluster, [
      [2, 1, 'erase'],
      [2, 1],
    ])
    expect(marks(state)).toContain('B21')
    expect(state).not.toHaveProperty('removed')
  })

  it('reaches only cells that are on the field or inside its outline', () => {
    expect(blastCells(config, { x: 0, y: 0 })).toEqual([
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 0, y: 1 },
    ])
    const plus: GameConfig = { ...config, width: 9, height: 9, outline: 'plus' }
    expect(blastCells(plus, { x: 3, y: 0 })).toEqual([
      { x: 3, y: 0 },
      { x: 4, y: 0 },
      { x: 3, y: 1 },
    ])
  })

  it.each<[string, Turn, string]>([
    ['the eraser on an own pawn', [2, 2, 'erase'], 'bad-target'],
    ['the eraser on an empty cell', [0, 0, 'erase'], 'bad-target'],
    ['the bomb on an empty cell, next to pawns', [2, 0, 'bomb'], 'bad-target'],
    ['a tool beside the field', [7, 0, 'bomb'], 'out-of-bounds'],
  ])('refuses %s', (_name, turn, error) => {
    expect(refusal(cluster, turn)).toBe(error)
    expect(removedBy(cluster, turn[2] ?? 'bomb', { x: turn[0], y: turn[1] }, 'A')).toEqual([])
  })

  it('refuses a tool that is used up, one in a game without tools, and one out of turn', () => {
    const used = play(cluster, [
      [2, 1, 'erase'],
      [0, 0],
    ])
    expect(refusal(used, [0, 0, 'erase'])).toBe('tool-used')
    expect(refusal(used, [0, 0, 'bomb'])).toBeNull()

    const plain = play(createGame({ width: 7, height: 7, winLength: 5, players: ['A', 'B'] }), [
      [0, 0],
    ])
    expect(refusal(plain, [0, 0, 'erase'])).toBe('no-tools')

    expect(applyMove(cluster, { player: 'B', x: 2, y: 1, kind: 'bomb' })).toEqual({
      ok: false,
      error: 'not-your-turn',
    })
  })

  it('refuses a tool once the game is won', () => {
    const won = play(createGame({ ...config, winLength: 3 }), [
      [0, 0],
      [0, 1],
      [1, 0],
      [1, 1],
      [2, 0],
    ])
    expect(won.status).toMatchObject({ kind: 'won', winner: 'A' })
    expect(applyMove(won, { player: 'B', x: 0, y: 0, kind: 'erase' })).toEqual({
      ok: false,
      error: 'game-over',
    })
  })

  it('has no helpers', () => {
    expect(() => createGame({ ...config, helpers: ['A'] })).toThrow(RangeError)
  })

  // A field of one row, on which nobody can win once both have a mark in every window.
  const row: GameConfig = { width: 4, height: 1, winLength: 4, players: ['A', 'B'], tools: true }

  it('is a draw on a full field with tools unused, counted in marks and not in turns', () => {
    const full = play(createGame(row), [
      [0, 0],
      [1, 0],
      [2, 0],
      [3, 0],
    ])
    expect(full.status).toEqual({ kind: 'draw' })

    // Four turns, two of them removals: the field is not full.
    const open = play(createGame(row), [
      [0, 0],
      [0, 0, 'erase'],
      [1, 0],
      [1, 0, 'bomb'],
    ])
    expect(open.moveCount).toBe(4)
    expect(open.status).toEqual({ kind: 'playing', next: 'A' })
  })

  it('ends early only once nobody has a tool left', () => {
    // Both have a mark in the only window, but A still has the bomb and could clear it.
    const held = play(createGame(row), [
      [0, 0],
      [0, 0, 'erase'],
      [0, 0],
      [0, 0, 'bomb'],
      [0, 0],
      [1, 0],
      [1, 0, 'erase'],
      [1, 0],
    ])
    expect(toolsLeft(held, 'A')).toEqual(['bomb'])
    expect(toolsLeft(held, 'B')).toEqual([])
    expect(held.status).toEqual({ kind: 'playing', next: 'A' })
    // The last tool: an empty field, on which two players can't get four in a row.
    const drawn = play(held, [[1, 0, 'bomb']])
    expect(drawn.cells).toEqual([null, null, null, null])
    expect(drawn.status).toEqual({ kind: 'draw' })
    expect(replayGame(row, drawn.moves)).toEqual({ ok: true, state: drawn })
  })

  const turns: readonly Turn[] = [
    [2, 2],
    [2, 1],
    [2, 1, 'erase'],
    [3, 2],
    [3, 2, 'bomb'],
    [0, 0],
  ]

  it('is read back from its moves', () => {
    const state = play(createGame(config), turns)
    const replayed = replayGame(config, state.moves)
    expect(replayed).toEqual({ ok: true, state })

    const along = replayStates(config, state.moves)
    expect(along.ok && along.states.map((each) => each.removed)).toEqual([
      undefined,
      undefined,
      undefined,
      [{ x: 2, y: 1, player: 'B' }],
      undefined,
      [
        { x: 3, y: 2, player: 'B' },
        { x: 2, y: 2, player: 'A' },
      ],
      undefined,
    ])
    expect(stateAfter(state, 5).removed).toHaveLength(2)
  })

  it('gets no ranks, and a summary that claims nothing', () => {
    const { moves } = play(createGame(config), turns)
    const analysis = analyseGame(config, moves)
    expect(analysis?.moves).toHaveLength(turns.length)
    expect(analysis?.moves.every(({ rank, value }) => rank === null && value === null)).toBe(true)
    if (analysis) expect(summariseGame(config, moves, analysis).players).toEqual([])
    // An unreadable game is still unreadable.
    expect(analyseGame(config, [{ player: 'B', x: 0, y: 0 }])).toBeNull()
  })
})

/**
 * The early draw against every continuation, tools included. `explore` walks every position that
 * can be reached, with the engine for what happens and its own rules (not the engine's) for what
 * could still happen: whether any sequence of marks, erasures and bombs ends in a win.
 */
function explore(config: GameConfig): { positions: number; drawnEarly: number } {
  const { width, height, winLength, players } = config
  const size = width * height

  const wins = (cells: readonly (PlayerId | null)[], index: number) => {
    const x = index % width
    const y = Math.floor(index / width)
    return [
      [1, 0],
      [0, 1],
      [1, 1],
      [1, -1],
    ].some(([dx = 0, dy = 0]) => {
      let length = 1
      for (const sign of [1, -1]) {
        for (let step = 1; ; step++) {
          const cx = x + dx * step * sign
          const cy = y + dy * step * sign
          if (cx < 0 || cx >= width || cy < 0 || cy >= height) break
          if (cells[cy * width + cx] !== cells[index]) break
          length++
        }
      }
      return length >= winLength
    })
  }

  interface Position {
    cells: (PlayerId | null)[]
    turn: number
    used: ReadonlySet<string>
  }
  const keyOf = ({ cells, turn, used }: Position) =>
    `${cells.map((cell) => cell ?? '.').join('')}|${turn.toString()}|${[...used].sort().join()}`

  /** Every turn that can be taken, with the position it gives. */
  function* options({ cells, turn, used }: Position) {
    const player = players[turn] ?? ''
    const after = (next: (PlayerId | null)[], kind?: Tool): Position => ({
      cells: next,
      turn: (turn + 1) % players.length,
      used: kind === undefined ? used : new Set([...used, `${player} ${kind}`]),
    })
    for (let index = 0; index < size; index++) {
      const x = index % width
      const y = Math.floor(index / width)
      if (cells[index] === null) {
        const next = cells.with(index, player)
        yield { x, y, kind: undefined, to: after(next), win: wins(next, index) }
        continue
      }
      if (cells[index] !== player && !used.has(`${player} erase`))
        yield {
          x,
          y,
          kind: 'erase' as const,
          to: after(cells.with(index, null), 'erase'),
          win: false,
        }
      if (!used.has(`${player} bomb`)) {
        const next = cells.map((cell, other) =>
          Math.abs((other % width) - x) + Math.abs(Math.floor(other / width) - y) <= 1
            ? null
            : cell,
        )
        yield { x, y, kind: 'bomb' as const, to: after(next, 'bomb'), win: false }
      }
    }
  }

  const known = new Map<string, boolean>()
  /** Whether any continuation from here wins, for anybody. Ends: a tool or a cell is used up. */
  const canWin = (position: Position): boolean => {
    const key = keyOf(position)
    let result = known.get(key)
    if (result !== undefined) return result
    result = false
    if (position.cells.includes(null)) {
      for (const option of options(position)) {
        if (option.win || canWin(option.to)) {
          result = true
          break
        }
      }
    }
    known.set(key, result)
    return result
  }

  const seen = new Set<string>()
  let drawnEarly = 0
  const visit = (state: GameState, position: Position): void => {
    const key = keyOf(position)
    if (seen.has(key)) return
    seen.add(key)
    const player = players[position.turn] ?? ''
    for (const { x, y, kind, to, win } of options(position)) {
      const result = applyMove(state, { player, x, y, ...(kind === undefined ? {} : { kind }) })
      if (!result.ok) throw new Error(`refused at ${key}: ${result.error}`)
      const { status, cells } = result.state
      if (win !== (status.kind === 'won')) throw new Error(`win missed or made up after ${key}`)
      if (status.kind === 'won') continue
      if (to.cells.join() !== cells.join()) throw new Error(`other cells after ${key}`)
      if (status.kind === 'playing') {
        visit(result.state, to)
        continue
      }
      if (!to.cells.includes(null)) continue
      drawnEarly++
      if (canWin(to)) throw new Error(`early: ${keyOf(to)}`)
    }
  }
  visit(createGame(config), { cells: Array<null>(size).fill(null), turn: 0, used: new Set() })
  return { positions: seen.size, drawnEarly }
}

describe('the early draw of a game with tools, against every continuation', () => {
  it.each<[string, GameConfig]>([
    ['3 × 3', { width: 3, height: 3, winLength: 3, players: ['A', 'B'], tools: true }],
    [
      '4 × 2, three in a row',
      { width: 4, height: 2, winLength: 3, players: ['A', 'B'], tools: true },
    ],
  ])(
    'is never early on %s',
    (_name, config) => {
      const { positions, drawnEarly } = explore(config)
      expect(positions).toBeGreaterThan(1000)
      expect(drawnEarly).toBeGreaterThan(0)
    },
    60_000,
  )
})
