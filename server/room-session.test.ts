import { describe, expect, it } from 'vitest'
import { replayGame } from '../shared/game/index.ts'
import type { ServerMessage, StateMessage } from '../shared/protocol.ts'
import { INVITATION_MS } from '../shared/house.ts'
import { storedGameSchema } from '../shared/protocol.ts'
import type { SharedWorld } from '../shared/world-protocol.ts'
import {
  AWAY_MS,
  newHouseLobbyRoom,
  newHouseRoom,
  newLobbyRoom,
  newRoom,
  newWorldRoom,
} from './room-logic.ts'
import type { Finished, RoomState } from './room-logic.ts'
import {
  CLOSE_LEFT,
  CLOSE_REPLACED,
  CLOSE_ROOM_FULL,
  CLOSE_UNKNOWN_ROOM,
  RoomSession,
} from './room-session.ts'
import type { Host, RoomReport } from './room-session.ts'

const TOKEN_X = 'x'.repeat(20)
const TOKEN_O = 'o'.repeat(20)
const TOKEN_Z = 'z'.repeat(20)
const TOKEN_W = 'w'.repeat(20)

/** A room's host in memory: the sockets are a list, what a player is sent is written down. */
class FakeHost implements Host {
  code = 'BCDF'
  room: RoomState | null = newRoom()
  touched = 0
  removed = 0
  /** The clock of the room: a test sets it, and moves it on. */
  time = 1_000
  /** What `random` gives: the middle, so that a pause is as long as its middle. */
  chance = 0.5
  readonly archived: { id: string; game: Finished }[] = []
  readonly reports: RoomReport[] = []
  private ids = 0
  readonly sockets_ = new Map<string, { token: string | null; open: boolean }>()
  readonly sent: { id: string; message: ServerMessage }[] = []
  readonly closes: { id: string; code: number; reason: string }[] = []

  load() {
    return this.room
  }
  save(room: RoomState) {
    this.room = room
  }
  sockets() {
    return [...this.sockets_].map(([id, { token, open }]) => ({ id, token, open }))
  }
  attach(id: string, token: string) {
    const socket = this.sockets_.get(id)
    if (socket) socket.token = token
  }
  send(id: string, message: ServerMessage) {
    this.sent.push({ id, message })
  }
  close(id: string, code: number, reason: string) {
    this.closes.push({ id, code, reason })
    const socket = this.sockets_.get(id)
    if (socket) socket.open = false
  }
  touch() {
    this.touched++
  }
  now() {
    return this.time
  }
  random() {
    return this.chance
  }
  remove() {
    this.removed++
  }
  newGameId() {
    return `game-${(++this.ids).toString()}`
  }
  archive(id: string, game: Finished) {
    this.archived.push({ id, game })
  }
  report(report: RoomReport) {
    this.reports.push(report)
  }
  /** The worlds this room asked for; `world` is what the next one answers (null: it can't be made). */
  readonly worlds: SharedWorld[] = []
  world: string | null = 'world-1'
  makeWorld(settings: SharedWorld) {
    this.worlds.push(settings)
    return Promise.resolve(this.world)
  }

  /** The socket is gone, as when a phone loses its connection. */
  drop(id: string) {
    const socket = this.sockets_.get(id)
    if (socket) socket.open = false
  }
  /** A new socket, as when a browser connects, before it has said anything. */
  connect(id: string) {
    this.sockets_.set(id, { token: null, open: true })
  }
  /** The messages one socket got, without the ones from before. */
  received(id: string): ServerMessage[] {
    return this.sent.filter((entry) => entry.id === id).map((entry) => entry.message)
  }
  lastState(id: string): StateMessage {
    const last = this.received(id)
      .filter((message) => message.type === 'state')
      .at(-1)
    if (!last) throw new Error(`${id} got no state`)
    return last
  }
}

const say = (session: RoomSession, id: string, message: unknown) => {
  void session.message(id, JSON.stringify(message))
}

/** Says something and waits for what the room does with it: making a world takes a moment. */
const saying = (session: RoomSession, id: string, message: unknown) =>
  Promise.resolve(session.message(id, JSON.stringify(message)))

/** A room with two players on sockets "a" (seat X) and "b" (seat O), who have not chosen yet. */
function seated() {
  const host = new FakeHost()
  const session = new RoomSession(host)
  host.connect('a')
  host.connect('b')
  say(session, 'a', { type: 'join', token: TOKEN_X, name: 'Anna' })
  say(session, 'b', { type: 'join', token: TOKEN_O })
  host.sent.length = 0
  return { host, session }
}

/** The same room once "a" has chosen the cross and "b" the circle: the game is on. */
function started() {
  const setup = seated()
  say(setup.session, 'a', { type: 'choose', shape: 'cross' })
  say(setup.session, 'b', { type: 'choose', shape: 'circle' })
  setup.host.sent.length = 0
  return setup
}

describe('a message that is no good', () => {
  it('gets an error, and nobody else hears about it', () => {
    const { host, session } = started()
    void session.message('a', 'not json')
    void session.message('a', JSON.stringify({ type: 'move', x: 9, y: 9 + 100 }))
    expect(host.received('a')).toEqual([
      { type: 'error', error: 'invalid-message' },
      { type: 'error', error: 'invalid-message' },
    ])
    expect(host.received('b')).toEqual([])
  })

  it('closes the socket when the room is gone', () => {
    const host = new FakeHost()
    host.room = null
    host.connect('a')
    say(new RoomSession(host), 'a', { type: 'join', token: TOKEN_X })
    expect(host.closes).toEqual([{ id: 'a', code: CLOSE_UNKNOWN_ROOM, reason: 'unknown-room' }])
  })
})

describe('joining', () => {
  it('seats the first player, who gets the state, alone in the room', () => {
    const host = new FakeHost()
    const session = new RoomSession(host)
    host.connect('a')
    say(session, 'a', { type: 'join', token: TOKEN_X, name: 'Anna' })

    expect(host.received('a')).toHaveLength(1)
    expect(host.lastState('a')).toMatchObject({
      code: 'BCDF',
      you: 'X',
      players: [{ id: 'X', name: 'Anna', connected: true }],
      moves: [],
    })
    expect(host.touched).toBeGreaterThan(0)
  })

  it('tells both players when the second one joins, each one who they are', () => {
    const host = new FakeHost()
    const session = new RoomSession(host)
    host.connect('a')
    host.connect('b')
    say(session, 'a', { type: 'join', token: TOKEN_X })
    say(session, 'b', { type: 'join', token: TOKEN_O })

    expect(host.lastState('a')).toMatchObject({ you: 'X' })
    expect(host.lastState('b')).toMatchObject({ you: 'O' })
    for (const id of ['a', 'b']) {
      expect(host.lastState(id).players).toEqual([
        { id: 'X', connected: true },
        { id: 'O', connected: true },
      ])
    }
  })

  it('refuses a third player with an error and closes their socket, and nobody else notices', () => {
    const { host, session } = started()
    host.connect('c')
    say(session, 'c', { type: 'join', token: TOKEN_Z })

    expect(host.received('c')).toEqual([{ type: 'error', error: 'room-full' }])
    expect(host.closes).toEqual([{ id: 'c', code: CLOSE_ROOM_FULL, reason: 'room-full' }])
    expect(host.received('a')).toEqual([])
    expect(host.received('b')).toEqual([])
  })

  it('does not let a socket that has not joined play', () => {
    const { host, session } = started()
    host.connect('c')
    say(session, 'c', { type: 'move', x: 0, y: 0 })
    expect(host.received('c')).toEqual([{ type: 'error', error: 'not-joined' }])
  })
})

describe('choosing a shape', () => {
  it('shows the choice to both players, and starts the game when the last one has chosen', () => {
    const { host, session } = seated()
    say(session, 'a', { type: 'choose', shape: 'star' })
    for (const id of ['a', 'b']) {
      expect(host.lastState(id).players[0]).toMatchObject({ id: 'X', shape: 'star' })
      expect(host.lastState(id)).not.toHaveProperty('config')
    }

    say(session, 'b', { type: 'choose', shape: 'heart' })
    for (const id of ['a', 'b']) {
      expect(host.lastState(id).config?.players).toEqual(['star', 'heart'])
    }
  })

  it('is refused for a shape that is taken, and the sender alone hears about it', () => {
    const { host, session } = seated()
    say(session, 'a', { type: 'choose', shape: 'star' })
    host.sent.length = 0
    say(session, 'b', { type: 'choose', shape: 'star' })
    expect(host.received('b')).toEqual([{ type: 'error', error: 'shape-taken' }])
    expect(host.received('a')).toEqual([])
  })

  it('is refused for a shape that does not exist', () => {
    const { host, session } = seated()
    say(session, 'a', { type: 'choose', shape: 'banana' })
    expect(host.received('a')).toEqual([{ type: 'error', error: 'invalid-message' }])
  })

  it('is refused once the game has started', () => {
    const { host, session } = started()
    say(session, 'a', { type: 'choose', shape: 'star' })
    expect(host.received('a')).toEqual([{ type: 'error', error: 'shape-locked' }])
  })

  it('does not let a move or a rematch happen before everybody has chosen', () => {
    const { host, session } = seated()
    say(session, 'a', { type: 'move', x: 0, y: 0 })
    say(session, 'a', { type: 'rematch' })
    expect(host.received('a')).toEqual([
      { type: 'error', error: 'shape-needed' },
      { type: 'error', error: 'shape-needed' },
    ])
  })

  it('takes the shape a browser had last time when it joins, if it is free', () => {
    const host = new FakeHost()
    const session = new RoomSession(host)
    host.connect('a')
    host.connect('b')
    say(session, 'a', { type: 'join', token: TOKEN_X, shape: 'heart' })
    say(session, 'b', { type: 'join', token: TOKEN_O, shape: 'heart' })
    expect(host.lastState('b').players).toMatchObject([{ shape: 'heart' }, {}])
    expect(host.lastState('b').players[1]).not.toHaveProperty('shape')
  })

  it('is kept when a player goes away and comes back', () => {
    const { host, session } = seated()
    say(session, 'a', { type: 'choose', shape: 'star' })
    host.drop('a')
    host.connect('a2')
    say(session, 'a2', { type: 'join', token: TOKEN_X })
    expect(host.lastState('a2').players[0]).toMatchObject({ id: 'X', shape: 'star' })
  })
})

describe('playing', () => {
  it('shows a valid move to both players', () => {
    const { host, session } = started()
    say(session, 'a', { type: 'move', x: 1, y: 1 })
    for (const id of ['a', 'b']) {
      expect(host.lastState(id).moves).toEqual([{ player: 'cross', x: 1, y: 1 }])
    }
  })

  it('tells only the one who sent a refused move', () => {
    const { host, session } = started()
    say(session, 'b', { type: 'move', x: 0, y: 0 })
    expect(host.received('b')).toEqual([{ type: 'error', error: 'not-your-turn' }])
    expect(host.received('a')).toEqual([])
    expect(host.room?.moves).toEqual([])
  })

  it('plays a whole game to a win that both players see', () => {
    const { host, session } = started()
    const turns = [
      ['a', 0, 0],
      ['b', 0, 1],
      ['a', 1, 0],
      ['b', 1, 1],
      ['a', 2, 0],
    ] as const
    for (const [id, x, y] of turns) say(session, id, { type: 'move', x, y })

    for (const id of ['a', 'b']) {
      const state = host.lastState(id)
      if (!state.config) throw new Error('the game has not started')
      const replayed = replayGame(state.config, state.moves)
      expect(replayed.ok && replayed.state.status).toMatchObject({ kind: 'won', winner: 'cross' })
    }
    say(session, 'b', { type: 'move', x: 2, y: 2 })
    expect(host.received('b').at(-1)).toEqual({ type: 'error', error: 'game-over' })
  })

  it('saves every change, so a room that went to sleep knows the game', () => {
    const { host, session } = started()
    say(session, 'a', { type: 'move', x: 2, y: 2 })
    expect(host.room?.moves).toEqual([{ player: 'cross', x: 2, y: 2 }])
  })
})

describe('keeping a finished game', () => {
  const WIN_FOR_X = [
    ['a', 0, 0],
    ['b', 0, 1],
    ['a', 1, 0],
    ['b', 1, 1],
    ['a', 2, 0],
  ] as const
  /** All nine cells filled and no line for either player. */
  const DRAW = [
    ['a', 0, 0],
    ['b', 1, 0],
    ['a', 2, 0],
    ['b', 0, 1],
    ['a', 2, 1],
    ['b', 2, 2],
    ['a', 1, 2],
  ] as const

  function play(
    setup: ReturnType<typeof started>,
    turns: readonly (readonly [string, number, number])[],
  ) {
    for (const [id, x, y] of turns) say(setup.session, id, { type: 'move', x, y })
  }

  it('does not keep a game that is still going', () => {
    const setup = started()
    play(setup, WIN_FOR_X.slice(0, 4))
    expect(setup.host.archived).toEqual([])
    expect(setup.host.lastState('a').gameId).toBeUndefined()
  })

  it('keeps a won game once, with who played and how it ended', () => {
    const setup = started()
    play(setup, WIN_FOR_X)

    expect(setup.host.archived).toHaveLength(1)
    const [{ id, game }] = setup.host.archived as [{ id: string; game: Finished }]
    expect(game).toMatchObject({
      players: [{ id: 'cross', name: 'Anna' }, { id: 'circle' }],
      result: { kind: 'won', winner: 'cross' },
      owners: [
        { token: TOKEN_X, player: 'cross' },
        { token: TOKEN_O, player: 'circle' },
      ],
    })
    const replayed = replayGame(game.config, game.moves)
    expect(replayed.ok && replayed.state.status.kind).toBe('won')
    // The players are told where the game is kept only when the archive says it has it.
    expect(setup.host.lastState('a').gameId).toBeUndefined()
    setup.session.archived(id)
    expect(setup.host.lastState('a').gameId).toBe(id)
    expect(setup.host.lastState('b').gameId).toBe(id)
    expect(setup.host.archived).toHaveLength(1)
  })

  it('does not tell a game that is archived after a rematch, or one it does not know', () => {
    const setup = started()
    play(setup, WIN_FOR_X)
    const [{ id }] = setup.host.archived as [{ id: string; game: Finished }]
    say(setup.session, 'b', { type: 'rematch' })
    setup.host.sent.length = 0

    setup.session.archived(id)
    setup.session.archived('some-other-game')
    expect(setup.host.sent).toEqual([])
    expect(setup.host.room?.archived).toBeUndefined()
  })

  it('tells nobody twice that the archive has the game', () => {
    const setup = started()
    play(setup, WIN_FOR_X)
    const [{ id }] = setup.host.archived as [{ id: string; game: Finished }]
    setup.session.archived(id)
    setup.host.sent.length = 0
    setup.session.archived(id)
    expect(setup.host.sent).toEqual([])
  })

  it('keeps a drawn game, also when it ends with cells left', () => {
    const setup = started()
    play(setup, DRAW)
    expect(setup.host.archived).toHaveLength(1)
    expect(setup.host.archived[0]?.game.result).toEqual({ kind: 'draw' })
    expect(setup.host.archived[0]?.game.moves).toHaveLength(7)
  })

  it('refuses a move on a game that is drawn with cells left, as after a win', () => {
    const setup = started()
    play(setup, DRAW)
    say(setup.session, 'b', { type: 'move', x: 1, y: 1 })
    expect(setup.host.archived).toHaveLength(1)
    expect(setup.host.sent.at(-1)?.message).toMatchObject({ type: 'error', error: 'game-over' })
  })

  it('keeps it also when the opponent has lost the connection by then', () => {
    const setup = started()
    play(setup, WIN_FOR_X.slice(0, 4))
    setup.host.drop('b')
    play(setup, WIN_FOR_X.slice(4))
    expect(setup.host.archived).toHaveLength(1)
  })

  it('does not keep it again for a move after the end, a rematch or a player who comes back', () => {
    const setup = started()
    play(setup, WIN_FOR_X)
    say(setup.session, 'b', { type: 'move', x: 2, y: 2 })
    setup.host.connect('b2')
    say(setup.session, 'b2', { type: 'join', token: TOKEN_O })
    expect(setup.host.archived).toHaveLength(1)

    say(setup.session, 'b', { type: 'rematch' })
    expect(setup.host.archived).toHaveLength(1)
    expect(setup.host.lastState('a').gameId).toBeUndefined()
  })

  it('keeps every round of the evening as a game of its own', () => {
    const setup = started()
    play(setup, WIN_FOR_X)
    say(setup.session, 'a', { type: 'rematch' })
    // The other one starts the second round.
    play(setup, [
      ['b', 0, 0],
      ['a', 0, 1],
      ['b', 1, 0],
      ['a', 1, 1],
      ['b', 2, 0],
    ])
    expect(setup.host.archived.map(({ id }) => id)).toEqual(['game-1', 'game-2'])
    expect(setup.host.archived[1]?.game.result).toEqual({ kind: 'won', winner: 'circle' })
  })

  it('drops a game that nobody finishes', () => {
    const setup = started()
    play(setup, WIN_FOR_X.slice(0, 3))
    setup.host.drop('a')
    setup.host.drop('b')
    setup.session.closed()
    expect(setup.host.archived).toEqual([])
  })
})

describe('how long a game takes', () => {
  const WIN = [
    ['a', 0, 0],
    ['b', 0, 1],
    ['a', 1, 0],
    ['b', 1, 1],
    ['a', 2, 0],
  ] as const

  it('is known from the first move: the game remembers when it was played', () => {
    const { host, session } = started()
    host.time = 5_000
    say(session, 'a', { type: 'move', x: 0, y: 0 })
    expect(host.room?.startedAt).toBe(5_000)
  })

  it('does not change with the moves after the first', () => {
    const { host, session } = started()
    host.time = 5_000
    say(session, 'a', { type: 'move', x: 0, y: 0 })
    host.time = 9_000
    say(session, 'b', { type: 'move', x: 1, y: 1 })
    expect(host.room?.startedAt).toBe(5_000)
  })

  it('is not set by a move that is refused, nor before any move', () => {
    const { host, session } = started()
    expect(host.room?.startedAt).toBeUndefined()
    say(session, 'b', { type: 'move', x: 0, y: 0 })
    expect(host.room?.startedAt).toBeUndefined()
  })

  it('is kept with the game, with the moment it was won', () => {
    const { host, session } = started()
    host.time = 5_000
    for (const [id, x, y] of WIN) {
      say(session, id, { type: 'move', x, y })
      host.time += 1_000
    }
    expect(host.archived).toHaveLength(1)
    expect(host.archived[0]?.game.startedAt).toBe(5_000)
  })

  it('starts again with the first move of the next round', () => {
    const { host, session } = started()
    host.time = 5_000
    for (const [id, x, y] of WIN) say(session, id, { type: 'move', x, y })
    say(session, 'b', { type: 'rematch' })
    expect(host.room?.startedAt).toBeUndefined()

    host.time = 70_000
    say(session, 'b', { type: 'move', x: 1, y: 1 })
    expect(host.room?.startedAt).toBe(70_000)
  })
})

describe('a room with more seats than people', () => {
  /** A room of four seats in which Anna (a, who made it), Bo (b) and Cas (c) have sat down. */
  function room4() {
    const host = new FakeHost()
    host.room = newRoom({ width: 7, height: 7, winLength: 5 }, 4)
    const session = new RoomSession(host)
    for (const [id, token] of [
      ['a', TOKEN_X],
      ['b', TOKEN_O],
      ['c', TOKEN_Z],
    ] as const) {
      host.connect(id)
      say(session, id, { type: 'join', token })
    }
    host.sent.length = 0
    return { host, session }
  }

  it('does not start by itself while a seat is free, and tells everybody how many there are', () => {
    const { host, session } = room4()
    for (const [id, shape] of [
      ['a', 'cross'],
      ['b', 'circle'],
      ['c', 'star'],
    ] as const) {
      say(session, id, { type: 'choose', shape })
    }
    for (const id of ['a', 'b', 'c']) {
      expect(host.lastState(id).seats).toBe(4)
      expect(host.lastState(id)).not.toHaveProperty('config')
    }
  })

  it('starts when the one who made it says so, and all the people who are there play', () => {
    const { host, session } = room4()
    for (const [id, shape] of [
      ['a', 'cross'],
      ['b', 'circle'],
      ['c', 'star'],
    ] as const) {
      say(session, id, { type: 'choose', shape })
    }
    say(session, 'a', { type: 'start' })
    for (const id of ['a', 'b', 'c']) {
      expect(host.lastState(id).config?.players).toEqual(['cross', 'circle', 'star'])
    }
    say(session, 'c', { type: 'move', x: 0, y: 0 })
    expect(host.received('c').at(-1)).toEqual({ type: 'error', error: 'not-your-turn' })
  })

  it('does not start for somebody else, with somebody still choosing, or alone', () => {
    const { host, session } = room4()
    say(session, 'a', { type: 'choose', shape: 'cross' })
    say(session, 'b', { type: 'choose', shape: 'circle' })
    host.sent.length = 0
    say(session, 'b', { type: 'start' })
    say(session, 'a', { type: 'start' })
    expect(host.received('b')).toEqual([{ type: 'error', error: 'not-host' }])
    expect(host.received('a')).toEqual([{ type: 'error', error: 'shape-needed' }])
    expect(host.room?.started).toBeUndefined()
  })

  it('tells a fourth person who comes after the start that it has started, and closes their socket', () => {
    const { host, session } = room4()
    for (const [id, shape] of [
      ['a', 'cross'],
      ['b', 'circle'],
      ['c', 'star'],
    ] as const) {
      say(session, id, { type: 'choose', shape })
    }
    say(session, 'a', { type: 'start' })
    host.connect('w')
    say(session, 'w', { type: 'join', token: TOKEN_W })
    expect(host.received('w')).toEqual([{ type: 'error', error: 'game-started' }])
    expect(host.closes.at(-1)).toMatchObject({ id: 'w', code: CLOSE_ROOM_FULL })
  })

  it('lets a fourth person sit down while the game has not started', () => {
    const { host, session } = room4()
    host.connect('w')
    say(session, 'w', { type: 'join', token: TOKEN_W })
    expect(host.lastState('w')).toMatchObject({ you: '4', seats: 4 })
    expect(host.lastState('a').players).toHaveLength(4)
  })
})

describe('a rematch', () => {
  function wonByX() {
    const setup = started()
    for (const [id, x, y] of [
      ['a', 0, 0],
      ['b', 0, 1],
      ['a', 1, 0],
      ['b', 1, 1],
      ['a', 2, 0],
    ] as const) {
      say(setup.session, id, { type: 'move', x, y })
    }
    return setup
  }

  it('is refused while the game is on', () => {
    const { host, session } = started()
    say(session, 'a', { type: 'rematch' })
    expect(host.received('a')).toEqual([{ type: 'error', error: 'game-not-over' }])
  })

  it('starts a new round for both players, in which the other one starts', () => {
    const { host, session } = wonByX()
    say(session, 'b', { type: 'rematch' })
    for (const id of ['a', 'b']) {
      const state = host.lastState(id)
      expect(state.round).toBe(1)
      expect(state.moves).toEqual([])
      expect(state.config?.players).toEqual(['circle', 'cross'])
    }
  })
})

describe('a player who goes away and comes back', () => {
  it('is shown to the other player as not connected, and as connected again', () => {
    const { host, session } = started()
    host.drop('b')
    session.closed()
    expect(host.lastState('a').players).toEqual([
      { id: 'X', name: 'Anna', shape: 'cross', connected: true },
      { id: 'O', shape: 'circle', connected: false },
    ])

    host.connect('b2')
    say(session, 'b2', { type: 'join', token: TOKEN_O })
    expect(host.lastState('a').players[1]).toEqual({ id: 'O', shape: 'circle', connected: true })
    expect(host.lastState('b2')).toMatchObject({ you: 'O' })
  })

  it('gets the same seat and the same game, and the old socket is closed', () => {
    const { host, session } = started()
    say(session, 'a', { type: 'move', x: 1, y: 1 })
    host.connect('b2')
    say(session, 'b2', { type: 'join', token: TOKEN_O })

    expect(host.closes).toEqual([{ id: 'b', code: CLOSE_REPLACED, reason: 'replaced' }])
    expect(host.lastState('b2').moves).toEqual([{ player: 'cross', x: 1, y: 1 }])
    say(session, 'b2', { type: 'move', x: 0, y: 0 })
    expect(host.room?.moves).toHaveLength(2)
  })

  it('does not get the room into trouble when the last player goes away', () => {
    const { host, session } = started()
    host.drop('a')
    host.drop('b')
    host.sent.length = 0
    session.closed()
    expect(host.sent).toEqual([])
  })
})

describe('leaving the evening', () => {
  const WIN = [
    ['a', 0, 0],
    ['b', 0, 1],
    ['a', 1, 0],
    ['b', 1, 1],
    ['a', 2, 0],
  ] as const

  function over() {
    const setup = started()
    for (const [id, x, y] of WIN) say(setup.session, id, { type: 'move', x, y })
    setup.host.sent.length = 0
    return setup
  }

  it('is refused while a round is on', () => {
    const { host, session } = started()
    say(session, 'b', { type: 'leave' })
    expect(host.received('b')).toEqual([{ type: 'error', error: 'game-not-over' }])
    expect(host.closes).toEqual([])
    expect(host.room?.seats.every((seat) => seat.left === undefined)).toBe(true)
  })

  it('tells the others at once, and closes the socket of the one who left', () => {
    const { host, session } = over()
    say(session, 'b', { type: 'leave' })

    expect(host.lastState('a').players.map(({ id, left }) => [id, left])).toEqual([
      ['X', undefined],
      ['O', true],
    ])
    expect(host.closes).toEqual([{ id: 'b', code: CLOSE_LEFT, reason: 'left' }])
    expect(host.received('b')).toEqual([])
    expect(host.removed).toBe(0)
  })

  it('leaves the game in the archive, and tells the id to those who stay', () => {
    const { host, session } = over()
    expect(host.archived).toHaveLength(1)
    const [{ id, game }] = host.archived as [{ id: string; game: Finished }]
    say(session, 'b', { type: 'leave' })

    expect(host.archived).toHaveLength(1)
    expect(game.owners.map(({ token }) => token)).toEqual([TOKEN_X, TOKEN_O])
    session.archived(id)
    expect(host.lastState('a').gameId).toBe(id)
  })

  it('does not lose the game when the leave comes before the archive has it', () => {
    const { host, session } = over()
    say(session, 'b', { type: 'leave' })
    say(session, 'a', { type: 'leave' })
    // Nothing is deleted by the session: the host is asked, and its alarm waits for the queue.
    expect(host.removed).toBe(1)
    expect(host.archived).toHaveLength(1)
  })

  it('refuses a rematch when fewer than two are left, and a move or a rematch from a seat that left', () => {
    const { host, session } = over()
    say(session, 'b', { type: 'leave' })
    host.sent.length = 0

    say(session, 'a', { type: 'rematch' })
    expect(host.received('a')).toEqual([{ type: 'error', error: 'room-over' }])
    // The socket of the one who left is still known to the fake host: it is no use to them.
    say(session, 'b', { type: 'rematch' })
    say(session, 'b', { type: 'move', x: 2, y: 2 })
    expect(host.received('b')).toEqual([
      { type: 'error', error: 'not-joined' },
      { type: 'error', error: 'not-joined' },
    ])
  })

  it('refuses the same person when they come back', () => {
    const { host, session } = over()
    say(session, 'b', { type: 'leave' })
    host.connect('b2')
    say(session, 'b2', { type: 'join', token: TOKEN_O })
    expect(host.received('b2')).toEqual([{ type: 'error', error: 'left' }])
    expect(host.closes.at(-1)).toEqual({ id: 'b2', code: CLOSE_ROOM_FULL, reason: 'left' })
  })

  it('asks for the room to go only when the last person has left', () => {
    const { host, session } = over()
    say(session, 'a', { type: 'leave' })
    expect(host.removed).toBe(0)
    say(session, 'b', { type: 'leave' })
    expect(host.removed).toBe(1)
  })

  it('handles a leave that comes just after a rematch as one in a round that is on', () => {
    const { host, session } = over()
    say(session, 'a', { type: 'rematch' })
    host.sent.length = 0
    say(session, 'b', { type: 'leave' })
    expect(host.received('b')).toEqual([{ type: 'error', error: 'game-not-over' }])
    expect(host.closes).toEqual([])
    expect(host.removed).toBe(0)
  })
})

describe('a room made by a house', () => {
  const WIN = [
    ['a', 0, 0],
    ['b', 0, 1],
    ['a', 1, 0],
    ['b', 1, 1],
    ['a', 2, 0],
  ] as const

  function house() {
    const host = new FakeHost()
    host.room = newHouseRoom(
      { width: 3, height: 3, winLength: 3 },
      [
        { token: TOKEN_X, name: 'Anna', shape: 'cross' },
        { token: TOKEN_O, name: 'Bas', shape: 'circle' },
      ],
      '123456',
    )
    const session = new RoomSession(host)
    host.connect('a')
    host.connect('b')
    say(session, 'a', { type: 'join', token: TOKEN_X, name: 'Anna' })
    say(session, 'b', { type: 'join', token: TOKEN_O, name: 'Bas' })
    return { host, session }
  }

  it('has every seat taken, with its shape, and nobody else can sit down', () => {
    const { host, session } = house()
    const state = host.lastState('a')
    expect(state.house).toBe('123456')
    expect(state.config?.players).toEqual(['cross', 'circle'])
    expect(state.players.map(({ name, shape }) => [name, shape])).toEqual([
      ['Anna', 'cross'],
      ['Bas', 'circle'],
    ])
    host.connect('z')
    say(session, 'z', { type: 'join', token: TOKEN_Z })
    expect(host.received('z')).toEqual([{ type: 'error', error: 'room-full' }])
  })

  it('tells the house when a round is over, and when the next one starts', () => {
    const { host, session } = house()
    for (const [id, x, y] of WIN) say(session, id, { type: 'move', x, y })
    expect(host.reports).toEqual([{ kind: 'over', round: 0, winner: 'cross', gameId: 'game-1' }])
    say(session, 'b', { type: 'rematch' })
    expect(host.reports.at(-1)).toEqual({
      kind: 'started',
      round: 1,
      playing: [TOKEN_X, TOKEN_O],
    })
    expect(host.lastState('a').house).toBe('123456')
  })

  it('lets somebody without a seat watch as a guest, who sees every move and plays none', () => {
    const { host, session } = house()
    host.connect('g')
    say(session, 'g', { type: 'join', token: TOKEN_Z, name: 'Cor', shape: 'moon' })
    expect(host.lastState('g').you).toBe('g1')
    expect(host.lastState('a').guests).toEqual([{ id: 'g1', name: 'Cor', shape: 'moon' }])
    expect(host.reports).toEqual([
      { kind: 'guests', guests: [{ token: TOKEN_Z, name: 'Cor', shape: 'moon' }] },
    ])
    say(session, 'a', { type: 'move', x: 0, y: 0 })
    expect(host.lastState('g').moves).toHaveLength(1)
    host.sent.length = 0
    say(session, 'g', { type: 'move', x: 1, y: 1 })
    say(session, 'g', { type: 'rematch' })
    expect(host.received('g')).toEqual([
      { type: 'error', error: 'not-joined' },
      { type: 'error', error: 'not-joined' },
    ])
  })

  it('keeps a guest out of the game it keeps', () => {
    const { host, session } = house()
    host.connect('g')
    say(session, 'g', { type: 'join', token: TOKEN_Z, name: 'Cor', shape: 'moon' })
    for (const [id, x, y] of WIN) say(session, id, { type: 'move', x, y })
    const kept = host.archived[0]?.game
    expect(kept?.players.map(({ name }) => name)).toEqual(['Anna', 'Bas'])
    expect(kept?.owners.map(({ token }) => token)).toEqual([TOKEN_X, TOKEN_O])
  })

  it('lets a guest go at any time, also in the middle of a round, and tells the house', () => {
    const { host, session } = house()
    host.connect('g')
    say(session, 'g', { type: 'join', token: TOKEN_Z, name: 'Cor', shape: 'moon' })
    say(session, 'a', { type: 'move', x: 0, y: 0 })
    say(session, 'g', { type: 'leave' })
    expect(host.closes).toEqual([{ id: 'g', code: CLOSE_LEFT, reason: 'left' }])
    expect(host.lastState('a').guests).toEqual([])
    expect(host.reports.at(-1)).toEqual({ kind: 'guests', guests: [] })
  })

  it('lets a guest go when their last socket closes', () => {
    const { host, session } = house()
    host.connect('g')
    say(session, 'g', { type: 'join', token: TOKEN_Z, name: 'Cor', shape: 'moon' })
    host.drop('g')
    session.closed()
    expect(host.lastState('a').guests).toEqual([])
    expect(host.reports.at(-1)).toEqual({ kind: 'guests', guests: [] })
  })

  it('gives a guest no shape that a seat has, and no new id when they come back', () => {
    const { host, session } = house()
    host.connect('g')
    say(session, 'g', { type: 'join', token: TOKEN_Z, name: 'Cor', shape: 'cross' })
    host.connect('h')
    say(session, 'h', { type: 'join', token: TOKEN_Z, name: 'Cor' })
    expect(host.closes).toEqual([{ id: 'g', code: CLOSE_REPLACED, reason: 'replaced' }])
    expect(host.lastState('h').guests).toEqual([{ id: 'g1', name: 'Cor' }])
  })

  it('lets the owner invite a guest, who gets a seat at the end from the next round on', () => {
    const { host, session } = house()
    host.connect('g')
    say(session, 'g', { type: 'join', token: TOKEN_Z, name: 'Cor', shape: 'moon' })
    say(session, 'a', { type: 'move', x: 0, y: 0 })
    host.sent.length = 0
    say(session, 'b', { type: 'invite-guest', guest: 'g1' })
    expect(host.received('b')).toEqual([{ type: 'error', error: 'not-host' }])
    say(session, 'a', { type: 'invite-guest', guest: 'g1' })
    expect(host.lastState('g').guests).toEqual([
      { id: 'g1', name: 'Cor', shape: 'moon', invited: true },
    ])
    say(session, 'g', { type: 'answer', yes: true })
    const state = host.lastState('g')
    expect(state.you).toBe('3')
    expect(state.guests).toEqual([])
    expect(state.seats).toBe(3)
    // This round is played by the two who began it.
    expect(state.config?.players).toEqual(['cross', 'circle'])
    expect(host.reports.slice(-2)).toEqual([
      { kind: 'seated', person: { token: TOKEN_Z, name: 'Cor', shape: 'moon' } },
      { kind: 'guests', guests: [] },
    ])
    host.sent.length = 0
    say(session, 'g', { type: 'move', x: 1, y: 1 })
    expect(host.received('g')).toEqual([{ type: 'error', error: 'not-your-turn' }])
    const rest = WIN.slice(1)
    for (const [id, x, y] of rest) say(session, id, { type: 'move', x, y })
    expect(host.archived[0]?.game.players.map(({ id }) => id)).toEqual(['cross', 'circle'])
    say(session, 'g', { type: 'rematch' })
    expect(host.lastState('a').config?.players).toEqual(['circle', 'moon', 'cross'])
    expect(host.reports.at(-1)).toEqual({
      kind: 'started',
      round: 1,
      playing: [TOKEN_X, TOKEN_O, TOKEN_Z],
    })
  })

  it('ends the invitation of a guest after a minute, or when they say no', () => {
    const { host, session } = house()
    host.connect('g')
    say(session, 'g', { type: 'join', token: TOKEN_Z, name: 'Cor', shape: 'moon' })
    say(session, 'a', { type: 'invite-guest', guest: 'g1' })
    say(session, 'g', { type: 'answer', yes: false })
    expect(host.lastState('a').guests).toEqual([{ id: 'g1', name: 'Cor', shape: 'moon' }])
    say(session, 'a', { type: 'invite-guest', guest: 'g1' })
    host.time += INVITATION_MS
    session.wake()
    expect(host.lastState('a').guests).toEqual([{ id: 'g1', name: 'Cor', shape: 'moon' }])
    host.sent.length = 0
    say(session, 'g', { type: 'answer', yes: true })
    expect(host.received('g')).toEqual([{ type: 'error', error: 'no-invitation' }])
    expect(host.room?.seats).toHaveLength(2)
  })

  it('invites no guest without a shape, nobody who is gone, and no more than the field takes', () => {
    const { host, session } = house()
    host.connect('g')
    say(session, 'g', { type: 'join', token: TOKEN_Z, name: 'Cor' })
    host.sent.length = 0
    say(session, 'a', { type: 'invite-guest', guest: 'g1' })
    say(session, 'a', { type: 'invite-guest', guest: 'g7' })
    expect(host.received('a')).toEqual([
      { type: 'error', error: 'shape-needed' },
      { type: 'error', error: 'no-guest' },
    ])
    // Classic 3 × 3 takes three players.
    host.connect('h')
    say(session, 'h', { type: 'join', token: TOKEN_W, name: 'Dirk', shape: 'star' })
    say(session, 'a', { type: 'invite-guest', guest: 'g2' })
    say(session, 'h', { type: 'answer', yes: true })
    host.connect('i')
    say(session, 'i', { type: 'join', token: 'y'.repeat(20), name: 'Eva', shape: 'heart' })
    host.sent.length = 0
    say(session, 'a', { type: 'invite-guest', guest: 'g3' })
    expect(host.received('a')).toEqual([{ type: 'error', error: 'room-full' }])
  })

  it('ends the invitations of other guests once a yes took the last seat', () => {
    const { host, session } = house()
    host.connect('g')
    host.connect('h')
    say(session, 'g', { type: 'join', token: TOKEN_Z, name: 'Cor', shape: 'moon' })
    say(session, 'h', { type: 'join', token: TOKEN_W, name: 'Dirk', shape: 'star' })
    say(session, 'a', { type: 'invite-guest', guest: 'g1' })
    say(session, 'a', { type: 'invite-guest', guest: 'g2' })
    // Classic 3 × 3 takes three players: Cor's yes leaves no seat for Dirk.
    say(session, 'g', { type: 'answer', yes: true })
    expect(host.lastState('h').guests).toEqual([{ id: 'g2', name: 'Dirk', shape: 'star' }])
    host.sent.length = 0
    say(session, 'h', { type: 'answer', yes: true })
    expect(host.received('h')).toEqual([{ type: 'error', error: 'no-invitation' }])
  })

  it('lets nobody watch a room without a house', () => {
    const { host, session } = started()
    host.connect('g')
    say(session, 'g', { type: 'join', token: TOKEN_Z, name: 'Cor' })
    expect(host.received('g')).toEqual([{ type: 'error', error: 'room-full' }])
  })

  it('tells the house when the archive has a game, so that it can list it', () => {
    const { host, session } = house()
    for (const [id, x, y] of WIN) say(session, id, { type: 'move', x, y })
    session.archived('game-1')
    expect(host.reports.at(-1)).toEqual({ kind: 'kept', gameId: 'game-1' })
  })

  it('tells nothing for a room without a house', () => {
    const { host, session } = started()
    for (const [id, x, y] of WIN) say(session, id, { type: 'move', x, y })
    say(session, 'a', { type: 'rematch' })
    expect(host.reports).toEqual([])
  })
})

describe('a room made by a world', () => {
  const FIELD = { width: 7, height: 7, winLength: 5 }
  const WORLD = 'world00000000001'
  /** The attacker ("a", the cross) gets five in a row while the defender ("b", the heart) plays below. */
  const ATTACKER_WINS = [0, 1, 2, 3, 4].flatMap((x) => [
    ['a', x, 0] as const,
    ...(x < 4 ? [['b', x, 1] as const] : []),
  ])

  /** A world's room for Anna, who attacks with the cross, and Bas, who defends with the heart. */
  function battle(join = true) {
    const host = new FakeHost()
    host.room = newWorldRoom(
      FIELD,
      [
        { token: TOKEN_X, name: 'Anna', shape: 'cross' },
        { token: TOKEN_O, name: 'Bas', shape: 'heart' },
      ],
      WORLD,
      host.time,
    )
    const session = new RoomSession(host)
    if (join) {
      host.connect('a')
      host.connect('b')
      say(session, 'a', { type: 'join', token: TOKEN_X })
      say(session, 'b', { type: 'join', token: TOKEN_O })
    }
    return { host, session }
  }

  it('seats both with their world shapes, the attacker first, and tells the world who won', () => {
    const { host, session } = battle()
    const state = host.lastState('b')
    expect(state.world).toBe(WORLD)
    expect(state.house).toBeUndefined()
    expect(state.config?.players).toEqual(['cross', 'heart'])
    expect(state.players.map(({ name, shape }) => [name, shape])).toEqual([
      ['Anna', 'cross'],
      ['Bas', 'heart'],
    ])
    expect(host.room?.away).toEqual({})
    for (const [id, x, y] of ATTACKER_WINS) say(session, id, { type: 'move', x, y })
    expect(host.reports).toEqual([{ kind: 'over', round: 0, winner: 'cross', gameId: 'game-1' }])
    expect(host.archived.map(({ id }) => id)).toEqual(['game-1'])
    expect(host.room?.away).toBeUndefined()
  })

  it('offers no rematch: a new battle is a new attack', () => {
    const { host, session } = battle()
    for (const [id, x, y] of ATTACKER_WINS) say(session, id, { type: 'move', x, y })
    host.sent.length = 0
    say(session, 'b', { type: 'rematch' })
    expect(host.received('b')).toEqual([{ type: 'error', error: 'room-over' }])
    expect(host.room?.round).toBe(0)
  })

  it('gives the battle to the one who is there when the other is away for a minute', () => {
    const { host, session } = battle()
    say(session, 'a', { type: 'move', x: 3, y: 3 })
    host.drop('b')
    session.closed()
    expect(host.room?.away).toEqual({ O: host.time })
    expect(host.lastState('a').players.map(({ connected }) => connected)).toEqual([true, false])
    host.time += AWAY_MS - 1
    session.wake()
    expect(host.reports).toEqual([])
    host.time += 1
    session.wake()
    // The heart was away for a minute: the cross wins, and the game, unfinished, isn't kept.
    expect(host.reports).toEqual([{ kind: 'over', round: 0, winner: 'cross' }])
    expect(host.archived).toEqual([])
    expect(host.lastState('a')).toMatchObject({
      lost: 'O',
      moves: [{ player: 'cross', x: 3, y: 3 }],
    })
    host.sent.length = 0
    say(session, 'a', { type: 'move', x: 4, y: 4 })
    expect(host.received('a')).toEqual([{ type: 'error', error: 'game-over' }])
    // Once it is over, nobody is away and nothing more is reported.
    host.time += AWAY_MS
    session.wake()
    expect(host.reports).toHaveLength(1)
    say(session, 'a', { type: 'leave' })
    expect(host.closes.at(-1)).toMatchObject({ id: 'a', code: CLOSE_LEFT })
  })

  it('is not lost by someone who comes back within the minute', () => {
    const { host, session } = battle()
    host.drop('a')
    session.closed()
    host.time += AWAY_MS / 2
    host.connect('c')
    say(session, 'c', { type: 'join', token: TOKEN_X })
    expect(host.room?.away).toEqual({})
    host.time += AWAY_MS
    session.wake()
    expect(host.reports).toEqual([])
  })

  it('is lost by the attacker when both are away, also when nobody ever came', () => {
    const { host, session } = battle(false)
    expect(host.room?.away).toEqual({ X: host.time, O: host.time })
    host.time += AWAY_MS
    session.wake()
    expect(host.reports).toEqual([{ kind: 'over', round: 0, winner: 'heart' }])
    expect(host.room?.lost).toBe('X')
  })

  it('is lost by the defender alone when only the defender has been away a minute', () => {
    const { host, session } = battle()
    host.drop('b')
    session.closed()
    host.time += AWAY_MS / 2
    host.drop('a')
    session.closed()
    host.time += AWAY_MS / 2
    session.wake()
    expect(host.reports).toEqual([{ kind: 'over', round: 0, winner: 'cross' }])
  })
})

describe('bots in a room', () => {
  const BIG = { width: 15, height: 15, winLength: 5 }
  // With the chance in the middle: the first bot after a person waits 0.9 + 0.2 seconds on a big
  // field, a bot after a bot 0.5 + 0.1.
  const FIRST_PAUSE = 1100
  const NEXT_PAUSE = 600

  /**
   * A room of four seats on 15 × 15: "a" (Anna, the cross) made it and put a bot on seat 3 and,
   * with `two`, on seat 4; "b" (the heart) took seat O. The game is on, and Anna starts.
   */
  function withBots(two = true) {
    const host = new FakeHost()
    host.room = newRoom(BIG, two ? 4 : 3)
    const session = new RoomSession(host)
    host.connect('a')
    host.connect('b')
    say(session, 'a', { type: 'join', token: TOKEN_X, name: 'Anna', shape: 'cross' })
    say(session, 'a', { type: 'add-bot', seat: '3' })
    if (two) say(session, 'a', { type: 'add-bot', seat: '4' })
    say(session, 'b', { type: 'join', token: TOKEN_O, shape: 'heart' })
    return { host, session }
  }

  const botAt = (host: FakeHost) => host.room?.botAt

  it('adds a bot for the one who made the room, and tells everybody', () => {
    const { host } = withBots()
    const state = host.lastState('b')
    expect(state.players.map(({ id, ai, shape }) => ({ id, ai, shape }))).toEqual([
      { id: 'X', ai: undefined, shape: 'cross' },
      { id: 'O', ai: undefined, shape: 'heart' },
      { id: '3', ai: { level: 'medium', character: 'balanced' }, shape: 'circle' },
      { id: '4', ai: { level: 'medium', character: 'balanced' }, shape: 'square' },
    ])
    expect(state.config?.players).toEqual(['cross', 'heart', 'circle', 'square'])
  })

  it('tells only the maker when the seat was just taken, and changes nothing', () => {
    const host = new FakeHost()
    host.room = newRoom(BIG, 3)
    const session = new RoomSession(host)
    host.connect('a')
    host.connect('b')
    say(session, 'a', { type: 'join', token: TOKEN_X })
    say(session, 'b', { type: 'join', token: TOKEN_O })
    host.sent.length = 0
    say(session, 'a', { type: 'add-bot', seat: 'O' })
    expect(host.received('a')).toEqual([{ type: 'error', error: 'seat-taken' }])
    expect(host.received('b')).toEqual([])
    say(session, 'b', { type: 'add-bot', seat: '3' })
    expect(host.received('b')).toEqual([{ type: 'error', error: 'not-host' }])
  })

  it("plays a bot's move once its pause is over, not before", () => {
    const { host, session } = withBots(false)
    say(session, 'a', { type: 'move', x: 7, y: 7 })
    expect(botAt(host)).toBeUndefined()
    say(session, 'b', { type: 'move', x: 0, y: 0 })
    expect(botAt(host)).toBe(host.time + FIRST_PAUSE)

    host.time += FIRST_PAUSE - 1
    session.wake()
    expect(host.room?.moves).toHaveLength(2)

    host.time += 1
    host.sent.length = 0
    session.wake()
    expect(host.room?.moves).toHaveLength(3)
    expect(host.room?.moves[2]?.player).toBe('circle')
    expect(botAt(host)).toBeUndefined()
    // Everybody sees it, and it is Anna's turn again.
    expect(host.lastState('a').moves).toHaveLength(3)
    expect(host.lastState('b').moves).toHaveLength(3)
  })

  it('lets two bots in a row each wait: the second one less long', () => {
    const { host, session } = withBots()
    say(session, 'a', { type: 'move', x: 7, y: 7 })
    say(session, 'b', { type: 'move', x: 0, y: 0 })
    const first = host.time + FIRST_PAUSE
    expect(botAt(host)).toBe(first)
    host.time = first
    session.wake()
    expect(host.room?.moves.at(-1)?.player).toBe('circle')
    expect(botAt(host)).toBe(first + NEXT_PAUSE)
    host.time = first + NEXT_PAUSE
    session.wake()
    expect(host.room?.moves.at(-1)?.player).toBe('square')
    expect(botAt(host)).toBeUndefined()
  })

  it('plays the move when a room that slept wakes up, with nobody connected', () => {
    const { host, session } = withBots(false)
    say(session, 'a', { type: 'move', x: 7, y: 7 })
    say(session, 'b', { type: 'move', x: 0, y: 0 })
    host.drop('a')
    host.drop('b')
    // A new session on the stored room, as after the Durable Object was evicted, much later.
    host.time += 60_000
    new RoomSession(host).wake()
    expect(host.room?.moves).toHaveLength(3)
  })

  it('keeps the time of the bot when somebody comes back meanwhile', () => {
    const { host, session } = withBots(false)
    say(session, 'a', { type: 'move', x: 7, y: 7 })
    say(session, 'b', { type: 'move', x: 0, y: 0 })
    const at = botAt(host)
    host.time += 500
    host.connect('c')
    say(session, 'c', { type: 'join', token: TOKEN_O })
    expect(botAt(host)).toBe(at)
  })

  it('waits at the turn of a person who is away, and plays the turns of a bot', () => {
    const { host, session } = withBots(false)
    say(session, 'a', { type: 'move', x: 7, y: 7 })
    host.drop('b')
    session.closed()
    // Anna's turn is over, the heart is away: nothing plays for it.
    expect(botAt(host)).toBeUndefined()
    host.time += 60_000
    session.wake()
    expect(host.room?.moves).toHaveLength(1)
    const state = host.lastState('a')
    expect(state.players.find(({ id }) => id === '3')?.connected).toBe(true)
  })

  it('keeps the game a bot finishes, with the bot as a player', () => {
    const { host, session } = withBots(false)
    // Anna and the heart play far apart, so that the bot can't block both; play until it's over.
    for (let turn = 0; turn < 200 && host.archived.length === 0; turn++) {
      const room = host.room
      const next = room?.moves.length ?? 0
      const player = (room?.moves.length ?? 0) % 3
      if (player === 2) {
        host.time = botAt(host) ?? host.time
        session.wake()
        continue
      }
      // The person's own row, one cell on per turn, then on to an empty cell.
      const taken = new Set(room?.moves.map(({ x, y }) => `${x.toString()},${y.toString()}`))
      let cell = { x: 0, y: player * 7 }
      for (let index = 0; index < 225; index++) {
        const candidate = { x: (index + next) % 15, y: (player * 7 + Math.floor(index / 15)) % 15 }
        if (!taken.has(`${candidate.x.toString()},${candidate.y.toString()}`)) {
          cell = candidate
          break
        }
      }
      say(session, player === 0 ? 'a' : 'b', { type: 'move', ...cell })
    }
    expect(host.archived).toHaveLength(1)
    const [kept] = host.archived
    expect(kept?.game.players).toEqual([
      { id: 'cross', name: 'Anna' },
      { id: 'heart' },
      { id: 'circle', ai: { level: 'medium', character: 'balanced' } },
    ])
    expect(kept?.game.owners.map(({ player }) => player)).toEqual(['cross', 'heart'])
  })

  it('gives a bot that starts a rematch its pause', () => {
    const { host, session } = withBots(false)
    // A damaged room gets going again with a rematch; in round 1 the heart starts, in round 2 the bot.
    if (host.room) host.room = { ...host.room, moves: [{ player: 'nobody', x: 0, y: 0 }] }
    say(session, 'a', { type: 'rematch' })
    if (host.room) host.room = { ...host.room, moves: [{ player: 'nobody', x: 0, y: 0 }] }
    say(session, 'a', { type: 'rematch' })
    expect(host.room?.round).toBe(2)
    expect(botAt(host)).toBe(host.time + FIRST_PAUSE)
  })
})

describe('a room for a world', () => {
  const FIELD = { width: 7, height: 7, winLength: 5 }

  /** Anna (the first seat) and Bas in a room for a world with three seats, each with a shape. */
  function lobby() {
    const host = new FakeHost()
    host.room = newLobbyRoom(FIELD, 3)
    const session = new RoomSession(host)
    host.connect('a')
    host.connect('b')
    say(session, 'a', { type: 'join', token: TOKEN_X, name: 'Anna', shape: 'cross' })
    say(session, 'b', { type: 'join', token: TOKEN_O, shape: 'circle' })
    return { host, session }
  }

  it('tells everybody which country each seat has chosen', () => {
    const { host, session } = lobby()
    expect(host.lastState('a').lobby).toEqual({ map: 'europe', countries: {} })
    say(session, 'a', { type: 'choose-country', country: 'NLD' })
    expect(host.lastState('b').lobby).toEqual({ map: 'europe', countries: { X: 'NLD' } })
    say(session, 'b', { type: 'choose-country', country: 'NLD' })
    expect(host.received('b').at(-1)).toEqual({ type: 'error', error: 'country-taken' })
    say(session, 'b', { type: 'choose-country', country: 'POL' })
    say(session, 'a', { type: 'choose-country', country: 'FRA' })
    expect(host.lastState('a').lobby).toEqual({
      map: 'europe',
      countries: { X: 'FRA', O: 'POL' },
    })
    // No game: the room waits for its world.
    expect(host.lastState('a').config).toBeUndefined()
  })

  it('tells a seat who picks a country next to another one, and keeps the first pick (#258)', () => {
    const { host, session } = lobby()
    say(session, 'a', { type: 'choose-country', country: 'NLD' })
    say(session, 'b', { type: 'choose-country', country: 'BEL' })
    expect(host.received('b').at(-1)).toEqual({ type: 'error', error: 'country-near' })
    expect(host.lastState('b').lobby).toEqual({ map: 'europe', countries: { X: 'NLD' } })
    // Over sea too: the Netherlands and Denmark.
    say(session, 'b', { type: 'choose-country', country: 'DNK' })
    expect(host.received('b').at(-1)).toEqual({ type: 'error', error: 'country-near' })
  })

  it('makes the world when the first seat starts, with the people in seat order', async () => {
    const { host, session } = lobby()
    say(session, 'a', { type: 'choose-country', country: 'NLD' })
    say(session, 'b', { type: 'start' })
    expect(host.received('b').at(-1)).toEqual({ type: 'error', error: 'not-host' })
    say(session, 'a', { type: 'start' })
    expect(host.received('a').at(-1)).toEqual({ type: 'error', error: 'country-needed' })
    say(session, 'b', { type: 'choose-country', country: 'POL' })
    await saying(session, 'a', { type: 'start' })
    expect(host.worlds).toEqual([
      {
        map: 'europe',
        field: FIELD,
        players: [
          { token: TOKEN_X, name: 'Anna', shape: 'cross', country: 'NLD' },
          { token: TOKEN_O, name: '', shape: 'circle', country: 'POL' },
        ],
      },
    ])
    for (const socket of ['a', 'b']) {
      expect(host.lastState(socket).lobby).toEqual({
        map: 'europe',
        countries: { X: 'NLD', O: 'POL' },
        world: 'world-1',
      })
    }
  })

  it('closes the lobby from the start: no new person, country or shape, and no second world', async () => {
    const { host, session } = lobby()
    say(session, 'a', { type: 'choose-country', country: 'NLD' })
    say(session, 'b', { type: 'choose-country', country: 'POL' })
    const starting = saying(session, 'a', { type: 'start' })
    // While the world is being made.
    say(session, 'a', { type: 'start' })
    expect(host.received('a').at(-1)).toEqual({ type: 'error', error: 'game-started' })
    say(session, 'b', { type: 'choose-country', country: 'DEU' })
    expect(host.received('b').at(-1)).toEqual({ type: 'error', error: 'game-started' })
    await starting
    say(session, 'b', { type: 'choose', shape: 'heart' })
    expect(host.received('b').at(-1)).toEqual({ type: 'error', error: 'shape-locked' })
    host.connect('c')
    say(session, 'c', { type: 'join', token: TOKEN_Z })
    expect(host.received('c')).toEqual([{ type: 'error', error: 'game-started' }])
    expect(host.worlds).toHaveLength(1)
    // Somebody who comes back to the room is told where the world is.
    host.connect('b2')
    say(session, 'b2', { type: 'join', token: TOKEN_O })
    expect(host.lastState('b2').lobby?.world).toBe('world-1')
  })

  it('opens the lobby again when the world could not be made', async () => {
    const { host, session } = lobby()
    say(session, 'a', { type: 'choose-country', country: 'NLD' })
    say(session, 'b', { type: 'choose-country', country: 'POL' })
    host.world = null
    await saying(session, 'a', { type: 'start' })
    expect(host.received('a').at(-1)).toEqual({ type: 'error', error: 'world-failed' })
    expect(host.lastState('b').lobby).toEqual({
      map: 'europe',
      countries: { X: 'NLD', O: 'POL' },
    })
    host.world = 'world-2'
    await saying(session, 'a', { type: 'start' })
    expect(host.lastState('b').lobby?.world).toBe('world-2')
  })

  it('refuses a European country in a room for a world in Asia, and makes an Asia world (#182)', async () => {
    const host = new FakeHost()
    host.room = newLobbyRoom(FIELD, 2, 'asia')
    const session = new RoomSession(host)
    host.connect('a')
    host.connect('b')
    say(session, 'a', { type: 'join', token: TOKEN_X, name: 'Anna', shape: 'cross' })
    say(session, 'b', { type: 'join', token: TOKEN_O, shape: 'circle' })
    expect(host.lastState('b').lobby).toEqual({ map: 'asia', countries: {} })
    say(session, 'a', { type: 'choose-country', country: 'NLD' })
    expect(host.received('a').at(-1)).toEqual({ type: 'error', error: 'invalid-message' })
    say(session, 'a', { type: 'choose-country', country: 'JPN' })
    say(session, 'b', { type: 'choose-country', country: 'IND' })
    await saying(session, 'a', { type: 'start' })
    expect(host.worlds).toEqual([
      {
        map: 'asia',
        field: FIELD,
        players: [
          { token: TOKEN_X, name: 'Anna', shape: 'cross', country: 'JPN' },
          { token: TOKEN_O, name: '', shape: 'circle', country: 'IND' },
        ],
      },
    ])
  })
})

describe('a room a house made for a world', () => {
  const FIELD = { width: 7, height: 7, winLength: 5 }

  function houseLobby() {
    const host = new FakeHost()
    host.room = newHouseLobbyRoom(
      FIELD,
      [
        { token: TOKEN_X, name: 'Anna', shape: 'cross' },
        { token: TOKEN_O, name: 'Bas', shape: 'circle' },
      ],
      '123456',
    )
    const session = new RoomSession(host)
    host.connect('a')
    host.connect('b')
    say(session, 'a', { type: 'join', token: TOKEN_X, name: 'Anna' })
    say(session, 'b', { type: 'join', token: TOKEN_O, name: 'Bas' })
    return { host, session }
  }

  it('opens in the lobby of a world with every seat taken, and nobody else can sit down', () => {
    const { host, session } = houseLobby()
    const state = host.lastState('a')
    expect(state.house).toBe('123456')
    expect(state.lobby).toEqual({ map: 'europe', countries: {} })
    expect(state.players.map(({ name, shape }) => [name, shape])).toEqual([
      ['Anna', 'cross'],
      ['Bas', 'circle'],
    ])
    // No game is played in it.
    expect(state.config).toBeUndefined()
    host.connect('z')
    say(session, 'z', { type: 'join', token: TOKEN_Z })
    expect(host.received('z')).toEqual([{ type: 'error', error: 'room-full' }])
  })

  it('starts the world when the first seat says so, and tells the house where it is', async () => {
    const { host, session } = houseLobby()
    say(session, 'a', { type: 'choose-country', country: 'NLD' })
    say(session, 'b', { type: 'choose-country', country: 'POL' })
    await saying(session, 'b', { type: 'start' })
    expect(host.received('b').at(-1)).toEqual({ type: 'error', error: 'not-host' })
    expect(host.reports).toEqual([])
    await saying(session, 'a', { type: 'start' })
    expect(host.worlds).toHaveLength(1)
    expect(host.lastState('b').lobby?.world).toBe('world-1')
    expect(host.reports).toEqual([{ kind: 'world', world: 'world-1' }])
  })

  it('tells the house nothing while the world is not made, and a room of no house never', async () => {
    const { host, session } = houseLobby()
    say(session, 'a', { type: 'choose-country', country: 'NLD' })
    say(session, 'b', { type: 'choose-country', country: 'POL' })
    host.world = null
    await saying(session, 'a', { type: 'start' })
    expect(host.reports).toEqual([])

    const plain = new FakeHost()
    plain.room = newLobbyRoom(FIELD, 2)
    const other = new RoomSession(plain)
    plain.connect('a')
    plain.connect('b')
    say(other, 'a', { type: 'join', token: TOKEN_X, name: 'Anna', shape: 'cross' })
    say(other, 'b', { type: 'join', token: TOKEN_O, shape: 'circle' })
    say(other, 'a', { type: 'choose-country', country: 'NLD' })
    say(other, 'b', { type: 'choose-country', country: 'POL' })
    await saying(other, 'a', { type: 'start' })
    expect(plain.reports).toEqual([])
  })
})

describe('a room with tools', () => {
  const FIELD = { width: 7, height: 7, winLength: 5 }
  const join = (token: string) => ({ type: 'join', token, tools: true })

  /** "a" (the cross) and "b" (the circle) on 7 × 7 with tools; nobody has chosen yet. */
  function seatedWithTools() {
    const host = new FakeHost()
    host.room = newRoom(FIELD, 2, true)
    const session = new RoomSession(host)
    host.connect('a')
    host.connect('b')
    say(session, 'a', join(TOKEN_X))
    say(session, 'b', join(TOKEN_O))
    return { host, session }
  }

  function playing() {
    const setup = seatedWithTools()
    say(setup.session, 'a', { type: 'choose', shape: 'cross' })
    say(setup.session, 'b', { type: 'choose', shape: 'circle' })
    return setup
  }

  const move = (session: RoomSession, id: string, x: number, y: number, kind?: string) => {
    say(session, id, { type: 'move', x, y, ...(kind === undefined ? {} : { kind }) })
  }

  it('says it plays with tools, also before the game starts', () => {
    const { host, session } = seatedWithTools()
    expect(host.lastState('a').tools).toBe(true)
    expect(host.lastState('a').config).toBeUndefined()
    say(session, 'a', { type: 'choose', shape: 'cross' })
    say(session, 'b', { type: 'choose', shape: 'circle' })
    expect(host.lastState('b').config?.tools).toBe(true)
  })

  it('plays marks and tools, keeps the game, and gives the tools back after a rematch', () => {
    const { host, session } = playing()
    move(session, 'a', 0, 0)
    move(session, 'b', 0, 2)
    move(session, 'a', 1, 0)
    move(session, 'b', 0, 0, 'erase')
    move(session, 'a', 0, 2, 'bomb')
    move(session, 'b', 0, 3)
    expect(host.lastState('a').moves.map(({ kind }) => kind)).toEqual([
      undefined,
      undefined,
      undefined,
      'erase',
      'bomb',
      undefined,
    ])
    // One of each a game.
    move(session, 'a', 0, 3, 'bomb')
    expect(host.received('a').at(-1)).toEqual({ type: 'error', error: 'tool-used' })

    move(session, 'a', 0, 0)
    move(session, 'b', 1, 3)
    move(session, 'a', 2, 0)
    move(session, 'b', 2, 3)
    move(session, 'a', 3, 0)
    move(session, 'b', 6, 6)
    move(session, 'a', 4, 0)
    const [kept] = host.archived
    if (!kept) throw new Error('no game was kept')
    const game = kept.game
    expect(game.config.tools).toBe(true)
    expect(game.result).toEqual({ kind: 'won', winner: 'cross' })
    const stored = storedGameSchema.parse({ ...game, id: 'a'.repeat(16), finishedAt: 1 })
    expect(replayGame(stored.config, stored.moves).ok).toBe(true)

    say(session, 'a', { type: 'rematch' })
    const again = host.lastState('a')
    expect(again.tools).toBe(true)
    expect(again.config?.tools).toBe(true)
    expect(again.moves).toEqual([])
    // The circle starts the second round; the cross aims its bomb at that mark.
    move(session, 'b', 3, 3)
    move(session, 'a', 3, 3, 'bomb')
    expect(host.lastState('a').moves).toHaveLength(2)
  })

  it('refuses an app that does not say it can play with tools, so that it stops trying', () => {
    const { host, session } = seatedWithTools()
    host.connect('z')
    host.sent.length = 0
    say(session, 'z', { type: 'join', token: TOKEN_Z })
    // The first code is one an app from before knows, and stops at; the second says why.
    expect(host.received('z')).toEqual([
      { type: 'error', error: 'invalid-message' },
      { type: 'error', error: 'app-too-old' },
    ])
    expect(host.closes).toEqual([{ id: 'z', code: CLOSE_ROOM_FULL, reason: 'app-too-old' }])
    expect(host.room?.seats).toHaveLength(2)
    // Also for the seat the browser already has.
    host.connect('again')
    say(session, 'again', { type: 'join', token: TOKEN_X })
    expect(host.received('again').at(-1)).toEqual({ type: 'error', error: 'app-too-old' })
  })

  it('lets a bot play in it', () => {
    const host = new FakeHost()
    host.room = newRoom(FIELD, 3, true)
    const session = new RoomSession(host)
    host.connect('a')
    host.connect('b')
    say(session, 'a', { ...join(TOKEN_X), shape: 'cross' })
    say(session, 'a', { type: 'add-bot', seat: '3' })
    say(session, 'b', { ...join(TOKEN_O), shape: 'heart' })
    move(session, 'a', 3, 3)
    move(session, 'b', 4, 4)
    host.time += 5_000
    session.wake()
    expect(host.lastState('a').moves.at(-1)?.player).toBe('circle')
  })

  it('lets nobody use a tool in a room without them', () => {
    const { host, session } = started()
    move(session, 'a', 0, 0)
    move(session, 'b', 0, 0, 'erase')
    expect(host.received('b').at(-1)).toEqual({ type: 'error', error: 'no-tools' })
  })

  it('plays with tools in a room a house made, for players and guests who can', () => {
    const host = new FakeHost()
    host.room = newHouseRoom(
      FIELD,
      [
        { token: TOKEN_X, name: 'Anna', shape: 'cross' },
        { token: TOKEN_O, name: 'Bas', shape: 'circle' },
      ],
      '123456',
      true,
    )
    const session = new RoomSession(host)
    host.connect('a')
    host.connect('g')
    say(session, 'a', join(TOKEN_X))
    say(session, 'g', { type: 'join', token: TOKEN_Z, name: 'Cor' })
    expect(host.lastState('a').config?.tools).toBe(true)
    expect(host.received('g').at(-1)).toEqual({ type: 'error', error: 'app-too-old' })
    expect(host.room.guests).toBeUndefined()
  })
})
