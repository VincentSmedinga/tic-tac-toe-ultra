import { describe, expect, it } from 'vitest'
import { applyMoveAfterDraw } from './game.ts'
import {
  analyseGame,
  applyMove,
  canStillWin,
  createGame,
  helperCells,
  mover,
  replayGame,
  replayStates,
  stateAfter,
  summariseGame,
} from './index.ts'
import type { Cell, GameConfig, GameState, Move } from './index.ts'

const classic: GameConfig = { width: 3, height: 3, winLength: 3, players: ['X', 'O'] }
const team: GameConfig = { ...classic, helpers: ['X'] }
const big: GameConfig = { width: 7, height: 7, winLength: 5, players: ['A', 'B'] }

type Pair = readonly [number, number]

/** The next move of a game in play with the flag its seat needs: the way the engine wants it. */
function nextMove(state: GameState, [x, y]: Pair): Move {
  const seat = mover(state)
  if (seat === null) throw new Error('the game is over')
  return { player: seat.side, x, y, ...(seat.helper ? { helper: true as const } : {}) }
}

/** Plays the cells in turn order, each by whoever's seat is next, and expects every move legal. */
function play(config: GameConfig, cells: readonly Pair[]): GameState {
  return cells.reduce((state, cell) => {
    const result = applyMove(state, nextMove(state, cell))
    if (!result.ok) throw new Error(`${cell.join(',')} was refused: ${result.error}`)
    return result.state
  }, createGame(config))
}

/** The seats in turn order: the side, with `+` when it is the helper's seat. */
function seats(config: GameConfig, count: number): string[] {
  const order: string[] = []
  let state = createGame(config)
  for (let index = 0; index < count; index++) {
    const seat = mover(state)
    if (seat === null) throw new Error('the game is over')
    order.push(seat.side + (seat.helper ? '+' : ''))
    state = play(
      config,
      Array.from({ length: index + 1 }, (_, at) => [at % 7, Math.floor(at / 7)]),
    )
  }
  return order
}

describe('createGame with helpers', () => {
  it('keeps the helpers, a copy of them, and none without', () => {
    const helpers = ['X']
    const game = createGame({ ...classic, helpers })
    helpers.push('O')
    expect(game.config.helpers).toEqual(['X'])
    expect(createGame(classic).config).not.toHaveProperty('helpers')
  })

  it.each<[string, readonly string[]]>([
    ['a side that is no player', ['Z']],
    ['a side twice', ['X', 'X']],
  ])('refuses %s', (_name, helpers) => {
    expect(() => createGame({ ...classic, helpers })).toThrow(RangeError)
  })
})

describe('who moves in a game with helpers', () => {
  it('is the leader of each side in a game without helpers, and nobody when it is over', () => {
    expect(mover(createGame(classic))).toEqual({ side: 'X', helper: false })
    const won = play(classic, [
      [0, 0],
      [0, 1],
      [1, 0],
      [1, 1],
      [2, 0],
    ])
    expect(mover(won)).toBeNull()
  })

  it('goes attacker, defender, attacker’s helper, defender in 2 against 1', () => {
    expect(seats({ ...big, helpers: ['A'] }, 8)).toEqual(['A', 'B', 'A+', 'B', 'A', 'B', 'A+', 'B'])
  })

  it('goes attacker, defender, attacker’s helper, defender’s helper in 2 against 2', () => {
    expect(seats({ ...big, helpers: ['A', 'B'] }, 8)).toEqual([
      'A',
      'B',
      'A+',
      'B+',
      'A',
      'B',
      'A+',
      'B+',
    ])
  })

  it('gives a side as many marks as it would make alone, for a whole game', () => {
    const cells: Pair[] = [
      [0, 0],
      [0, 1],
      [1, 1],
      [1, 0],
      [2, 1],
      [2, 0],
      [0, 2],
      [1, 2],
    ]
    for (const config of [classic, team, { ...classic, helpers: ['X', 'O'] }]) {
      const game = play(config, cells)
      expect(game.moves.map(({ player }) => player)).toEqual(
        cells.map((_, index) => (index % 2 === 0 ? 'X' : 'O')),
      )
      expect(game.cells).toEqual(play(classic, cells).cells)
      expect(game.status).toEqual(play(classic, cells).status)
    }
  })

  it('lists the cells the helpers marked, in order', () => {
    const game = play({ ...classic, helpers: ['X', 'O'] }, [
      [0, 0],
      [1, 1],
      [2, 2],
      [0, 2],
      [1, 0],
    ])
    // Moves 0 and 1 are the leaders', 2 and 3 the helpers', and 4 is X's leader again.
    expect(helperCells(game)).toEqual<Cell[]>([
      { x: 2, y: 2 },
      { x: 0, y: 2 },
    ])
    expect(helperCells(createGame(team))).toEqual([])
  })
})

describe('a move with the wrong flag', () => {
  const refused = (state: GameState, move: Move) => {
    const result = applyMove(state, move)
    return result.ok ? 'accepted' : result.error
  }

  it('is refused as out of turn, in a team game', () => {
    const start = createGame(team)
    expect(refused(start, { player: 'X', x: 0, y: 0, helper: true })).toBe('not-your-turn')
    const third = play(team, [
      [0, 0],
      [1, 1],
    ])
    expect(refused(third, { player: 'X', x: 2, y: 2 })).toBe('not-your-turn')
    expect(refused(third, { player: 'X', x: 2, y: 2, helper: true })).toBe('accepted')
    // The side that has no helper never gets one.
    const fourth = play(team, [
      [0, 0],
      [1, 1],
      [2, 2],
    ])
    expect(refused(fourth, { player: 'O', x: 2, y: 0, helper: true })).toBe('not-your-turn')
  })

  it('is refused in a game without helpers', () => {
    expect(refused(createGame(classic), { player: 'X', x: 0, y: 0, helper: true })).toBe(
      'not-your-turn',
    )
  })

  it('is refused after a draw, which a stored game is read back through', () => {
    // After these seven moves nobody can win any more, with two cells empty (game.test.ts).
    const cells: Pair[] = [
      [0, 0],
      [1, 0],
      [2, 0],
      [0, 1],
      [2, 1],
      [2, 2],
      [1, 2],
    ]
    const config: GameConfig = { ...classic, helpers: ['O'] }
    const drawn = play(config, cells)
    expect(drawn.status).toEqual({ kind: 'draw' })
    // The next move would be O's fourth mark, and O's second and fourth are the helper's.
    expect(refused(drawn, { player: 'O', x: 1, y: 1 })).toBe('game-over')
    expect(applyMoveAfterDraw(drawn, { player: 'O', x: 1, y: 1 })).toEqual({
      ok: false,
      error: 'not-your-turn',
    })
    expect(applyMoveAfterDraw(drawn, { player: 'O', x: 1, y: 1, helper: true })).toMatchObject({
      ok: true,
    })
    const read = replayGame(config, [...drawn.moves, { player: 'O', x: 1, y: 1 }])
    expect(read).toEqual({ ok: false, index: 7, error: 'not-your-turn' })
    expect(
      replayGame(config, [...drawn.moves, { player: 'O', x: 1, y: 1, helper: true }]),
    ).toMatchObject({
      ok: true,
    })
  })

  it('never stores the flag as false, nor what the engine does not know', () => {
    const result = applyMove(createGame(team), {
      player: 'X',
      x: 0,
      y: 0,
      // A client's message may carry more than a move.
      ...{ extra: 1 },
    })
    expect(result.ok && result.state.moves).toEqual([{ player: 'X', x: 0, y: 0 }])
    const flagged = play(team, [
      [0, 0],
      [1, 1],
      [2, 2],
    ])
    expect(flagged.moves[2]).toEqual({ player: 'X', x: 2, y: 2, helper: true })
  })
})

describe('a win with a helper', () => {
  it('belongs to the side, with the whole line, made of leader and helper marks together', () => {
    const game = play(team, [
      [0, 0],
      [0, 1],
      [1, 0],
      [1, 1],
      [2, 0],
    ])
    expect(game.moves.map(({ helper }) => helper === true)).toEqual([
      false,
      false,
      true,
      false,
      false,
    ])
    expect(game.status).toEqual({
      kind: 'won',
      winner: 'X',
      lines: [
        [
          { x: 0, y: 0 },
          { x: 1, y: 0 },
          { x: 2, y: 0 },
        ],
      ],
    })
  })
})

describe('a dead position with helpers', () => {
  it('is the same with and without helpers, on every position of small games', () => {
    // Every position of a few small games, each once however it was reached: the marks and the
    // sides' turns are the same with and without helpers, so is the answer, and a game ends at
    // the same move. A position is its marks, because they also say whose seat is next.
    const small: GameConfig[] = [
      { width: 4, height: 1, winLength: 4, players: ['X', 'O'] },
      { width: 4, height: 2, winLength: 3, players: ['X', 'O'] },
      { width: 3, height: 3, winLength: 3, players: ['X', 'O', 'Z'] },
    ]
    for (const config of small) {
      const withHelpers: GameConfig = { ...config, helpers: [...config.players.slice(0, 2)] }
      const seen = new Set<string>()
      const walk = (plain: GameState, helped: GameState): void => {
        const key = plain.cells.map((mark) => mark ?? '.').join('')
        if (seen.has(key)) return
        seen.add(key)
        expect(helped.status.kind).toBe(plain.status.kind)
        expect(helped.cells).toEqual(plain.cells)
        if (helped.status.kind !== 'playing' || plain.status.kind !== 'playing') return
        for (const toMove of config.players) {
          expect(canStillWin(withHelpers, helped.cells, toMove)).toBe(
            canStillWin(config, plain.cells, toMove),
          )
        }
        for (const [index, mark] of plain.cells.entries()) {
          if (mark !== null) continue
          const x = index % config.width
          const y = Math.floor(index / config.width)
          const one = applyMove(plain, { player: plain.status.next, x, y })
          const two = applyMove(helped, nextMove(helped, [x, y]))
          if (!one.ok || !two.ok) throw new Error('an empty cell is a legal move')
          walk(one.state, two.state)
        }
      }
      walk(createGame(config), createGame(withHelpers))
      expect(seen.size).toBeGreaterThan(20)
    }
  })
})

describe('reading a game back with helpers', () => {
  const cells: Pair[] = [
    [0, 0],
    [0, 1],
    [1, 0],
    [1, 1],
    [2, 0],
  ]

  it('gives the same state through replayGame, replayStates and stateAfter', () => {
    const game = play(team, cells)
    const replayed = replayGame(team, game.moves)
    expect(replayed).toEqual({ ok: true, state: game })
    const along = replayStates(team, game.moves)
    if (!along.ok) throw new Error('the game can not be read')
    expect(along.states).toHaveLength(6)
    for (const [count, state] of along.states.entries()) {
      expect(stateAfter(game, count)).toEqual(state)
    }
    expect(helperCells(stateAfter(game, 2))).toEqual([])
    expect(helperCells(stateAfter(game, 3))).toEqual([{ x: 1, y: 0 }])
    expect(mover(stateAfter(game, 2))).toEqual({ side: 'X', helper: true })
  })

  it('refuses a stored game whose flags are not the seats, and says which move', () => {
    const game = play(team, cells)
    const unflagged = game.moves.map(({ player, x, y }) => ({ player, x, y }))
    expect(replayGame(team, unflagged)).toEqual({ ok: false, index: 2, error: 'not-your-turn' })
  })

  it('reads a game stored before helpers, with no flags, exactly as before', () => {
    const stored: Move[] = cells.map(([x, y], index) => ({
      player: index % 2 === 0 ? 'X' : 'O',
      x,
      y,
    }))
    const result = replayGame(classic, stored)
    if (!result.ok) throw new Error('the stored game can not be read')
    expect(result.state.moves).toEqual(stored)
    expect(result.state.status).toMatchObject({ kind: 'won', winner: 'X' })
    expect(result.state.config).not.toHaveProperty('helpers')
    expect(helperCells(result.state)).toEqual([])
  })
})

describe('analysing a game with helpers', () => {
  // X plays 0, 1 and 2 on the top row while O answers 3 and 4: the same moves with and without helper.
  const cells = [0, 3, 1, 4, 2]

  it('ranks the moves as the same moves played without helpers', () => {
    const plainMoves = cells.map((index, turn) => ({
      player: turn % 2 === 0 ? 'X' : 'O',
      x: index % 3,
      y: Math.floor(index / 3),
    }))
    const plain = analyseGame(classic, plainMoves)
    const teamGame = play(
      team,
      cells.map((index) => [index % 3, Math.floor(index / 3)] as const),
    )
    const helped = analyseGame(team, teamGame.moves)
    if (plain === null || helped === null) throw new Error('the game can not be read')
    expect(helped).toEqual(plain)
    expect(helped.moves.some(({ rank }) => rank !== null)).toBe(true)
  })

  it('counts the leader’s moves only in the summary of a side', () => {
    const teamGame = play(
      team,
      cells.map((index) => [index % 3, Math.floor(index / 3)] as const),
    )
    const analysis = analyseGame(team, teamGame.moves)
    if (analysis === null) throw new Error('the game can not be read')
    const summary = summariseGame(team, teamGame.moves, analysis)
    // X made three marks, one of them the helper's; O has no helper.
    expect(summary.players.map(({ player, moves }) => [player, moves])).toEqual([
      ['X', 2],
      ['O', 2],
    ])
  })
})
