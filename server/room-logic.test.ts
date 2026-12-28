import { describe, expect, it } from 'vitest'
import { stateMessageSchema } from '../shared/protocol.ts'
import { SHAPE_IDS } from '../shared/shapes.ts'
import { WORLD_MAPS } from '../shared/world/maps.ts'
import { nearbyStart } from '../shared/world/rules.ts'
import { CLASSIC_FIELD as CLASSIC_3, OUTLINE_FIELDS, roomConfig } from '../shared/room.ts'
import {
  addBot,
  botToMove,
  changeBot,
  choose,
  chooseCountry,
  finishedGame,
  gameOf,
  isOver,
  join,
  leave,
  presentCount,
  newHouseLobbyRoom,
  newHouseRoom,
  newLobbyRoom,
  newRoom,
  newToHouseRoom,
  sharedWorldOf,
  worldFailed,
  worldMade,
  play,
  rematch,
  stateFor,
  upgradeRoom,
  fieldOf,
  seatCountOf,
  startGame,
  playBot,
  removeBot,
} from './room-logic.ts'
import type { Change, RoomState } from './room-logic.ts'

const TOKEN_X = 'x'.repeat(20)
const TOKEN_O = 'o'.repeat(20)
const TOKEN_Z = 'z'.repeat(20)

/** The room after a change that must have worked. */
function room(change: Change): RoomState {
  if (!change.ok) throw new Error(`refused: ${change.error}`)
  return change.room
}

/** Two players who have chosen: the first seat has the cross, the second the circle. */
function twoPlayers(): RoomState {
  return room(
    join(room(join(newRoom(), TOKEN_X, undefined, 'cross')), TOKEN_O, undefined, 'circle'),
  )
}

/** Two players who are both here and have chosen nothing yet. */
function undecided(): RoomState {
  return room(join(room(join(newRoom(), TOKEN_X, undefined)), TOKEN_O, undefined))
}

/** Plays the cells, taking turns from the player who starts. */
function playCells(start: RoomState, cells: readonly (readonly [number, number])[]): RoomState {
  return cells.reduce((current, [x, y]) => {
    const game = gameOf(current)
    if (game.kind !== 'game') throw new Error('no game to play')
    const { status } = game.game
    if (status.kind !== 'playing') throw new Error('the game is over')
    const seat = current.seats.find((candidate) => candidate.shape === status.next)
    return room(play(current, seat?.token ?? '', { x, y }))
  }, start)
}

// The cross wins on the top row; the circle has two marks on the middle row.
const xWins = [
  [0, 0],
  [0, 1],
  [1, 0],
  [1, 1],
  [2, 0],
] as const

// A drawn game: after seven moves no line is open to anybody, with two cells still empty.
const draw = [
  [0, 0],
  [1, 0],
  [2, 0],
  [0, 1],
  [2, 1],
  [2, 2],
  [1, 2],
] as const

describe('joining', () => {
  it('gives the first player the first seat and the second player the second', () => {
    const joined = twoPlayers()
    expect(joined.seats.map(({ id, token }) => [id, token])).toEqual([
      ['X', TOKEN_X],
      ['O', TOKEN_O],
    ])
  })

  it('refuses a third player, and changes nothing', () => {
    const before = twoPlayers()
    expect(join(before, TOKEN_Z, undefined)).toEqual({ ok: false, error: 'room-full' })
    expect(before.seats).toHaveLength(2)
  })

  it('gives a player who comes back the same seat, and no extra one', () => {
    const back = room(join(twoPlayers(), TOKEN_X, undefined))
    expect(back.seats).toHaveLength(2)
    expect(back.seats[0]).toMatchObject({ id: 'X', token: TOKEN_X })
  })

  it('keeps a name, and changes it when a new one comes with the join', () => {
    let current = room(join(newRoom(), TOKEN_X, 'Anna'))
    expect(current.seats[0]?.name).toBe('Anna')
    current = room(join(current, TOKEN_X, undefined))
    expect(current.seats[0]?.name).toBe('Anna')
    current = room(join(current, TOKEN_X, 'Bo'))
    expect(current.seats[0]?.name).toBe('Bo')
  })
})

describe('the game of a room', () => {
  it('waits until there are two players', () => {
    expect(gameOf(newRoom()).kind).toBe('waiting')
    expect(gameOf(room(join(newRoom(), TOKEN_X, undefined, 'cross'))).kind).toBe('waiting')
    expect(gameOf(twoPlayers()).kind).toBe('game')
  })

  it('is damaged when the moves in storage are not a game', () => {
    const broken: RoomState = {
      ...twoPlayers(),
      moves: [
        { player: 'cross', x: 0, y: 0 },
        { player: 'cross', x: 1, y: 0 },
      ],
    }
    expect(gameOf(broken).kind).toBe('damaged')
  })
})

describe('playing', () => {
  it('takes a valid move and keeps it', () => {
    const played = room(play(twoPlayers(), TOKEN_X, { x: 1, y: 1 }))
    expect(played.moves).toEqual([{ player: 'cross', x: 1, y: 1 }])
  })

  it('refuses a move from someone who has no seat', () => {
    expect(play(twoPlayers(), TOKEN_Z, { x: 0, y: 0 })).toEqual({ ok: false, error: 'not-joined' })
  })

  it('refuses a move while the second player is not there yet', () => {
    const alone = room(join(newRoom(), TOKEN_X, undefined))
    expect(play(alone, TOKEN_X, { x: 0, y: 0 })).toEqual({
      ok: false,
      error: 'waiting-for-opponent',
    })
  })

  it.each([
    ['out of turn', TOKEN_O, { x: 0, y: 0 }, 'not-your-turn'],
    ['outside the field', TOKEN_X, { x: 3, y: 0 }, 'out-of-bounds'],
  ] as const)('refuses a move %s', (_name, token, cell, error) => {
    expect(play(twoPlayers(), token, cell)).toEqual({ ok: false, error })
  })

  it('refuses a move on a cell that is taken', () => {
    const played = room(play(twoPlayers(), TOKEN_X, { x: 1, y: 1 }))
    expect(play(played, TOKEN_O, { x: 1, y: 1 })).toEqual({ ok: false, error: 'cell-taken' })
  })

  it('plays a whole game to a win, and then takes no more moves', () => {
    const won = playCells(twoPlayers(), xWins)
    const game = gameOf(won)
    expect(game.kind === 'game' && game.game.status).toMatchObject({ kind: 'won', winner: 'cross' })
    expect(play(won, TOKEN_O, { x: 2, y: 2 })).toEqual({ ok: false, error: 'game-over' })
  })

  it('plays a whole game to a draw', () => {
    const drawn = playCells(twoPlayers(), draw)
    const game = gameOf(drawn)
    expect(game.kind === 'game' && game.game.status).toEqual({ kind: 'draw' })
  })

  it('refuses moves in a damaged room', () => {
    const broken: RoomState = { ...twoPlayers(), moves: [{ player: 'circle', x: 0, y: 0 }] }
    expect(play(broken, TOKEN_X, { x: 1, y: 1 })).toEqual({ ok: false, error: 'room-damaged' })
  })
})

describe('a rematch', () => {
  it('is refused while the game is on, by someone without a seat, or while waiting', () => {
    expect(rematch(twoPlayers(), TOKEN_X)).toEqual({ ok: false, error: 'game-not-over' })
    expect(rematch(playCells(twoPlayers(), xWins), TOKEN_Z)).toEqual({
      ok: false,
      error: 'not-joined',
    })
    expect(rematch(room(join(newRoom(), TOKEN_X, undefined)), TOKEN_X)).toEqual({
      ok: false,
      error: 'waiting-for-opponent',
    })
  })

  it('starts a new round with an empty field in which the other player starts', () => {
    const next = room(rematch(playCells(twoPlayers(), xWins), TOKEN_X))
    expect(next.round).toBe(1)
    expect(next.moves).toEqual([])
    expect(roomConfig(next.round, ['cross', 'circle']).players).toEqual(['circle', 'cross'])
    expect(play(next, TOKEN_X, { x: 0, y: 0 })).toEqual({ ok: false, error: 'not-your-turn' })
    expect(play(next, TOKEN_O, { x: 0, y: 0 }).ok).toBe(true)
  })

  it('goes back to the first player after two rounds', () => {
    const second = room(rematch(playCells(twoPlayers(), xWins), TOKEN_O))
    const third = room(
      rematch(
        playCells(
          second,
          xWins.map(([x, y]) => [x, y] as const),
        ),
        TOKEN_X,
      ),
    )
    expect(roomConfig(third.round, ['cross', 'circle']).players).toEqual(['cross', 'circle'])
  })

  it('gets a damaged room going again', () => {
    const broken: RoomState = { ...twoPlayers(), moves: [{ player: 'circle', x: 0, y: 0 }] }
    const fixed = room(rematch(broken, TOKEN_X))
    expect(gameOf(fixed).kind).toBe('game')
    expect(fixed.moves).toEqual([])
  })
})

describe('the state for a player', () => {
  it('is null for someone without a seat', () => {
    expect(stateFor(twoPlayers(), TOKEN_Z, 'BCDF', new Set())).toBeNull()
  })

  it('says who you are, who has a seat and who is connected', () => {
    const state = stateFor(twoPlayers(), TOKEN_O, 'BCDF', new Set([TOKEN_O]))
    expect(state).toMatchObject({
      type: 'state',
      code: 'BCDF',
      you: 'O',
      round: 0,
      players: [
        { id: 'X', shape: 'cross', connected: false },
        { id: 'O', shape: 'circle', connected: true },
      ],
      config: { width: 3, height: 3, winLength: 3, players: ['cross', 'circle'] },
      moves: [],
    })
  })

  it('has the names, only for the players who gave one', () => {
    const named = room(join(room(join(newRoom(), TOKEN_X, 'Anna')), TOKEN_O, undefined))
    const players = stateFor(named, TOKEN_X, 'BCDF', new Set())?.players
    expect(players?.[0]).toEqual({ id: 'X', name: 'Anna', connected: false })
    expect(players?.[1]).toEqual({ id: 'O', connected: false })
  })

  it("never holds anybody's token", () => {
    const text = JSON.stringify(
      stateFor(twoPlayers(), TOKEN_X, 'BCDF', new Set([TOKEN_X, TOKEN_O])),
    )
    expect(text).not.toContain(TOKEN_X)
    expect(text).not.toContain(TOKEN_O)
  })

  it('shows the moves, and an empty field when the room is damaged', () => {
    const played = room(play(twoPlayers(), TOKEN_X, { x: 2, y: 2 }))
    expect(stateFor(played, TOKEN_O, 'BCDF', new Set())?.moves).toEqual([
      { player: 'cross', x: 2, y: 2 },
    ])
    const broken: RoomState = { ...twoPlayers(), moves: [{ player: 'circle', x: 0, y: 0 }] }
    expect(stateFor(broken, TOKEN_O, 'BCDF', new Set())?.moves).toEqual([])
  })
})

describe('a finished game', () => {
  it('is only there once the round is won or drawn', () => {
    expect(isOver(newRoom())).toBe(false)
    expect(finishedGame(twoPlayers())).toBeNull()
    expect(finishedGame(playCells(twoPlayers(), xWins.slice(0, 4)))).toBeNull()
    expect(isOver(playCells(twoPlayers(), xWins))).toBe(true)
  })

  it('holds the config, the moves, the players and who won', () => {
    const finished = finishedGame(playCells(twoPlayers(), xWins))
    expect(finished).toMatchObject({
      config: roomConfig(0, ['cross', 'circle']),
      players: [{ id: 'cross' }, { id: 'circle' }],
      result: { kind: 'won', winner: 'cross' },
      owners: [
        { token: TOKEN_X, player: 'cross' },
        { token: TOKEN_O, player: 'circle' },
      ],
    })
    expect(finished?.moves).toHaveLength(5)
  })

  it('says which player each owner was, so that the archive knows who was who', () => {
    const finished = finishedGame(playCells(twoPlayers(), xWins))
    expect(finished?.owners).toEqual([
      { token: TOKEN_X, player: 'cross' },
      { token: TOKEN_O, player: 'circle' },
    ])
    expect(finished?.players.map(({ id }) => id)).toEqual(['cross', 'circle'])
  })

  it('holds the names that were typed', () => {
    const named = room(
      join(room(join(newRoom(), TOKEN_X, 'Anna', 'cross')), TOKEN_O, undefined, 'circle'),
    )
    expect(finishedGame(playCells(named, xWins))?.players).toEqual([
      { id: 'cross', name: 'Anna' },
      { id: 'circle' },
    ])
  })

  it('is told to the players as the id of the game once the archive has it, until a rematch', () => {
    const over = { ...playCells(twoPlayers(), xWins), gameId: 'abcdefghijklmnop' }
    // Not before: the link would lead to a game that isn't there yet.
    expect(stateFor(over, TOKEN_X, 'BCDF', new Set())).not.toHaveProperty('gameId')

    const kept = { ...over, archived: true }
    expect(stateFor(kept, TOKEN_X, 'BCDF', new Set())?.gameId).toBe('abcdefghijklmnop')
    const again = room(rematch(kept, TOKEN_O))
    expect(again.gameId).toBeUndefined()
    expect(again.archived).toBeUndefined()
    expect(stateFor(again, TOKEN_X, 'BCDF', new Set())).not.toHaveProperty('gameId')
  })
})

describe('choosing a shape', () => {
  it('is possible from the first moment, also alone in the room', () => {
    const alone = room(join(newRoom(), TOKEN_X, undefined))
    expect(room(choose(alone, TOKEN_X, 'heart')).seats[0]?.shape).toBe('heart')
  })

  it('can be changed until the game starts', () => {
    let current = room(join(newRoom(), TOKEN_X, undefined, 'cross'))
    current = room(choose(current, TOKEN_X, 'star'))
    expect(current.seats[0]?.shape).toBe('star')
    current = room(join(current, TOKEN_O, undefined))
    current = room(choose(current, TOKEN_X, 'plus'))
    expect(current.seats[0]?.shape).toBe('plus')
  })

  it('is refused for a shape somebody else has, and for someone without a seat', () => {
    expect(choose(twoPlayers(), TOKEN_Z, 'star')).toEqual({ ok: false, error: 'not-joined' })
    expect(choose(undecided(), TOKEN_X, 'cross').ok).toBe(true)
    const one = room(choose(undecided(), TOKEN_X, 'cross'))
    expect(choose(one, TOKEN_O, 'cross')).toEqual({ ok: false, error: 'shape-taken' })
  })

  it('is fine for the shape you already have', () => {
    expect(choose(room(choose(undecided(), TOKEN_X, 'cross')), TOKEN_X, 'cross').ok).toBe(true)
  })

  it('is too late once the game has started, also in later rounds', () => {
    expect(choose(twoPlayers(), TOKEN_X, 'star')).toEqual({ ok: false, error: 'shape-locked' })
    const later = room(rematch(playCells(twoPlayers(), xWins), TOKEN_X))
    expect(choose(later, TOKEN_O, 'star')).toEqual({ ok: false, error: 'shape-locked' })
  })

  it('starts the game when the last seat has chosen', () => {
    const one = room(choose(undecided(), TOKEN_X, 'star'))
    expect(gameOf(one).kind).toBe('choosing')
    const both = room(choose(one, TOKEN_O, 'heart'))
    const game = gameOf(both)
    expect(game.kind === 'game' && game.game.config.players).toEqual(['star', 'heart'])
  })

  it('makes the shapes the players, in the order of the seats and the round', () => {
    const both = room(choose(room(choose(undecided(), TOKEN_X, 'star')), TOKEN_O, 'heart'))
    const first = room(play(both, TOKEN_X, { x: 0, y: 0 }))
    expect(first.moves).toEqual([{ player: 'star', x: 0, y: 0 }])
    expect(play(both, TOKEN_O, { x: 0, y: 0 })).toEqual({ ok: false, error: 'not-your-turn' })
  })
})

describe('joining with a shape', () => {
  it('takes the shape that was asked for, when it is free', () => {
    expect(room(join(newRoom(), TOKEN_X, undefined, 'heart')).seats[0]?.shape).toBe('heart')
  })

  it('leaves the choice to the player when the shape is taken', () => {
    const first = room(join(newRoom(), TOKEN_X, undefined, 'heart'))
    expect(room(join(first, TOKEN_O, undefined, 'heart')).seats[1]?.shape).toBeUndefined()
  })

  it('does not change the shape of a player who comes back with another one', () => {
    const chosen = room(join(newRoom(), TOKEN_X, undefined, 'heart'))
    expect(room(join(chosen, TOKEN_X, undefined, 'star')).seats[0]?.shape).toBe('heart')
  })

  it('gives a player who comes back without a shape the one that was asked for, if free', () => {
    const noShape = room(join(newRoom(), TOKEN_X, undefined))
    expect(room(join(noShape, TOKEN_X, undefined, 'star')).seats[0]?.shape).toBe('star')
  })
})

describe('a room where somebody has not chosen yet', () => {
  it('is choosing: no moves, no rematch, and no game in the state', () => {
    expect(gameOf(undecided()).kind).toBe('choosing')
    expect(play(undecided(), TOKEN_X, { x: 0, y: 0 })).toEqual({ ok: false, error: 'shape-needed' })
    expect(rematch(undecided(), TOKEN_X)).toEqual({ ok: false, error: 'shape-needed' })
    const state = stateFor(undecided(), TOKEN_X, 'BCDF', new Set())
    expect(state).not.toHaveProperty('config')
    expect(state?.moves).toEqual([])
  })

  it('tells everybody which shape each player has so far', () => {
    const one = room(choose(undecided(), TOKEN_X, 'star'))
    expect(stateFor(one, TOKEN_O, 'BCDF', new Set())?.players).toEqual([
      { id: 'X', shape: 'star', connected: false },
      { id: 'O', connected: false },
    ])
  })

  it('is not over, and keeps no game', () => {
    expect(isOver(undecided())).toBe(false)
    expect(finishedGame(undecided())).toBeNull()
  })
})

describe('a room stored before the shapes were chosen', () => {
  const legacy: RoomState = {
    round: 1,
    seats: [
      { token: TOKEN_X, id: 'X', name: 'Anna' },
      { token: TOKEN_O, id: 'O' },
    ],
    moves: [
      { player: 'O', x: 0, y: 0 },
      { player: 'X', x: 1, y: 1 },
    ],
  }

  it('goes on with the cross for the first seat and the circle for the second', () => {
    const upgraded = upgradeRoom(legacy)
    expect(upgraded.seats.map(({ shape }) => shape)).toEqual(['cross', 'circle'])
    expect(upgraded.moves).toEqual([
      { player: 'circle', x: 0, y: 0 },
      { player: 'cross', x: 1, y: 1 },
    ])
    expect(gameOf(upgraded).kind).toBe('game')
    expect(play(upgraded, TOKEN_O, { x: 2, y: 2 }).ok).toBe(true)
  })

  it('leaves a room in the new form as it is', () => {
    const current = room(play(twoPlayers(), TOKEN_X, { x: 1, y: 1 }))
    expect(upgradeRoom(current)).toBe(current)
    const fresh = undecided()
    expect(upgradeRoom(fresh)).toBe(fresh)
  })
})

describe('the field of a room', () => {
  const big = { width: 7, height: 5, winLength: 5 }
  const bigRoom = (): RoomState => {
    const start = newRoom(big)
    return room(
      choose(
        room(
          choose(
            room(join(room(join(start, TOKEN_X, undefined)), TOKEN_O, undefined)),
            TOKEN_X,
            'star',
          ),
        ),
        TOKEN_O,
        'heart',
      ),
    )
  }

  it('is classic when nothing is asked for, and also for a room stored before this', () => {
    expect(fieldOf(newRoom())).toEqual({ width: 3, height: 3, winLength: 3 })
    expect(fieldOf({ round: 0, seats: [], moves: [] })).toEqual({
      width: 3,
      height: 3,
      winLength: 3,
    })
  })

  it('is the one the room was made with, and the game is played on it', () => {
    const current = bigRoom()
    expect(fieldOf(current)).toEqual(big)
    const game = gameOf(current)
    expect(game.kind === 'game' && game.game.config).toMatchObject(big)
    expect(game.kind === 'game' && game.game.cells).toHaveLength(35)
    expect(room(play(current, TOKEN_X, { x: 6, y: 4 })).moves).toEqual([
      { player: 'star', x: 6, y: 4 },
    ])
  })

  it('refuses a move outside the field of this room, and takes one a classic room would refuse', () => {
    expect(play(bigRoom(), TOKEN_X, { x: 7, y: 0 })).toEqual({ ok: false, error: 'out-of-bounds' })
    expect(play(twoPlayers(), TOKEN_X, { x: 6, y: 4 })).toEqual({
      ok: false,
      error: 'out-of-bounds',
    })
  })

  it('is told to the players from the first moment, also before the game', () => {
    const alone = room(join(newRoom(big), TOKEN_X, undefined))
    expect(stateFor(alone, TOKEN_X, 'BCDF', new Set())?.field).toEqual(big)
    expect(stateFor(alone, TOKEN_X, 'BCDF', new Set())).not.toHaveProperty('config')
    expect(stateFor(bigRoom(), TOKEN_O, 'BCDF', new Set())?.config).toMatchObject(big)
  })

  it('stays the same in a rematch', () => {
    let current = bigRoom()
    // Five in a row along the long side wins: (0..4, 0) for the star, the heart plays row 1.
    for (const [token, x, y] of [
      [TOKEN_X, 0, 0],
      [TOKEN_O, 0, 1],
      [TOKEN_X, 1, 0],
      [TOKEN_O, 1, 1],
      [TOKEN_X, 2, 0],
      [TOKEN_O, 2, 1],
      [TOKEN_X, 3, 0],
      [TOKEN_O, 3, 1],
      [TOKEN_X, 4, 0],
    ] as const) {
      current = room(play(current, token, { x, y }))
    }
    expect(isOver(current)).toBe(true)
    const next = room(rematch(current, TOKEN_X))
    expect(fieldOf(next)).toEqual(big)
    expect(next.moves).toEqual([])
  })

  it('is kept in the game that is stored', () => {
    const finished = finishedGame(
      ((): RoomState => {
        let current = bigRoom()
        for (const [token, x, y] of [
          [TOKEN_X, 0, 0],
          [TOKEN_O, 0, 1],
          [TOKEN_X, 1, 0],
          [TOKEN_O, 1, 1],
          [TOKEN_X, 2, 0],
          [TOKEN_O, 2, 1],
          [TOKEN_X, 3, 0],
          [TOKEN_O, 3, 1],
          [TOKEN_X, 4, 0],
        ] as const) {
          current = room(play(current, token, { x, y }))
        }
        return current
      })(),
    )
    expect(finished?.config).toMatchObject(big)
    expect(finished?.result).toEqual({ kind: 'won', winner: 'star' })
  })
})

describe('a room on an outline', () => {
  const { plus } = OUTLINE_FIELDS
  const start = (): RoomState =>
    room(join(room(join(newRoom(plus), TOKEN_X, undefined, 'star')), TOKEN_O, undefined, 'heart'))
  // Five in a row along a bar for the star, the heart plays down the top arm.
  const won = (): RoomState =>
    playCells(start(), [
      [0, 4],
      [3, 0],
      [1, 4],
      [3, 1],
      [2, 4],
      [3, 2],
      [3, 4],
      [4, 0],
      [4, 4],
    ])

  it('tells the players the outline, with the field and with the game', () => {
    const state = stateFor(start(), TOKEN_X, 'BCDF', new Set())
    const read = stateMessageSchema.parse(state)
    expect(read.field).toEqual(plus)
    expect(read.config?.outline).toBe('plus')
  })

  it('refuses a move on a cell that does not exist', () => {
    expect(play(start(), TOKEN_X, { x: 0, y: 0 })).toEqual({ ok: false, error: 'out-of-bounds' })
  })

  it('keeps the outline in the stored game and in a rematch', () => {
    expect(finishedGame(won())?.config.outline).toBe('plus')
    expect(fieldOf(room(rematch(won(), TOKEN_X)))).toEqual(plus)
  })
})

describe('a room for more than two people', () => {
  const TOKENS = ['a'.repeat(20), 'b'.repeat(20), 'c'.repeat(20), 'd'.repeat(20), 'e'.repeat(20)]
  const SHAPES = ['cross', 'circle', 'star', 'heart', 'fort'] as const
  const field = { width: 7, height: 7, winLength: 5 }

  /** A room with this many seats, with this many people in it who have chosen their shapes. */
  function seated(seats: number, people: number, chosen = people): RoomState {
    let current = newRoom(field, seats)
    for (let i = 0; i < people; i++) {
      current = room(join(current, TOKENS[i] ?? '', undefined, i < chosen ? SHAPES[i] : undefined))
    }
    return current
  }

  it('has two seats when nothing is asked for, also for a room from before', () => {
    expect(seatCountOf(newRoom())).toBe(2)
    expect(seatCountOf({ round: 0, seats: [], moves: [] })).toBe(2)
    expect(seatCountOf(newRoom(field, 5))).toBe(5)
  })

  it('seats the people in the order they come, the first two as they always were named', () => {
    expect(seated(5, 5).seats.map(({ id }) => id)).toEqual(['X', 'O', '3', '4', '5'])
  })

  it('refuses somebody new when every seat is taken, and gives a seat back to who has one', () => {
    const full = seated(3, 3)
    expect(join(full, TOKENS[3] ?? '', undefined)).toEqual({ ok: false, error: 'room-full' })
    expect(room(join(full, TOKENS[1] ?? '', undefined)).seats).toHaveLength(3)
  })

  it('waits for every seat to be taken, and for every shape, before the game starts by itself', () => {
    expect(gameOf(seated(3, 2)).kind).toBe('waiting')
    expect(gameOf(seated(3, 3, 2)).kind).toBe('choosing')
    expect(gameOf(seated(3, 3)).kind).toBe('game')
  })

  it('plays with all the shapes, in the order of the seats, and each player moves in turn', () => {
    let current = seated(3, 3)
    const game = gameOf(current)
    expect(game.kind === 'game' && game.game.config.players).toEqual(['cross', 'circle', 'star'])
    current = room(play(current, TOKENS[0] ?? '', { x: 0, y: 0 }))
    expect(play(current, TOKENS[2] ?? '', { x: 1, y: 0 })).toEqual({
      ok: false,
      error: 'not-your-turn',
    })
    current = room(play(current, TOKENS[1] ?? '', { x: 1, y: 0 }))
    current = room(play(current, TOKENS[2] ?? '', { x: 2, y: 0 }))
    current = room(play(current, TOKENS[0] ?? '', { x: 0, y: 1 }))
    expect(current.moves.map(({ player }) => player)).toEqual(['cross', 'circle', 'star', 'cross'])
  })

  it('moves the starting player one seat on in every round, and back round to the first', () => {
    const rotation = (round: number) => {
      const current = { ...seated(3, 3), round }
      const game = gameOf(current)
      return game.kind === 'game' ? game.game.config.players : []
    }
    expect(rotation(0)).toEqual(['cross', 'circle', 'star'])
    expect(rotation(1)).toEqual(['circle', 'star', 'cross'])
    expect(rotation(2)).toEqual(['star', 'cross', 'circle'])
    expect(rotation(3)).toEqual(['cross', 'circle', 'star'])
  })

  it('has a winner who is any of them, and keeps the seats and the field in a rematch', () => {
    let current = seated(3, 3)
    // The star (third seat) plays the top row, the others play elsewhere.
    const turns: [number, number, number][] = [
      [0, 0, 6],
      [1, 1, 6],
      [2, 0, 0],
      [0, 2, 6],
      [1, 3, 6],
      [2, 1, 0],
      [0, 4, 6],
      [1, 5, 6],
      [2, 2, 0],
      [0, 6, 5],
      [1, 6, 4],
      [2, 3, 0],
      [0, 5, 5],
      [1, 5, 4],
      [2, 4, 0],
    ]
    for (const [seat, x, y] of turns) current = room(play(current, TOKENS[seat] ?? '', { x, y }))
    expect(isOver(current)).toBe(true)
    const finished = finishedGame(current)
    expect(finished?.result).toEqual({ kind: 'won', winner: 'star' })
    expect(finished?.players.map(({ id }) => id)).toEqual(['cross', 'circle', 'star'])
    expect(finished?.owners).toHaveLength(3)

    const next = room(rematch(current, TOKENS[1] ?? ''))
    expect(seatCountOf(next)).toBe(3)
    expect(fieldOf(next)).toEqual(field)
    expect(next.seats).toHaveLength(3)
  })

  it('tells the players how many seats there are, taken or not', () => {
    const state = stateFor(seated(5, 2), TOKENS[0] ?? '', 'BCDF', new Set())
    expect(state?.seats).toBe(5)
    expect(state?.players).toHaveLength(2)
  })

  describe('starting the game with the people who are there', () => {
    it('is for the one who made the room, with two or more people who have all chosen', () => {
      const started = room(startGame(seated(5, 3), TOKENS[0] ?? ''))
      expect(started.started).toBe(true)
      const game = gameOf(started)
      expect(game.kind === 'game' && game.game.config.players).toEqual(['cross', 'circle', 'star'])
    })

    it('is not for anybody else', () => {
      expect(startGame(seated(5, 3), TOKENS[1] ?? '')).toEqual({ ok: false, error: 'not-host' })
      expect(startGame(seated(5, 3), TOKENS[4] ?? '')).toEqual({ ok: false, error: 'not-joined' })
    })

    it('is not possible alone, nor while somebody has not chosen a shape', () => {
      expect(startGame(seated(5, 1), TOKENS[0] ?? '')).toEqual({
        ok: false,
        error: 'not-enough-players',
      })
      expect(startGame(seated(5, 3, 2), TOKENS[0] ?? '')).toEqual({
        ok: false,
        error: 'shape-needed',
      })
    })

    it('is not needed, and not possible, once every seat is taken and the game is on', () => {
      expect(startGame(seated(3, 3), TOKENS[0] ?? '')).toEqual({ ok: false, error: 'game-started' })
      expect(startGame(room(startGame(seated(5, 3), TOKENS[0] ?? '')), TOKENS[0] ?? '')).toEqual({
        ok: false,
        error: 'game-started',
      })
    })

    it('closes the room to others, who are told the game has started, but not to those who sit', () => {
      const started = room(startGame(seated(5, 3), TOKENS[0] ?? ''))
      expect(join(started, TOKENS[3] ?? '', undefined)).toEqual({
        ok: false,
        error: 'game-started',
      })
      expect(room(join(started, TOKENS[2] ?? '', undefined)).seats).toHaveLength(3)
    })

    it('keeps the people who played in a rematch, with seats left over', () => {
      let current = room(startGame(seated(5, 3), TOKENS[0] ?? ''))
      expect(isOver(current)).toBe(false)
      // Make the game end quickly: the cross plays the top row with the others elsewhere.
      for (const [seat, x, y] of [
        [0, 0, 0],
        [1, 0, 6],
        [2, 0, 5],
        [0, 1, 0],
        [1, 1, 6],
        [2, 1, 5],
        [0, 2, 0],
        [1, 2, 6],
        [2, 2, 5],
        [0, 3, 0],
        [1, 3, 6],
        [2, 3, 5],
        [0, 4, 0],
      ] as const) {
        current = room(play(current, TOKENS[seat] ?? '', { x, y }))
      }
      expect(isOver(current)).toBe(true)
      const next = room(rematch(current, TOKENS[2] ?? ''))
      expect(next.started).toBe(true)
      expect(gameOf(next).kind).toBe('game')
      expect(join(next, TOKENS[3] ?? '', undefined)).toEqual({ ok: false, error: 'game-started' })
    })
  })
})

describe('leaving after a round', () => {
  const TOKENS = ['a'.repeat(20), 'b'.repeat(20), 'c'.repeat(20)]
  const SHAPES = ['cross', 'circle', 'star'] as const
  const field = { width: 7, height: 7, winLength: 5 }

  function seated(people: number): RoomState {
    let current = newRoom(field, people)
    for (let i = 0; i < people; i++) {
      current = room(join(current, TOKENS[i] ?? '', undefined, SHAPES[i]))
    }
    return current
  }

  /** Every shape plays its own row, in turn, until somebody has five in a row. */
  function playToTheEnd(start: RoomState): RoomState {
    let current = start
    const played = new Map<string, number>()
    for (;;) {
      const game = gameOf(current)
      if (game.kind !== 'game' || game.game.status.kind !== 'playing') return current
      const shape = game.game.status.next
      const row = SHAPES.indexOf(shape as (typeof SHAPES)[number]) * 2
      const count = played.get(shape) ?? 0
      played.set(shape, count + 1)
      const seat = current.seats.find((candidate) => candidate.shape === shape)
      current = room(play(current, seat?.token ?? '', { x: count, y: row }))
    }
  }

  it('is refused before the game, and while a round is on', () => {
    const waiting = room(join(newRoom(field, 3), TOKENS[0] ?? '', undefined, 'cross'))
    expect(leave(waiting, TOKENS[0] ?? '')).toEqual({ ok: false, error: 'game-not-over' })

    const undecidedRoom = room(join(room(join(newRoom(), TOKEN_X, undefined)), TOKEN_O, undefined))
    expect(leave(undecidedRoom, TOKEN_X)).toEqual({ ok: false, error: 'game-not-over' })

    const playing = playCells(twoPlayers(), [[0, 0]])
    expect(leave(playing, TOKEN_X)).toEqual({ ok: false, error: 'game-not-over' })
  })

  it('is refused for somebody without a seat', () => {
    const won = playCells(twoPlayers(), xWins)
    expect(leave(won, TOKEN_Z)).toEqual({ ok: false, error: 'not-joined' })
  })

  it('marks the seat after a won round and after a drawn one, and keeps the round whole', () => {
    for (const cells of [xWins, draw]) {
      const over = playCells(twoPlayers(), cells)
      const gone = room(leave(over, TOKEN_O))
      expect(gone.seats.map(({ id, left }) => [id, left])).toEqual([
        ['X', undefined],
        ['O', 0],
      ])
      expect(presentCount(gone)).toBe(1)
      // The round that was played still has both of its players and the same moves.
      const game = gameOf(gone)
      expect(game.kind === 'game' && game.game.config.players).toEqual(['cross', 'circle'])
      expect(isOver(gone)).toBe(true)
      expect(finishedGame(gone)?.owners.map(({ token }) => token)).toEqual([TOKEN_X, TOKEN_O])
    }
  })

  it('tells the others, and tells nothing to the one who left', () => {
    const gone = room(leave(playCells(twoPlayers(), xWins), TOKEN_O))
    const state = stateFor(gone, TOKEN_X, 'BCDF', new Set([TOKEN_X]))
    expect(state?.players.map(({ id, left }) => [id, left])).toEqual([
      ['X', undefined],
      ['O', true],
    ])
    expect(stateFor(gone, TOKEN_O, 'BCDF', new Set([TOKEN_O]))).toBeNull()
  })

  it('is harmless a second time, and the seat can do nothing any more', () => {
    const gone = room(leave(playCells(twoPlayers(), xWins), TOKEN_O))
    expect(leave(gone, TOKEN_O)).toEqual({ ok: false, error: 'not-joined' })
    expect(rematch(gone, TOKEN_O)).toEqual({ ok: false, error: 'not-joined' })
    expect(choose(gone, TOKEN_O, 'star')).toEqual({ ok: false, error: 'not-joined' })
    expect(play(gone, TOKEN_O, { x: 2, y: 2 })).toEqual({ ok: false, error: 'not-joined' })
  })

  it('refuses the same token joining again, and a new one taking the seat', () => {
    const gone = room(leave(playCells(twoPlayers(), xWins), TOKEN_O))
    expect(join(gone, TOKEN_O, undefined)).toEqual({ ok: false, error: 'left' })
    expect(join(gone, TOKEN_Z, undefined)).toEqual({ ok: false, error: 'room-full' })
  })

  it('makes the room over when fewer than two are left: no rematch', () => {
    const gone = room(leave(playCells(twoPlayers(), xWins), TOKEN_O))
    expect(rematch(gone, TOKEN_X)).toEqual({ ok: false, error: 'room-over' })
  })

  it('goes on with the people who are left, in seat order, in the next round', () => {
    const over = playToTheEnd(seated(3))
    expect(isOver(over)).toBe(true)
    const gone = room(leave(over, TOKENS[1] ?? ''))
    const next = room(rematch(gone, TOKENS[0] ?? ''))
    const game = gameOf(next)
    expect(game.kind).toBe('game')
    const state = stateFor(next, TOKENS[0] ?? '', 'BCDF', new Set())
    expect(state?.config?.players.slice().sort()).toEqual(['cross', 'star'])
    expect(state?.moves).toEqual([])
    // The seat that left stays in the list, so everyone can see who left.
    expect(state?.players.map(({ id, left }) => [id, left])).toEqual([
      ['X', undefined],
      ['O', true],
      ['3', undefined],
    ])
    // The next round is played, and kept, by the two who are left.
    const ended = playToTheEnd(next)
    const finished = finishedGame(ended)
    expect(finished?.players.map(({ id }) => id).sort()).toEqual(['cross', 'star'])
    expect(finished?.owners).toHaveLength(2)
    expect(finished?.owners.map(({ token }) => token)).not.toContain(TOKENS[1])
    // Each owner says the player of its seat, as the archive needs.
    for (const { token, player } of finished?.owners ?? []) {
      expect(ended.seats.find((seat) => seat.token === token)?.shape).toBe(player)
    }
  })

  it('lets the others go on and leave in turn, until nobody is left', () => {
    let current = playToTheEnd(seated(3))
    current = room(leave(current, TOKENS[1] ?? ''))
    expect(presentCount(current)).toBe(2)
    current = playToTheEnd(room(rematch(current, TOKENS[0] ?? '')))
    current = room(leave(current, TOKENS[0] ?? ''))
    expect(rematch(current, TOKENS[2] ?? '')).toEqual({ ok: false, error: 'room-over' })
    current = room(leave(current, TOKENS[2] ?? ''))
    expect(presentCount(current)).toBe(0)
  })

  it('leaves a room stored before this as it was', () => {
    const stored = JSON.parse(JSON.stringify(playCells(twoPlayers(), xWins))) as RoomState
    expect(stored.seats.every((seat) => seat.left === undefined)).toBe(true)
    expect(rematch(stored, TOKEN_X).ok).toBe(true)
  })
})

describe('bots in a room', () => {
  const MAKER = 'm'.repeat(20)
  const GUEST = 'g'.repeat(20)
  const THIRD = 't'.repeat(20)
  const big = { width: 15, height: 15, winLength: 5 }

  /** A room of this many seats on 15 × 15, with its maker in it, who has the cross. */
  function made(seats: number): RoomState {
    return room(join(newRoom(big, seats), MAKER, 'Anna', 'cross'))
  }

  const fixed = () => 0.5

  /** The game to its end: the bots play their own moves, a person the first empty cell. */
  function playOut(start: RoomState): RoomState {
    let current = start
    for (;;) {
      const game = gameOf(current)
      if (game.kind !== 'game' || game.game.status.kind !== 'playing') return current
      const bot = playBot(current, fixed)
      if (bot) {
        current = room(bot)
        continue
      }
      const { next } = game.game.status
      const { width, height } = game.game.config
      const taken = new Set(game.game.moves.map(({ x, y }) => x + y * width))
      const free = Array.from({ length: width * height }, (_, index) => index).find(
        (index) => !taken.has(index),
      )
      const seat = current.seats.find((candidate) => candidate.shape === next)
      const index = free ?? 0
      current = room(
        play(current, seat?.token ?? '', { x: index % width, y: Math.floor(index / width) }),
      )
    }
  }

  it('lets only the one who made the room put a bot on a free seat, before the game', () => {
    const two = room(join(made(4), GUEST, undefined, 'circle'))
    expect(addBot(two, GUEST, '3')).toEqual({ ok: false, error: 'not-host' })
    expect(addBot(two, THIRD, '3')).toEqual({ ok: false, error: 'not-joined' })
    const withBot = room(addBot(two, MAKER, '3'))
    expect(withBot.seats.map(({ id }) => id)).toEqual(['X', 'O', '3'])

    const started = room(startGame(withBot, MAKER))
    expect(addBot(started, MAKER, '4')).toEqual({ ok: false, error: 'game-started' })
    expect(changeBot(started, MAKER, '3', { level: 'hard' })).toEqual({
      ok: false,
      error: 'game-started',
    })
    expect(removeBot(started, MAKER, '3')).toEqual({ ok: false, error: 'game-started' })
  })

  it('gives the first bot Gemiddeld and Gewoon, a later one the level and character of the last', () => {
    const first = room(addBot(made(6), MAKER, 'O'))
    expect(first.seats[1]).toEqual({
      id: 'O',
      ai: { level: 'medium', character: 'balanced' },
      shape: 'circle',
    })
    const changed = room(changeBot(first, MAKER, 'O', { level: 'hard', character: 'wild' }))
    const second = room(addBot(changed, MAKER, '5'))
    expect(second.seats.find(({ id }) => id === '5')).toEqual({
      id: '5',
      ai: { level: 'hard', character: 'wild' },
      shape: 'square',
    })
  })

  it('puts the bot on the seat that was asked for, and a person on the first free one', () => {
    const withBot = room(addBot(made(4), MAKER, '3'))
    const joined = room(join(withBot, GUEST, 'Bo'))
    expect(joined.seats.map(({ id, token }) => [id, token])).toEqual([
      ['X', MAKER],
      ['O', GUEST],
      ['3', undefined],
    ])
    const third = room(join(joined, THIRD, undefined))
    expect(third.seats.map(({ id }) => id)).toEqual(['X', 'O', '3', '4'])
  })

  it('refuses a seat that somebody has just taken, and a seat the room does not have', () => {
    const two = room(join(made(4), GUEST, undefined))
    expect(addBot(two, MAKER, 'O')).toEqual({ ok: false, error: 'seat-taken' })
    expect(addBot(two, MAKER, '5')).toEqual({ ok: false, error: 'invalid-message' })
  })

  it('says the last free seat is taken when somebody has just sat down on it and filled the room', () => {
    const almost = room(addBot(room(join(made(4), GUEST, undefined)), MAKER, '3'))
    const full = room(join(almost, THIRD, undefined))
    expect(gameOf(full).kind).toBe('choosing')
    expect(addBot(full, MAKER, '4')).toEqual({ ok: false, error: 'seat-taken' })
    const chosen = room(choose(room(choose(full, GUEST, 'circle')), THIRD, 'diamond'))
    expect(gameOf(chosen).kind).toBe('game')
    expect(addBot(chosen, MAKER, '4')).toEqual({ ok: false, error: 'seat-taken' })
  })

  it('lets the bots be changed or taken off while somebody in a full room still chooses', () => {
    const full = room(addBot(room(join(made(3), GUEST, undefined)), MAKER, '3'))
    expect(gameOf(full).kind).toBe('choosing')
    const harder = room(changeBot(full, MAKER, '3', { level: 'hard' }))
    expect(harder.seats[2]).toMatchObject({ id: '3', ai: { level: 'hard' } })
    const freed = room(removeBot(harder, MAKER, '3'))
    expect(freed.seats.map(({ id }) => id)).toEqual(['X', 'O'])
    expect(gameOf(freed).kind).toBe('waiting')
  })

  it('refuses a fifth bot', () => {
    let current = room(join(made(8), GUEST, undefined, 'circle'))
    for (const seat of ['3', '4', '5', '6']) current = room(addBot(current, MAKER, seat))
    expect(addBot(current, MAKER, '7')).toEqual({ ok: false, error: 'too-many-bots' })
  })

  it('keeps a seat free for a second person while there is none', () => {
    const one = room(addBot(made(3), MAKER, 'O'))
    expect(addBot(one, MAKER, '3')).toEqual({ ok: false, error: 'not-enough-players' })
    expect(addBot(made(2), MAKER, 'O')).toEqual({ ok: false, error: 'not-enough-players' })
    // With a second person, the bots may take every seat that is left.
    const four = room(join(room(addBot(made(4), MAKER, '4')), GUEST, undefined))
    expect(addBot(four, MAKER, '3').ok).toBe(true)
  })

  it('changes a bot, but not to the shape somebody else has, and takes it off again', () => {
    const withBot = room(addBot(made(3), MAKER, '3'))
    expect(changeBot(withBot, MAKER, '3', { shape: 'cross' })).toEqual({
      ok: false,
      error: 'shape-taken',
    })
    expect(changeBot(withBot, MAKER, 'O', { level: 'easy' })).toEqual({
      ok: false,
      error: 'invalid-message',
    })
    const changed = room(changeBot(withBot, MAKER, '3', { shape: 'heart', character: 'defender' }))
    expect(changed.seats[1]).toEqual({
      id: '3',
      ai: { level: 'medium', character: 'defender' },
      shape: 'heart',
    })
    const removed = room(removeBot(changed, MAKER, '3'))
    expect(removed.seats.map(({ id }) => id)).toEqual(['X'])
    expect(removeBot(removed, MAKER, '3')).toEqual({ ok: false, error: 'invalid-message' })
  })

  it('moves the bot to the next free shape when a person chooses its shape', () => {
    const withBot = room(addBot(made(4), MAKER, '3'))
    const joined = room(join(withBot, GUEST, undefined))
    const chosen = room(choose(joined, GUEST, 'circle'))
    expect(chosen.seats.map(({ shape }) => shape)).toEqual(['cross', 'circle', 'square'])
    // A shape a person has stays theirs.
    expect(choose(chosen, MAKER, 'circle')).toEqual({ ok: false, error: 'shape-taken' })
  })

  it('counts the bots when the game starts, and needs two people besides them', () => {
    const alone = room(addBot(made(4), MAKER, 'O'))
    expect(startGame(alone, MAKER)).toEqual({ ok: false, error: 'not-enough-players' })
    const two = room(join(alone, GUEST, undefined, 'heart'))
    const started = room(startGame(two, MAKER))
    const game = gameOf(started)
    expect(game.kind === 'game' && game.game.config.players).toEqual(['cross', 'circle', 'heart'])
  })

  it('starts by itself when every seat is a bot or a person who has chosen', () => {
    const withBot = room(addBot(made(3), MAKER, '3'))
    const joined = room(join(withBot, GUEST, undefined))
    expect(gameOf(joined).kind).toBe('choosing')
    expect(gameOf(room(choose(joined, GUEST, 'heart'))).kind).toBe('game')
  })

  it("plays the bot's move with the engine, only on its turn, as a move of the game", () => {
    const withBot = room(addBot(made(3), MAKER, '3'))
    const playing = room(choose(room(join(withBot, GUEST, undefined)), GUEST, 'heart'))
    expect(botToMove(playing)).toBeNull()
    expect(playBot(playing, fixed)).toBeNull()
    const afterPeople = playCells(playing, [
      [7, 7],
      [7, 8],
    ])
    expect(botToMove(afterPeople)?.id).toBe('3')
    const played = room(playBot(afterPeople, fixed) ?? { ok: false, error: 'not-your-turn' })
    expect(played.moves).toHaveLength(3)
    expect(played.moves[2]?.player).toBe('circle')
    expect(botToMove(played)).toBeNull()
    // A person can't play the bot's turn.
    expect(play(afterPeople, MAKER, { x: 0, y: 0 })).toEqual({ ok: false, error: 'not-your-turn' })
  })

  it('shows a bot to everybody with its level and character, never as away and without a token', () => {
    const withBot = room(addBot(made(3), MAKER, '3'))
    const state = stateFor(withBot, MAKER, 'BCDF', new Set([MAKER]))
    expect(stateMessageSchema.parse(state).players).toEqual([
      { id: 'X', name: 'Anna', shape: 'cross', connected: true },
      { id: '3', ai: { level: 'medium', character: 'balanced' }, shape: 'circle', connected: true },
    ])
  })

  it('keeps a finished game with the bot as a player with ai, and no owner for it', () => {
    const small = room(join(newRoom(CLASSIC_3, 3), MAKER, undefined, 'cross'))
    const withBot = room(
      changeBot(room(addBot(small, MAKER, '3')), MAKER, '3', { character: 'wild' }),
    )
    const current = playOut(room(choose(room(join(withBot, GUEST, undefined)), GUEST, 'heart')))
    const finished = finishedGame(current)
    // On nine cells a bot plays even-handed, whatever was chosen, and is kept so.
    expect(finished?.players).toEqual([
      { id: 'cross' },
      { id: 'heart' },
      { id: 'circle', ai: { level: 'medium', character: 'balanced' } },
    ])
    expect(finished?.owners).toEqual([
      { token: MAKER, player: 'cross' },
      { token: GUEST, player: 'heart' },
    ])
  })

  it('needs two people for a rematch: bots do not count', () => {
    const withBot = room(addBot(made(3), MAKER, '3'))
    const playing = room(choose(room(join(withBot, GUEST, undefined)), GUEST, 'heart'))
    expect(presentCount(playing)).toBe(2)
    const current = playOut(playing)
    const left = room(leave(current, GUEST))
    expect(presentCount(left)).toBe(1)
    expect(rematch(left, MAKER)).toEqual({ ok: false, error: 'room-over' })
    expect(rematch(current, MAKER).ok).toBe(true)
  })
})

describe('a room for a world', () => {
  const FIELD = { width: 7, height: 7, winLength: 5 }
  const MAP = [
    { code: 'AAA', level: 'easy', character: 'balanced', land: ['BBB'], sea: [] },
    { code: 'BBB', level: 'easy', character: 'balanced', land: ['AAA'], sea: [] },
    { code: 'CCC', level: 'easy', character: 'balanced', land: [], sea: ['DDD'] },
    { code: 'DDD', level: 'easy', character: 'balanced', land: [], sea: ['CCC'] },
    { code: 'EEE', level: 'easy', character: 'balanced', land: [], sea: [] },
  ] as const

  /** Two people with a shape in a room for a world with three seats. */
  function two(): RoomState {
    const first = room(join(newLobbyRoom(FIELD, 3), TOKEN_X, 'Anna', 'cross'))
    return room(join(first, TOKEN_O, undefined, 'circle'))
  }

  it('plays no game, however full it is, and takes no bot', () => {
    const full = room(join(two(), TOKEN_Z, undefined, 'heart'))
    expect(gameOf(full).kind).toBe('waiting')
    expect(stateFor(full, TOKEN_X, 'BCDF', new Set())?.config).toBeUndefined()
    expect(addBot(two(), TOKEN_X, '3')).toEqual({ ok: false, error: 'invalid-message' })
  })

  it('lets each person choose a country that is on the map and that nobody else has', () => {
    const chosen = room(chooseCountry(two(), TOKEN_X, 'AAA', MAP))
    expect(chosen.lobby?.countries).toEqual({ X: 'AAA' })
    expect(chooseCountry(chosen, TOKEN_O, 'AAA', MAP)).toEqual({
      ok: false,
      error: 'country-taken',
    })
    expect(chooseCountry(chosen, TOKEN_O, 'ZZZ', MAP)).toEqual({
      ok: false,
      error: 'invalid-message',
    })
    expect(chooseCountry(chosen, TOKEN_Z, 'BBB', MAP)).toEqual({ ok: false, error: 'not-joined' })
    // Choosing again moves you, and the country you had is free again.
    const moved = room(chooseCountry(chosen, TOKEN_X, 'CCC', MAP))
    expect(room(chooseCountry(moved, TOKEN_O, 'AAA', MAP)).lobby?.countries).toEqual({
      X: 'CCC',
      O: 'AAA',
    })
  })

  it('refuses a country next to another seat country, over land or over sea (#258)', () => {
    const near = { ok: false, error: 'country-near' }
    const land = room(chooseCountry(two(), TOKEN_X, 'AAA', MAP))
    expect(chooseCountry(land, TOKEN_O, 'BBB', MAP)).toEqual(near)
    const sea = room(chooseCountry(two(), TOKEN_X, 'CCC', MAP))
    expect(chooseCountry(sea, TOKEN_O, 'DDD', MAP)).toEqual(near)
    // Countries that don't touch are fine, and a seat can choose its own country again.
    expect(chooseCountry(sea, TOKEN_O, 'AAA', MAP).ok).toBe(true)
    expect(chooseCountry(land, TOKEN_X, 'AAA', MAP).ok).toBe(true)
    // A seat's own country doesn't block it: it can move next to where it was.
    expect(chooseCountry(land, TOKEN_X, 'BBB', MAP).ok).toBe(true)
  })

  it('frees the countries the old one blocked when a seat moves away (#258)', () => {
    const both = room(
      chooseCountry(room(chooseCountry(two(), TOKEN_X, 'AAA', MAP)), TOKEN_O, 'CCC', MAP),
    )
    expect(chooseCountry(both, TOKEN_O, 'BBB', MAP)).toEqual({ ok: false, error: 'country-near' })
    const moved = room(chooseCountry(both, TOKEN_X, 'EEE', MAP))
    expect(chooseCountry(moved, TOKEN_O, 'BBB', MAP).ok).toBe(true)
  })

  it('decides two near picks in the order they come: the second is refused (#258)', () => {
    const first = room(chooseCountry(two(), TOKEN_X, 'AAA', MAP))
    expect(chooseCountry(first, TOKEN_O, 'BBB', MAP)).toEqual({ ok: false, error: 'country-near' })
    expect(first.lobby?.countries).toEqual({ X: 'AAA' })
  })

  it('refuses to start when the chosen countries are neighbours (#258)', () => {
    const near = room(chooseCountry(two(), TOKEN_X, 'NLD'))
    const both = {
      ...near,
      lobby: { ...near.lobby, countries: { X: 'NLD', O: 'BEL' } },
    } as RoomState
    expect(startGame(both, TOKEN_X)).toEqual({ ok: false, error: 'country-near' })
    const apart = {
      ...near,
      lobby: { ...near.lobby, countries: { X: 'NLD', O: 'ESP' } },
    } as RoomState
    expect(startGame(apart, TOKEN_X).ok).toBe(true)
  })

  it('knows the countries of the game, and no country in a room for a game', () => {
    expect(chooseCountry(two(), TOKEN_X, 'NLD').ok).toBe(true)
    expect(chooseCountry(two(), TOKEN_X, 'OUT')).toEqual({ ok: false, error: 'invalid-message' })
    expect(chooseCountry(twoPlayers(), TOKEN_X, 'NLD')).toEqual({
      ok: false,
      error: 'invalid-message',
    })
  })

  it('starts only for the first seat, with two people who each have a shape and a country', () => {
    const alone = room(join(newLobbyRoom(FIELD, 3), TOKEN_X, 'Anna', 'cross'))
    expect(startGame(room(chooseCountry(alone, TOKEN_X, 'AAA', MAP)), TOKEN_X)).toEqual({
      ok: false,
      error: 'not-enough-players',
    })
    const one = room(chooseCountry(two(), TOKEN_X, 'AAA', MAP))
    expect(startGame(one, TOKEN_X)).toEqual({ ok: false, error: 'country-needed' })
    expect(sharedWorldOf(one)).toBeNull()
    const both = room(chooseCountry(one, TOKEN_O, 'CCC', MAP))
    expect(startGame(both, TOKEN_O)).toEqual({ ok: false, error: 'not-host' })
    const noShape = room(join(both, TOKEN_Z, undefined))
    expect(startGame(noShape, TOKEN_X)).toEqual({ ok: false, error: 'shape-needed' })

    const starting = room(startGame(both, TOKEN_X))
    expect(starting.lobby?.starting).toBe(true)
    expect(sharedWorldOf(starting)).toEqual({
      map: 'europe',
      field: FIELD,
      players: [
        { token: TOKEN_X, name: 'Anna', shape: 'cross', country: 'AAA' },
        { token: TOKEN_O, name: '', shape: 'circle', country: 'CCC' },
      ],
    })
    expect(startGame(starting, TOKEN_X)).toEqual({ ok: false, error: 'game-started' })
    expect(join(starting, TOKEN_Z, undefined)).toEqual({ ok: false, error: 'game-started' })
    expect(chooseCountry(starting, TOKEN_O, 'AAA', MAP)).toEqual({
      ok: false,
      error: 'game-started',
    })
    expect(choose(starting, TOKEN_O, 'heart')).toEqual({ ok: false, error: 'shape-locked' })
  })

  it('tells the id of the world once it is made, and opens again when it could not be', () => {
    const chosen = room(
      chooseCountry(room(chooseCountry(two(), TOKEN_X, 'AAA', MAP)), TOKEN_O, 'CCC', MAP),
    )
    const starting = room(startGame(chosen, TOKEN_X))
    expect(stateFor(starting, TOKEN_O, 'BCDF', new Set())?.lobby).toEqual({
      map: 'europe',
      countries: { X: 'AAA', O: 'CCC' },
    })
    const made = worldMade(starting, 'w'.repeat(16))
    const state = stateFor(made, TOKEN_O, 'BCDF', new Set())
    expect(state?.lobby).toEqual({
      map: 'europe',
      countries: { X: 'AAA', O: 'CCC' },
      world: 'w'.repeat(16),
    })
    expect(stateMessageSchema.safeParse(state).success).toBe(true)
    expect(join(made, TOKEN_Z, undefined)).toEqual({ ok: false, error: 'game-started' })
    // A world that is there stays there.
    expect(worldFailed(made)).toBe(made)
    const again = worldFailed(starting)
    expect(again.lobby).toEqual({ map: 'europe', countries: { X: 'AAA', O: 'CCC' } })
    expect(startGame(again, TOKEN_X).ok).toBe(true)
  })

  /** Two people with a shape in a room for a world on Asia. */
  function inAsia(): RoomState {
    const first = room(join(newLobbyRoom(FIELD, 2, 'asia'), TOKEN_X, 'Anna', 'cross'))
    return room(join(first, TOKEN_O, undefined, 'circle'))
  }

  it('checks the countries on its own map, and makes the world on it (#182)', () => {
    // The Netherlands isn't in Asia; Turkey is on both maps.
    expect(chooseCountry(inAsia(), TOKEN_X, 'NLD')).toEqual({
      ok: false,
      error: 'invalid-message',
    })
    const japan = room(chooseCountry(inAsia(), TOKEN_X, 'JPN'))
    const both = room(chooseCountry(japan, TOKEN_O, 'TUR'))
    expect(stateFor(both, TOKEN_O, 'BCDF', new Set())?.lobby).toEqual({
      map: 'asia',
      countries: { X: 'JPN', O: 'TUR' },
    })
    const starting = room(startGame(both, TOKEN_X))
    expect(sharedWorldOf(starting)?.map).toBe('asia')
    // Made or not, the room stays on its map.
    expect(worldMade(starting, 'w'.repeat(16)).lobby?.map).toBe('asia')
    expect(worldFailed(starting).lobby?.map).toBe('asia')
  })

  it('keeps an easier world through the lobby, the start and a failed start, and hands it to the world', () => {
    const lobby = room(join(newLobbyRoom(FIELD, 2, 'asia', true), TOKEN_X, 'Anna', 'cross'))
    const two = room(join(lobby, TOKEN_O, undefined, 'circle'))
    const chosen = room(chooseCountry(room(chooseCountry(two, TOKEN_X, 'TUR')), TOKEN_O, 'JPN'))
    const starting = room(startGame(chosen, TOKEN_X))
    expect(sharedWorldOf(starting)?.easier).toBe(true)
    expect(stateFor(starting, TOKEN_O, 'BCDF', new Set())?.lobby?.easier).toBe(true)
    expect(worldFailed(starting).lobby?.easier).toBe(true)
    expect(worldMade(starting, 'w'.repeat(16)).lobby?.easier).toBe(true)
    // A room that didn't ask for it has no `easier` anywhere.
    const plain = room(join(newLobbyRoom(FIELD, 2, 'asia'), TOKEN_X, 'Anna', 'cross'))
    expect(plain.lobby).not.toHaveProperty('easier')
    expect(newHouseLobbyRoom(FIELD, [], 'cor', 'asia', true).lobby?.easier).toBe(true)
  })

  it('lets both halves of Eurasia choose a country and makes the world on it', () => {
    const lobby = room(join(newLobbyRoom(FIELD, 2, 'eurasia'), TOKEN_X, 'Anna', 'cross'))
    const two = room(join(lobby, TOKEN_O, undefined, 'circle'))
    const netherlands = room(chooseCountry(two, TOKEN_X, 'NLD'))
    const both = room(chooseCountry(netherlands, TOKEN_O, 'JPN'))
    const starting = room(startGame(both, TOKEN_X))
    expect(sharedWorldOf(starting)?.map).toBe('eurasia')
    expect(worldMade(starting, 'w'.repeat(16)).lobby?.map).toBe('eurasia')
  })

  it('seats sixteen in a lobby on Eurasia, all choose a country and the first seat starts (#281)', () => {
    // 7 × 7 takes nine in a game: a world's room doesn't count the field.
    const tokens = SHAPE_IDS.slice(0, 16).map((shape) => `token-of-${shape}-0000`)
    let lobby = newLobbyRoom(FIELD, 16, 'eurasia')
    tokens.forEach((token, index) => {
      lobby = room(join(lobby, token, `P${String(index)}`, SHAPE_IDS[index]))
    })
    expect(lobby.seats).toHaveLength(16)
    expect(join(lobby, 'token-of-a-late-one', 'Late', SHAPE_IDS[16])).toEqual({
      ok: false,
      error: 'room-full',
    })
    // Whoever chooses next gets a country that doesn't touch the others: always one is left.
    const map = WORLD_MAPS.eurasia
    const starts: string[] = []
    for (const token of tokens) {
      const country = map.find(
        ({ code }) => !starts.includes(code) && nearbyStart(map, code, starts) === null,
      )
      if (!country) throw new Error('no country left')
      lobby = room(chooseCountry(lobby, token, country.code))
      starts.push(country.code)
    }
    const [first, second] = starts
    expect(chooseCountry(lobby, tokens[1] ?? '', first ?? '')).toEqual({
      ok: false,
      error: 'country-taken',
    })
    expect(second).toBeDefined()
    const starting = room(startGame(lobby, tokens[0] ?? ''))
    expect(sharedWorldOf(starting)?.players.map(({ country }) => country)).toEqual(starts)
    expect(sharedWorldOf(starting)?.map).toBe('eurasia')
  })

  it('is on Europe when it was kept before rooms named their map', () => {
    const old = two()
    if (old.lobby) delete old.lobby.map
    expect(chooseCountry(old, TOKEN_X, 'JPN')).toEqual({ ok: false, error: 'invalid-message' })
    const chosen = room(chooseCountry(room(chooseCountry(old, TOKEN_X, 'NLD')), TOKEN_O, 'ESP'))
    expect(stateFor(chosen, TOKEN_O, 'BCDF', new Set())?.lobby?.map).toBe('europe')
    expect(sharedWorldOf(room(startGame(chosen, TOKEN_X)))?.map).toBe('europe')
  })
})

describe('somebody new to a room of a house', () => {
  const room = newHouseRoom(
    { width: 3, height: 3, winLength: 3 },
    [
      { token: 'anna', name: 'Anna', shape: 'cross' },
      { token: 'bas', name: 'Bas', shape: 'circle' },
    ],
    '123456',
  )

  it('is somebody with neither a seat nor a place as a guest, who the house is asked about', () => {
    expect(newToHouseRoom(room, 'anna')).toBe(false)
    expect(newToHouseRoom(room, 'cor')).toBe(true)
    const watched = join(room, 'cor', 'Cor', 'moon')
    expect(watched.ok && newToHouseRoom(watched.room, 'cor')).toBe(false)
  })

  it('is nobody in the lobby of a world, which has no game to watch and lets nobody new in', () => {
    const lobby = newHouseLobbyRoom(
      { width: 9, height: 9, winLength: 5 },
      [
        { token: 'anna', name: 'Anna', shape: 'cross' },
        { token: 'bas', name: 'Bas', shape: 'circle' },
      ],
      '123456',
    )
    expect(lobby.lobby?.map).toBe('europe')
    expect(newToHouseRoom(lobby, 'cor')).toBe(false)
    expect(join(lobby, 'cor', 'Cor', 'moon')).toEqual({ ok: false, error: 'room-full' })
  })

  it('is nobody in a room without a house, which asks nobody', () => {
    expect(newToHouseRoom(newRoom(CLASSIC_3), 'cor')).toBe(false)
  })
})

describe('a room of a house with bots', () => {
  const room = newHouseRoom(
    { width: 7, height: 7, winLength: 5 },
    [
      { token: 'anna', name: 'Anna', shape: 'heart' },
      { token: 'bas', name: 'Bas', shape: 'star' },
      { ai: { level: 'easy', character: 'wild' }, shape: 'circle' },
    ],
    '123456',
  )

  it('seats the bots after the people, and they play their turn', () => {
    expect(room.seats).toEqual([
      { token: 'anna', id: 'X', name: 'Anna', shape: 'heart' },
      { token: 'bas', id: 'O', name: 'Bas', shape: 'star' },
      { id: '3', ai: { level: 'easy', character: 'wild' }, shape: 'circle' },
    ])
    expect(gameOf(room).kind).toBe('game')
    const first = play(room, 'anna', { x: 3, y: 3 })
    const second = first.ok ? play(first.room, 'bas', { x: 0, y: 0 }) : first
    if (!second.ok) throw new Error(second.error)
    expect(botToMove(second.room)?.shape).toBe('circle')
    const third = playBot(second.room, () => 0.5)
    expect(third?.ok && third.room.moves.at(-1)?.player).toBe('circle')
  })

  it('lets nobody add, change or remove a bot once it is made', () => {
    expect(addBot(room, 'anna', '4')).toEqual({ ok: false, error: 'invalid-message' })
    expect(changeBot(room, 'anna', '3', { level: 'hard' })).toEqual({
      ok: false,
      error: 'game-started',
    })
    expect(removeBot(room, 'anna', '3')).toEqual({ ok: false, error: 'game-started' })
  })
})
