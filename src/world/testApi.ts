import type { Move } from '../../shared/game/index.ts'
import { EUROPE } from '../../shared/world/europe.ts'
import { SHAPE_IDS } from '../../shared/shapes.ts'
import {
  createWorld,
  finishBattle,
  nearbyStart,
  START_LIVES,
  startBattle,
} from '../../shared/world/rules.ts'
import type { BattleResult, World, WorldMap } from '../../shared/world/rules.ts'
import type { WorldMapId, WorldView } from '../../shared/world-protocol.ts'
import { WORLD_MAPS } from '../../shared/world/maps.ts'
import { STAND_IN_AWAY_MS } from '../../server/room-logic.ts'
import { WorldSession } from '../../server/world-session.ts'
import type { WorldData } from '../../server/world-session.ts'
import type { WorldApi, WorldFailure, WorldResult } from './api.ts'
import type { CreateWorldSocket } from './useWorldSocket.ts'

/** The id of the world of the tests and stories. */
export const WORLD_ID = 'world00000000001'

/** What the server keeps a token as: the tests don't need a real hash. */
const hashOf = (token: string) => `hash-of-${token}`

export interface FakeWorld {
  readonly api: WorldApi
  /** What was asked, in order: `attack:BEL`, `handIn`, `name:BEL`, … */
  readonly calls: string[]
  /** Makes the next call of this kind fail with this answer. */
  failNext: (
    call: 'attack' | 'handIn' | 'getWorld' | 'createWorld' | 'nameSquire',
    error: WorldFailure,
  ) => void
  /** The world as the server keeps it now. */
  world: () => World
  /** Opens a socket to the same server, for the page of a world played together. */
  socket: CreateWorldSocket
  /** Another player of the world is there, with a socket of their own, until the function is called. */
  connect: (player: string) => () => void
  /**
   * The attacker's connection is gone for ten minutes (a locked screen) and comes back: the world
   * drops a battle against a bot that stands in for a player, and tells every socket.
   */
  dropBattles: (options?: { ended?: boolean }) => void
  /** Keeps back what the server sends over its sockets, until the function it answers is called. */
  holdSockets: () => () => void
}

interface Options {
  /** Where the clock of the server starts, in milliseconds since 1970. */
  start?: number
  /** A world that is already going on, from the rules. */
  world?: World
  /** The token of the player of `world`. */
  token?: string
  /** The map `world` is played on; a world made through the api names its own. */
  mapId?: WorldMapId
  /** One small map for every world, in place of the real ones. */
  map?: WorldMap
}

const DAY = 24 * 60 * 60 * 1000

/**
 * A server for the tests and stories of the world screens: the real `WorldSession` (so the rules
 * and the checking of a battle are the server's), with its storage in a variable and a clock that
 * moves on by a day with every call, so that a world won has lasted a number of days.
 */
export function fakeWorld({
  start = Date.UTC(2026, 11, 1, 12),
  world,
  token,
  mapId,
  map,
}: Options = {}): FakeWorld {
  let data: WorldData | null = null
  let time = start
  let ids = 0
  const calls: string[] = []
  const failures = new Map<string, WorldFailure>()
  const sockets = new Map<string, { player: string | null; joined: boolean; socket: WebSocket }>()
  let held: (() => void)[] | null = null
  let away = false

  if (world !== undefined && token !== undefined) {
    data = {
      id: WORLD_ID,
      ...(mapId ? { map: mapId } : {}),
      world,
      tokens: {
        '1': hashOf(token),
        ...Object.fromEntries(
          world.players.slice(1).map(({ id }) => [id, hashOf(`token-of-player-${id}`)]),
        ),
      },
      attacks: [],
    }
  }
  const session = new WorldSession(
    {
      load: () => data,
      save: (next) => {
        data = structuredClone(next)
      },
      now: () => time,
      hash: (value) => Promise.resolve(hashOf(value)),
      newId: () => `id${String((ids += 1)).padStart(14, '0')}`,
      archive: () => Promise.resolve(),
      summarise: () => undefined,
      // A world played alone opens no socket; neither way has wake-ups or rooms.
      sockets: () =>
        [...sockets].map(([id, { player, joined }]) => ({
          id,
          open: true,
          joined: joined && !away,
          player,
        })),
      attach: (id, player) => {
        const found = sockets.get(id)
        if (found) sockets.set(id, { ...found, player, joined: true })
      },
      send: (id, message) => {
        const data = JSON.stringify(message)
        const deliver = () => {
          const socket = sockets.get(id)?.socket
          socket?.onmessage?.(new MessageEvent('message', { data }))
        }
        if (held) held.push(deliver)
        else deliver()
      },
      close: (id) => {
        sockets.delete(id)
      },
      wakeAt: () => undefined,
      makeRoom: () => Promise.resolve(null),
    },
    map,
  )

  const failed = (call: string): WorldFailure | undefined => {
    const error = failures.get(call)
    failures.delete(call)
    return error
  }
  const refused = <T>(error: WorldFailure): Promise<WorldResult<T>> =>
    Promise.resolve({ ok: false, error })
  const given = <T>(value: T): WorldResult<T> => ({ ok: true, value })

  const api: WorldApi = {
    async createWorld(who, settings) {
      calls.push('createWorld')
      const error = failed('createWorld')
      if (error) return refused(error)
      const made = await session.create(WORLD_ID, who, settings)
      return made.ok ? given(WORLD_ID) : { ok: false, error: 'bad-world' }
    },
    async getWorld(id, who) {
      calls.push('getWorld')
      const error = failed('getWorld')
      if (error) return refused(error)
      if (id !== WORLD_ID) return refused('no-world')
      const seen = await session.view(who)
      return seen.ok ? given(seen.world) : { ok: false, error: seen.error }
    },
    async attack(id, who, target, helper) {
      calls.push(`attack:${target}`)
      const error = failed('attack')
      if (error) return refused(error)
      if (id !== WORLD_ID) return refused('no-world')
      time += DAY
      const begun = await session.attack(who, target, helper)
      if (!begun.ok) return { ok: false, error: begun.error }
      return given(begun.answer)
    },
    async nameSquire(id, who, country) {
      calls.push(`name:${country}`)
      const error = failed('nameSquire')
      if (error) return refused(error)
      if (id !== WORLD_ID) return refused('no-world')
      const named = await session.nameSquire(who, country)
      return named.ok ? given(named.world) : { ok: false, error: named.error }
    },
    async handIn(id, who, attack, moves: readonly Move[]) {
      calls.push('handIn')
      const error = failed('handIn')
      if (error) return refused(error)
      if (id !== WORLD_ID) return refused('no-world')
      time += DAY
      const handed = await session.handIn(who, attack, moves)
      return handed.ok ? given(handed.answer) : { ok: false, error: handed.error }
    },
  }

  const makeSocket: CreateWorldSocket = () => {
    const id = `socket${String((ids += 1))}`
    // Enough of a WebSocket for `useWorldSocket`.
    const socket = {
      readyState: WebSocket.OPEN,
      onopen: null as (() => void) | null,
      onmessage: null,
      onclose: null,
      send: (data: string) => void session.message(id, data),
      close: () => {
        sockets.delete(id)
      },
    }
    sockets.set(id, { player: null, joined: false, socket: socket as unknown as WebSocket })
    // It opens once the page listens.
    queueMicrotask(() => {
      socket.onopen?.()
    })
    return socket as unknown as WebSocket
  }

  return {
    api,
    calls,
    failNext: (call, error) => {
      failures.set(call, error)
    },
    socket: makeSocket,
    connect: (player) => {
      const socket = makeSocket(WORLD_ID)
      socket.send(JSON.stringify({ type: 'join', token: `token-of-player-${player}` }))
      return () => {
        socket.close()
        session.closed()
      }
    },
    dropBattles: ({ ended = false } = {}) => {
      // The world ended meanwhile, with nothing to say about this battle.
      if (ended && data !== null) data = { ...data, world: { ...data.world, endedAt: time } }
      away = true
      session.closed()
      time += STAND_IN_AWAY_MS
      session.wake()
      away = false
      session.closed()
    },
    holdSockets: () => {
      const queue: (() => void)[] = []
      held = queue
      return () => {
        held = null
        for (const deliver of queue) deliver()
      }
    },
    world: () => {
      if (data === null) throw new Error('no world was made yet')
      return data.world
    },
  }
}

/**
 * A world of a player with this token who has the countries of `own`, as in the middle of a game,
 * on Europe or on the map of `mapId`.
 */
export function worldWith(
  own: readonly string[],
  {
    lives = START_LIVES,
    field = { width: 7, height: 7, winLength: 5 },
    mapId = 'europe',
    map = WORLD_MAPS[mapId],
  }: {
    lives?: number
    field?: World['field']
    mapId?: WorldMapId
    map?: WorldMap
  } = {},
  start = Date.UTC(2026, 11, 1, 12),
): World {
  const [first = 'NLD'] = own
  const made = createWorld(map, {
    field,
    players: [{ id: '1', shape: 'cross', name: '', country: first }],
    now: start,
  })
  if (!made.ok) throw new Error(`the world was not made: ${made.error}`)
  const owners = { ...made.world.owners }
  for (const code of own) owners[code] = { kind: 'player', id: '1' }
  return {
    ...made.world,
    owners,
    players: made.world.players.map((player) => ({ ...player, lives })),
  }
}

/** A world as the server tells it to the player of it (`you`), for a story. */
export function viewOf(world: World, map: WorldMapId = 'europe'): WorldView {
  return {
    id: WORLD_ID,
    map,
    ...world,
    players: [...world.players],
    battles: [...world.battles],
    fights: [...world.fights],
    squires: [...(world.squires ?? [])],
    you: '1',
  }
}

/** The names of the sixteen players of `sixteenView`, the first one is you (id `1`). */
export const SIXTEEN_NAMES = [
  'Anna', 'Sanne', 'Ties', 'Bas', 'Fenna', 'Jelmer', 'Marije', 'Pieter',
  'Lisanne', 'Thomas', 'Geertje', 'Sjoerd', 'Aukje', 'Douwe', 'Wytske', 'Nynke',
] as const // prettier-ignore

/**
 * A world of sixteen on Eurasia (#281), as the server tells it to the first player: everybody began
 * in a country that touches no other start, you (a cross) hold Poland as well.
 */
export function sixteenView(): WorldView {
  const map = WORLD_MAPS.eurasia
  const starts: string[] = []
  for (const { code } of map) {
    if (starts.length < 16 && nearbyStart(map, code, starts) === null) starts.push(code)
  }
  const made = createWorld(map, {
    mapId: 'eurasia',
    field: { width: 7, height: 7, winLength: 5 },
    players: starts.map((country, index) => ({
      id: String(index + 1),
      shape: SHAPE_IDS[index] ?? 'cross',
      name: SIXTEEN_NAMES[index] ?? '',
      country,
    })),
    now: Date.UTC(2026, 11, 28, 12),
  })
  if (!made.ok) throw new Error(`the world was not made: ${made.error}`)
  return viewOf(made.world, 'eurasia')
}

/**
 * The world as it is right after a battle for `country` ended with `result`, from a world in which
 * you have the countries of `own`: for the stories of what is said after a battle. A world that
 * ended took `days` days.
 */
export function afterBattle(
  result: BattleResult,
  country: string,
  own: readonly string[],
  {
    lives = START_LIVES,
    days = 0,
    mapId = 'europe',
  }: { lives?: number; days?: number; mapId?: WorldMapId } = {},
): WorldView {
  const start = Date.UTC(2026, 11, 1, 12)
  const before = worldWith(own, { lives, mapId }, start)
  const begun = startBattle(before, WORLD_MAPS[mapId], '1', country, new Set(['1']), start)
  if (!begun.ok) throw new Error(`${country} can't be attacked: ${begun.error}`)
  const finished = finishBattle(begun.world, {
    country,
    attacker: '1',
    result,
    gameId: 'game00000000001',
    now: start + days * 24 * 60 * 60 * 1000,
  })
  if (!finished.ok) throw new Error('the battle was not finished')
  return viewOf(finished.world, mapId)
}

/** The token-less ids of the three players of the shared world of the tests and stories. */
export const YOU = '1'
export const SANNE = '2'
export const TIES = '3'

/**
 * A world three people play together, as the server tells it to you: you (cross) have the
 * Netherlands, Belgium and Germany, Sanne (circle) has France and Ties (square) has Czechia.
 */
export function togetherView(change: Partial<World> = {}): WorldView {
  const made = createWorld(EUROPE, {
    field: { width: 7, height: 7, winLength: 5 },
    players: [
      { id: YOU, shape: 'cross', name: 'Anna', country: 'NLD' },
      { id: SANNE, shape: 'circle', name: 'Sanne', country: 'FRA' },
      { id: TIES, shape: 'square', name: 'Ties', country: 'CZE' },
    ],
    now: Date.UTC(2026, 11, 1, 12),
  })
  if (!made.ok) throw new Error(`the world was not made: ${made.error}`)
  const mine = { kind: 'player', id: YOU } as const
  const owners = { ...made.world.owners, BEL: mine, DEU: mine }
  return viewOf({ ...made.world, owners, ...change })
}
