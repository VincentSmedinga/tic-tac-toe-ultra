import { describe, expect, it } from 'vitest'
import type { Move } from '../shared/game/index.ts'
import type { FieldSettings } from '../shared/room.ts'
import type { ShapeId } from '../shared/shapes.ts'
import { SHAPE_IDS } from '../shared/shapes.ts'
import { ASIA } from '../shared/world/asia.ts'
import { WORLD_MAPS } from '../shared/world/maps.ts'
import { nearbyStart } from '../shared/world/rules.ts'
import type { WorldMap } from '../shared/world/rules.ts'
import type { ShapeTable } from '../shared/world/shapes.ts'
import {
  attackAnswerSchema,
  attackSchema,
  worldServerMessageSchema,
  worldSummarySchema,
} from '../shared/world-protocol.ts'
import type {
  Challenge,
  SharedWorld,
  WorldServerMessage,
  WorldState,
  WorldSummary,
} from '../shared/world-protocol.ts'
import type { Owner as WorldOwner } from '../shared/world/rules.ts'
import type { Owner } from './archive-store.ts'
import { AWAY_MS, STAND_IN_AWAY_MS } from './room-logic.ts'
import type { Finished, HouseSeat } from './room-logic.ts'
import {
  ANSWER_MS,
  CLOSE_UNKNOWN_WORLD,
  DUEL_MS,
  MAKING_ROOM_MS,
  WorldSession,
} from './world-session.ts'
import type { WorldData, WorldHost, WorldSocket } from './world-session.ts'

/** A small map: AAA – BBB – CCC over land, and the island DDD over sea from AAA. */
const MAP: WorldMap = [
  { code: 'AAA', level: 'easy', character: 'balanced', land: ['BBB'], sea: ['DDD'] },
  { code: 'BBB', level: 'medium', character: 'defender', land: ['AAA', 'CCC'], sea: [] },
  { code: 'CCC', level: 'hard', character: 'wild', land: ['BBB'], sea: [] },
  { code: 'DDD', level: 'easy', character: 'attacker', land: [], sea: ['AAA'] },
  // Countries that touch nothing: a shared world is made with its players apart (#258).
  { code: 'ZZA', level: 'easy', character: 'balanced', land: [], sea: [] },
  { code: 'ZZB', level: 'easy', character: 'balanced', land: [], sea: [] },
  { code: 'ZZC', level: 'easy', character: 'balanced', land: [], sea: [] },
]

/** The shapes of the small map's countries: the bots of BBB and DDD play the circle first. */
const SHAPES: ShapeTable = {
  AAA: ['star', 'plus'],
  BBB: ['circle', 'heart'],
  CCC: ['circle', 'fort'],
  DDD: ['circle', 'moon'],
  ZZA: ['circle', 'heart'],
  ZZB: ['circle', 'heart'],
  ZZC: ['circle', 'heart'],
}

const FIELD = { width: 7, height: 7, winLength: 5 }
const WORLD_ID = 'world00000000001'
const ANNA = 'token-of-anna-0001'
const BAS = 'token-of-bas-00002'
const CEES = 'token-of-cees-0003'
const STRANGER = 'token-of-somebody-else'

/** Anna (1, the cross) begins in AAA, Bas (2, the heart) in BBB, Cees (3, the circle) in CCC. */
const THREE: SharedWorld = {
  field: FIELD,
  players: [
    { token: ANNA, name: 'Anna', shape: 'cross', country: 'AAA' },
    { token: BAS, name: 'Bas', shape: 'heart', country: 'BBB' },
    { token: CEES, name: 'Cees', shape: 'circle', country: 'CCC' },
  ],
}

/** A world's host in memory: sockets in a list, a clock a test moves on, rooms that are written down. */
class FakeWorldHost implements WorldHost {
  data: WorldData | null = null
  time = 1_700_000_000_000
  wake: number | null = null
  /** Whether a room can be made: a test makes it fail. */
  roomsWork = true
  readonly rooms: { field: FieldSettings; seats: HouseSeat[] }[] = []
  readonly archived: { id: string; game: Finished }[] = []
  readonly summaries: { summary: WorldSummary; owners: Owner[] }[] = []
  readonly sent: { id: string; message: WorldServerMessage }[] = []
  readonly closes: { id: string; code: number; reason: string }[] = []
  private readonly sockets_ = new Map<string, WorldSocket>()
  private ids = 0

  load() {
    return this.data
  }
  save(data: WorldData) {
    this.data = structuredClone(data)
  }
  now() {
    return this.time
  }
  hash(token: string) {
    return Promise.resolve(`hash-of-${token}`)
  }
  newId() {
    return `id${String((this.ids += 1)).padStart(14, '0')}`
  }
  archive(id: string, game: Finished) {
    this.archived.push({ id, game })
    return Promise.resolve()
  }
  summarise(summary: WorldSummary, owners: Owner[]) {
    // What the world hands the archive must be what the archive reads back.
    expect(worldSummarySchema.parse(JSON.parse(JSON.stringify(summary)))).toEqual(summary)
    this.summaries.push({ summary, owners })
  }
  sockets() {
    return [...this.sockets_.values()]
  }
  attach(id: string, player: string | null) {
    const socket = this.sockets_.get(id)
    if (socket) this.sockets_.set(id, { ...socket, joined: true, player })
  }
  send(id: string, message: WorldServerMessage) {
    // Everything the world says must be what the app reads.
    expect(worldServerMessageSchema.parse(JSON.parse(JSON.stringify(message)))).toEqual(message)
    this.sent.push({ id, message })
  }
  close(id: string, code: number, reason: string) {
    this.closes.push({ id, code, reason })
    this.drop(id)
  }
  wakeAt(at: number | null) {
    this.wake = at
  }
  makeRoom(field: FieldSettings, seats: HouseSeat[]) {
    this.rooms.push({ field, seats })
    return Promise.resolve(this.roomsWork ? `BCD${'FGHJK'[this.rooms.length - 1] ?? 'Z'}` : null)
  }

  connect(id: string) {
    this.sockets_.set(id, { id, open: true, joined: false, player: null })
  }
  drop(id: string) {
    const socket = this.sockets_.get(id)
    if (socket) this.sockets_.set(id, { ...socket, open: false })
  }
  received(id: string): WorldServerMessage[] {
    return this.sent.filter((entry) => entry.id === id).map(({ message }) => message)
  }
  lastState(id: string): WorldState {
    const last = this.received(id)
      .filter((message) => message.type === 'state')
      .at(-1)
    if (last?.type !== 'state') throw new Error(`${id} got no state`)
    return last
  }
}

/** The countries that touch nothing, in which the players of `shared` begin. */
const ZEES = ['ZZA', 'ZZB', 'ZZC']

/**
 * A shared world as it is a while after it began. The rules don't let players begin next to each
 * other (#258), so the world is made with the players apart, in ZZA, ZZB, …, and then each player
 * is put in the country the test wants: the position of a world that has been played.
 */
async function shared(settings: SharedWorld = THREE) {
  const made = await sharedApart(settings)
  const data = made.host.data
  if (data === null) throw new Error('no world')
  made.host.data = placed(
    data,
    settings.players.map(({ country }, index) => ({
      id: String(index + 1),
      from: ZEES[index] ?? 'ZZA',
      country,
    })),
  )
  return made
}

/** The world with these players moved from the country they began in to another one. */
function placed(
  data: WorldData,
  moves: readonly { id: string; from: string; country: string }[],
): WorldData {
  const owners: Record<string, WorldOwner> = { ...data.world.owners }
  for (const { id, from, country } of moves) {
    owners[from] = { kind: 'bot', country: from }
    owners[country] = { kind: 'player', id }
  }
  const players = data.world.players.map((player) => {
    const move = moves.find(({ id }) => id === player.id)
    return move ? { ...player, country: move.country } : player
  })
  return { ...data, world: { ...data.world, owners, players } }
}

/** A shared world as it is made: the players begin apart, in ZZA, ZZB, … */
async function sharedApart(settings: SharedWorld = THREE) {
  const host = new FakeWorldHost()
  const session = new WorldSession(host, MAP, SHAPES)
  const apart = settings.players.map((player, index) => ({
    ...player,
    country: ZEES[index] ?? 'ZZA',
  }))
  expect(await session.createTogether(WORLD_ID, { ...settings, players: apart })).toEqual({
    ok: true,
  })
  return { host, session }
}

/** Opens a socket and joins with a token. */
async function join(
  { host, session }: Awaited<ReturnType<typeof shared>>,
  id: string,
  token: string,
) {
  host.connect(id)
  await session.message(id, JSON.stringify({ type: 'join', token }))
}

/** Closes a socket, as when a phone loses its connection. */
function leave({ host, session }: Awaited<ReturnType<typeof shared>>, id: string) {
  host.drop(id)
  session.closed()
}

async function challenged(
  world: Awaited<ReturnType<typeof shared>>,
  token: string,
  country: string,
): Promise<Challenge> {
  const begun = await world.session.attack(token, country)
  if (!begun.ok) throw new Error(`the attack on ${country} was refused: ${begun.error}`)
  const answer = attackAnswerSchema.parse(begun.answer)
  if (!('challenge' in answer)) throw new Error(`the attack on ${country} sent no challenge`)
  return answer.challenge
}

async function defend(world: Awaited<ReturnType<typeof shared>>, id: string, challenge: string) {
  await world.session.message(id, JSON.stringify({ type: 'defend', challenge }))
}

function movesOf(shapes: readonly [ShapeId, ShapeId], cells: readonly [number, number][]): Move[] {
  return cells.map(([x, y], index) => ({ player: shapes[index % 2] ?? shapes[0], x, y }))
}

/** The attacker makes five in a row along the top. */
const ATTACKER_WINS: [number, number][] = [
  [0, 0], [0, 6], [1, 0], [1, 6], [2, 0], [2, 6], [3, 0], [3, 6], [4, 0],
] // prettier-ignore

/** The bot makes five in a row along the bottom. */
const BOT_WINS: [number, number][] = [
  [0, 0], [0, 6], [0, 2], [1, 6], [0, 4], [2, 6], [6, 0], [3, 6], [6, 2], [4, 6],
] // prettier-ignore

/** Anna and Bas are there, each on a socket of their own ("anna", "bas"); Cees isn't. */
async function annaAndBas() {
  const world = await shared()
  await join(world, 'anna', ANNA)
  await join(world, 'bas', BAS)
  return world
}

describe('making a world together', () => {
  it('takes two to eight players, as 1, 2, …, keeping only the hash of each token', async () => {
    const { host } = await shared()
    const data = host.data
    expect(data?.world.players.map(({ id, name, shape, country, lives }) => [id, name, shape, country, lives])).toEqual([
      ['1', 'Anna', 'cross', 'AAA', 3],
      ['2', 'Bas', 'heart', 'BBB', 3],
      ['3', 'Cees', 'circle', 'CCC', 3],
    ]) // prettier-ignore
    expect(data?.tokens).toEqual({
      '1': `hash-of-${ANNA}`,
      '2': `hash-of-${BAS}`,
      '3': `hash-of-${CEES}`,
    })
    expect(JSON.stringify(data)).not.toContain(`"${ANNA}"`)
  })

  it('plays on the map it is given, Asia, and on Europe without one', async () => {
    const asia: SharedWorld = {
      map: 'asia',
      field: FIELD,
      players: [
        { token: ANNA, name: 'Anna', shape: 'cross', country: 'TUR' },
        { token: BAS, name: 'Bas', shape: 'heart', country: 'JPN' },
      ],
    }
    // On the maps the worlds name, as the Durable Object plays them.
    const host = new FakeWorldHost()
    const session = new WorldSession(host)
    expect(await session.createTogether(WORLD_ID, asia)).toEqual({ ok: true })
    expect(host.data?.map).toBe('asia')
    expect(Object.keys(host.data?.world.owners ?? {})).toHaveLength(48)
    expect(host.summaries.at(-1)?.summary.map).toBe('asia')
    const world = { host, session }
    await join(world, 'anna', ANNA)
    expect(host.lastState('anna').world.map).toBe('asia')
    const begun = await session.attack(ANNA, 'GEO')
    if (!begun.ok) throw new Error(begun.error)
    expect(attackSchema.parse(begun.answer).defender.country).toBe('GEO')
    expect(await session.attack(ANNA, 'GRC')).toEqual({ ok: false, error: 'not-neighbour' })

    expect(host.data?.world.easier).toBeUndefined()
    const easier = new FakeWorldHost()
    expect(
      await new WorldSession(easier).createTogether(WORLD_ID, { ...asia, easier: true }),
    ).toEqual({
      ok: true,
    })
    expect(easier.data?.world.easier).toBe(true)

    const inEurope = new WorldSession(new FakeWorldHost())
    expect(
      await inEurope.createTogether(WORLD_ID, {
        ...asia,
        map: 'europe',
      }),
    ).toEqual({ ok: false, error: 'bad-world' })
    const europe = new FakeWorldHost()
    const players = [
      { token: ANNA, name: 'Anna', shape: 'cross' as const, country: 'NLD' },
      { token: BAS, name: 'Bas', shape: 'heart' as const, country: 'TUR' },
    ]
    expect(
      await new WorldSession(europe).createTogether(WORLD_ID, { field: FIELD, players }),
    ).toEqual({ ok: true })
    expect(europe.data?.map).toBe('europe')
    expect(Object.keys(europe.data?.world.owners ?? {})).toHaveLength(47)
  })

  it('is bad-world with one player or nine, two with one shape, country or token, or a small field', async () => {
    const player = (index: number, changes: Partial<SharedWorld['players'][number]> = {}) => ({
      token: `token-of-player-${String(index).padStart(4, '0')}`,
      name: `P${String(index)}`,
      shape: (['cross', 'circle', 'heart', 'square', 'star', 'plus', 'drop', 'eye', 'moon'] as const)[index] ?? 'cross',
      country: ['AAA', 'BBB', 'CCC', 'DDD'][index] ?? 'AAA',
      ...changes,
    }) // prettier-ignore
    const nine = Array.from({ length: 9 }, (_, index) => player(index, { country: 'AAA' }))
    const cases: SharedWorld['players'][] = [
      [player(0)],
      nine,
      [player(0), player(1, { shape: 'cross' })],
      [player(0), player(1, { country: 'AAA' })],
      [player(0), player(1, { token: player(0).token })],
      [player(0), player(1, { country: 'ZZZ' })],
    ]
    for (const players of cases) {
      const session = new WorldSession(new FakeWorldHost(), MAP, SHAPES)
      expect(await session.createTogether(WORLD_ID, { field: FIELD, players })).toEqual({
        ok: false,
        error: 'bad-world',
      })
    }
    const small = new WorldSession(new FakeWorldHost(), MAP, SHAPES)
    const smallField = {
      field: { width: 5, height: 5, winLength: 4 },
      players: [player(0), player(1)],
    }
    expect(await small.createTogether(WORLD_ID, smallField)).toEqual({
      ok: false,
      error: 'bad-world',
    })
  })

  it('is taken when the id has a world already', async () => {
    const { session } = await shared()
    expect(await session.createTogether(WORLD_ID, THREE)).toEqual({ ok: false, error: 'taken' })
  })
})

describe('a world of sixteen on Eurasia (#281)', () => {
  /** Sixteen players with a shape and a country each, none beginning next to another. */
  function sixteen(): SharedWorld['players'] {
    const map = WORLD_MAPS.eurasia
    const starts: string[] = []
    for (const { code } of map) {
      if (starts.length < 17 && nearbyStart(map, code, starts) === null) starts.push(code)
    }
    return starts.map((country, index) => ({
      token: `token-of-player-${String(index).padStart(4, '0')}`,
      name: `Speler ${String(index + 1)}`,
      shape: SHAPE_IDS[index] ?? 'cross',
      country,
    }))
  }

  it('is made with sixteen players, each with a token, a shape and a country, and not with seventeen', async () => {
    const players = sixteen()
    const host = new FakeWorldHost()
    const session = new WorldSession(host)
    const world = { map: 'eurasia' as const, field: FIELD }
    expect(await session.createTogether(WORLD_ID, { ...world, players })).toEqual({
      ok: false,
      error: 'bad-world',
    })
    expect(
      await session.createTogether(WORLD_ID, { ...world, players: players.slice(0, 16) }),
    ).toEqual({
      ok: true,
    })
    expect(host.data?.world.players).toHaveLength(16)
    expect(Object.keys(host.data?.tokens ?? {})).toHaveLength(16)
    expect(new Set(host.data?.world.players.map(({ shape }) => shape)).size).toBe(16)
    // The same sixteen in Europe, which takes eight, is refused.
    expect(
      await new WorldSession(new FakeWorldHost()).createTogether(WORLD_ID, {
        ...world,
        map: 'europe',
        players: players.slice(0, 16),
      }),
    ).toEqual({ ok: false, error: 'bad-world' })
  })

  it('lets all sixteen join, and the last one attack', async () => {
    const players = sixteen().slice(0, 16)
    const host = new FakeWorldHost()
    const session = new WorldSession(host)
    await session.createTogether(WORLD_ID, { map: 'eurasia', field: FIELD, players })
    const world = { host, session }
    for (const [index, { token }] of players.entries())
      await join(world, `s${String(index)}`, token)
    for (let index = 0; index < 16; index++) {
      expect(host.lastState(`s${String(index)}`).world.players).toHaveLength(16)
    }
    const last = players[15]
    const home = WORLD_MAPS.eurasia.find(({ code }) => code === last?.country)
    const target = home?.land[0] ?? home?.sea[0]
    if (!last || !target) throw new Error('no neighbour to attack')
    const begun = await session.attack(last.token, target)
    if (!begun.ok) throw new Error(begun.error)
    expect(attackSchema.parse(begun.answer)).toMatchObject({ defender: { country: target } })
  })
})

describe('who is there', () => {
  it('counts a player while one of their sockets is open, and tells everybody', async () => {
    const world = await shared()
    const { host } = world
    await join(world, 'anna', ANNA)
    expect(host.lastState('anna')).toMatchObject({ there: ['1'], world: { you: '1' } })
    await join(world, 'bas', BAS)
    await join(world, 'bas-phone', BAS)
    expect(host.lastState('anna').there).toEqual(['1', '2'])
    leave(world, 'bas')
    // Bas still has his phone.
    expect(host.lastState('anna').there).toEqual(['1', '2'])
    leave(world, 'bas-phone')
    expect(host.lastState('anna').there).toEqual(['1'])
    expect(host.data?.away).toMatchObject({ '2': host.time })
    host.time += 5000
    await join(world, 'bas', BAS)
    expect(host.lastState('anna').there).toEqual(['1', '2'])
    expect(host.data?.away).not.toHaveProperty('2')
  })

  it('lets anybody else look, without ever counting them as there', async () => {
    const world = await shared()
    await join(world, 'look', STRANGER)
    await join(world, 'anna', ANNA)
    const seen = world.host.lastState('look')
    expect(seen.there).toEqual(['1'])
    expect(seen.world.you).toBeUndefined()
    expect(seen.world.id).toBe(WORLD_ID)
    await defend(world, 'look', 'id00000000000001')
    expect(world.host.received('look').at(-1)).toEqual({ type: 'error', error: 'not-player' })
  })

  it('refuses a message that is none, a defence before joining, and closes a socket of no world', async () => {
    const world = await shared()
    world.host.connect('new')
    await world.session.message('new', 'not json')
    await defend(world, 'new', 'id00000000000001')
    expect(world.host.received('new')).toEqual([
      { type: 'error', error: 'invalid-message' },
      { type: 'error', error: 'not-joined' },
    ])
    const empty = new FakeWorldHost()
    empty.connect('lost')
    await new WorldSession(empty, MAP, SHAPES).message(
      'lost',
      JSON.stringify({ type: 'join', token: ANNA }),
    )
    expect(empty.closes).toEqual([{ id: 'lost', code: CLOSE_UNKNOWN_WORLD, reason: 'no-world' }])
  })

  it('locks the countries of a player who is not there', async () => {
    const world = await shared()
    await join(world, 'anna', ANNA)
    expect(await world.session.attack(ANNA, 'BBB')).toEqual({ ok: false, error: 'locked' })
    // A bot country can still be attacked: it is always there.
    const begun = await world.session.attack(ANNA, 'DDD')
    expect(begun.ok && attackSchema.parse(begun.answer).defender.country).toBe('DDD')
  })
})

describe('the challenge', () => {
  it('sends the player who is there a challenge, and keeps the country busy', async () => {
    const world = await annaAndBas()
    const { host } = world
    const challenge = await challenged(world, ANNA, 'BBB')
    expect(challenge).toEqual({
      id: challenge.id,
      country: 'BBB',
      attacker: '1',
      defender: '2',
      until: host.time + ANSWER_MS,
    })
    expect(host.lastState('bas').challenges).toEqual([challenge])
    expect(host.lastState('bas').world.fights).toMatchObject([{ country: 'BBB', attacker: '1' }])
    expect(host.wake).toBe(challenge.until)
    await join(world, 'cees', CEES)
    // Bas is in a battle: nobody else can challenge him, nor he anybody.
    expect(await world.session.attack(CEES, 'BBB')).toEqual({ ok: false, error: 'busy' })
    expect(await world.session.attack(BAS, 'CCC')).toEqual({ ok: false, error: 'busy' })
    // Anna's challenge isn't dropped for a new attack, as a battle against a bot would be.
    expect(await world.session.attack(ANNA, 'DDD')).toEqual({ ok: false, error: 'busy' })
  })

  it('makes a room for the two when the defender answers in time, and sends both its code', async () => {
    const world = await annaAndBas()
    const { host } = world
    const challenge = await challenged(world, ANNA, 'BBB')
    host.time += ANSWER_MS
    await defend(world, 'bas', challenge.id)
    expect(host.rooms).toEqual([
      {
        field: FIELD,
        seats: [
          { token: `hash-of-${ANNA}`, name: 'Anna', shape: 'cross' },
          { token: `hash-of-${BAS}`, name: 'Bas', shape: 'heart' },
        ],
      },
    ])
    expect(host.lastState('anna').room).toBe('BCDF')
    expect(host.lastState('bas').room).toBe('BCDF')
    expect(host.lastState('bas').challenges).toEqual([])
    expect(host.data?.duels).toEqual([
      {
        id: challenge.id,
        country: 'BBB',
        attacker: '1',
        defender: '2',
        room: 'BCDF',
        since: host.time,
      },
    ])
    // The minute is over, but only the room's report, or its lapse, ends the battle now.
    expect(host.wake).toBe(host.time + DUEL_MS)
    world.session.wake()
    expect(host.lastState('anna').attack).toBeUndefined()
    expect(host.lastState('anna').room).toBe('BCDF')
  })

  it('turns an answered challenge whose room never came into a battle against a bot', async () => {
    const world = await annaAndBas()
    const { host, session } = world
    const challenge = await challenged(world, ANNA, 'BBB')
    // As when the world was reset while it was making the room: answered, and no room.
    const data = host.data
    if (data === null) throw new Error('no world')
    host.data = { ...data, challenges: [{ ...challenge, answered: true }] }
    host.time = challenge.until + MAKING_ROOM_MS - 1
    session.wake()
    expect(host.lastState('anna').attack).toBeUndefined()
    host.time += 1
    session.wake()
    expect(host.lastState('anna').attack).toMatchObject({ id: challenge.id, country: 'BBB' })
  })

  it('takes "defend" only from the defender, and only within the minute', async () => {
    const world = await annaAndBas()
    const { host } = world
    const challenge = await challenged(world, ANNA, 'BBB')
    await defend(world, 'anna', challenge.id)
    expect(host.received('anna').at(-1)).toEqual({ type: 'error', error: 'no-challenge' })
    host.time += ANSWER_MS + 1
    await defend(world, 'bas', challenge.id)
    expect(host.received('bas').at(-1)).toEqual({ type: 'error', error: 'no-challenge' })
    expect(host.rooms).toEqual([])
  })

  it('becomes a battle against a bot at the country level when nobody answers in a minute', async () => {
    const world = await annaAndBas()
    const { host, session } = world
    const challenge = await challenged(world, ANNA, 'BBB')
    host.time = challenge.until - 1
    session.wake()
    expect(host.lastState('anna').attack).toBeUndefined()
    host.time = challenge.until
    session.wake()
    const attack = host.lastState('anna').attack
    expect(attack).toEqual({
      id: challenge.id,
      country: 'BBB',
      defender: { country: 'BBB', level: 'medium', character: 'defender' },
      shapes: ['cross', 'circle'],
    })
    expect(host.lastState('bas').attack).toBeUndefined()
    expect(host.lastState('bas').challenges).toEqual([])
    // Bas stays busy until Anna hands it in; its result counts as if he had played.
    expect(await session.attack(BAS, 'CCC')).toEqual({ ok: false, error: 'busy' })
    if (attack === undefined) throw new Error('no attack')
    const handed = await session.handIn(ANNA, attack.id, movesOf(attack.shapes, ATTACKER_WINS))
    expect(handed.ok && handed.answer.world.owners.BBB).toEqual({ kind: 'player', id: '1' })
    expect(handed.ok && handed.answer.world.battles).toMatchObject([
      { country: 'BBB', attacker: '1', defender: { kind: 'player', id: '2' }, result: 'attacker' },
    ])
    expect(host.archived[0]?.game.players).toEqual([
      { id: 'cross', name: 'Anna' },
      { id: 'circle', ai: { level: 'medium', character: 'defender' }, country: 'BBB' },
    ])
  })

  it('stands in with the bot of the country on the map the world names, Asia', async () => {
    const host = new FakeWorldHost()
    const session = new WorldSession(host)
    const asia: SharedWorld = {
      map: 'asia',
      field: FIELD,
      players: [
        { token: ANNA, name: 'Anna', shape: 'cross', country: 'TUR' },
        { token: BAS, name: 'Bas', shape: 'heart', country: 'JPN' },
      ],
    }
    expect(await session.createTogether(WORLD_ID, asia)).toEqual({ ok: true })
    // Players can't begin next to each other (#258): Bas has moved to Iran since.
    const data = host.data
    if (data === null) throw new Error('no world')
    host.data = placed(data, [{ id: '2', from: 'JPN', country: 'IRN' }])
    const world = { host, session }
    await join(world, 'anna', ANNA)
    await join(world, 'bas', BAS)
    const challenge = await challenged(world, ANNA, 'IRN')
    host.time = challenge.until
    session.wake()
    const iran = ASIA.find(({ code }) => code === 'IRN')
    expect(iran?.level).toBe('hard')
    expect(host.lastState('anna').attack?.defender).toEqual({
      country: 'IRN',
      level: iran?.level,
      character: iran?.character,
    })
    // The bot of Iran plays with its primary shape, the infinity sign (IRN in shapes.ts).
    expect(host.lastState('anna').attack?.shapes).toEqual(['cross', 'infinity'])
  })

  it('costs the attacker a life, and not the defender the country, when the bot standing in wins', async () => {
    const world = await annaAndBas()
    const { host, session } = world
    const challenge = await challenged(world, ANNA, 'BBB')
    host.time = challenge.until
    session.wake()
    const attack = attackSchema.parse(host.lastState('anna').attack)
    const handed = await session.handIn(ANNA, attack.id, movesOf(attack.shapes, BOT_WINS))
    if (!handed.ok) throw new Error(handed.error)
    expect(handed.answer.world.owners.BBB).toEqual({ kind: 'player', id: '2' })
    expect(handed.answer.world.players.map(({ lives }) => lives)).toEqual([2, 3, 3])
  })

  it('becomes a battle against a bot at once when the defender goes away', async () => {
    const world = await annaAndBas()
    const { host } = world
    const challenge = await challenged(world, ANNA, 'BBB')
    leave(world, 'bas')
    expect(host.lastState('anna').challenges).toEqual([])
    expect(host.lastState('anna').attack).toMatchObject({ id: challenge.id, country: 'BBB' })
  })

  it('becomes a battle against a bot when the room for the two cannot be made', async () => {
    const world = await annaAndBas()
    world.host.roomsWork = false
    const challenge = await challenged(world, ANNA, 'BBB')
    await defend(world, 'bas', challenge.id)
    expect(world.host.lastState('anna').attack).toMatchObject({ id: challenge.id })
    expect(world.host.lastState('anna').room).toBeUndefined()
  })

  it('lets a battle against a bot that stands in for a player lapse once its attacker is away ten minutes', async () => {
    const world = await annaAndBas()
    const { host, session } = world
    const challenge = await challenged(world, ANNA, 'BBB')
    host.time = challenge.until
    session.wake()
    leave(world, 'anna')
    expect(host.wake).toBe(host.time + STAND_IN_AWAY_MS)
    // A minute away, what loses a battle in a room, is no longer enough.
    host.time += AWAY_MS
    session.wake()
    expect(host.data?.attacks).toHaveLength(1)
    host.time += STAND_IN_AWAY_MS - AWAY_MS - 1
    session.wake()
    expect(host.data?.attacks).toHaveLength(1)
    host.time += 1
    session.wake()
    // Changed nothing, and Bas isn't busy any more.
    expect(host.data?.attacks).toEqual([])
    expect(host.lastState('bas').world.fights).toEqual([])
    expect(host.lastState('bas').world.players.map(({ lives }) => lives)).toEqual([3, 3, 3])
    expect(host.wake).toBeNull()
  })
})

describe('a battle between two players', () => {
  async function inRoom() {
    const world = await annaAndBas()
    const challenge = await challenged(world, ANNA, 'BBB')
    await defend(world, 'bas', challenge.id)
    return world
  }

  it('gives the attacker who wins the country', async () => {
    const { host, session } = await inRoom()
    session.report('BCDF', { kind: 'over', round: 0, winner: 'cross', gameId: 'game000000000001' })
    const { world } = host.lastState('bas')
    expect(world.owners.BBB).toEqual({ kind: 'player', id: '1' })
    expect(world.battles).toMatchObject([{ result: 'attacker', gameId: 'game000000000001' }])
    expect(host.lastState('bas').room).toBeUndefined()
    // Bas lost his only country while defending: he is out, with his lives, and can still look.
    expect(world.players[1]?.lives).toBe(3)
    expect(await session.attack(BAS, 'AAA')).toEqual({ ok: false, error: 'out' })
  })

  it('costs only the attacker a life when the defender wins, and a draw changes nothing', async () => {
    const world = await inRoom()
    const { host, session } = world
    session.report('BCDF', { kind: 'over', round: 0, winner: 'heart', gameId: 'game000000000001' })
    expect(host.lastState('anna').world.owners.BBB).toEqual({ kind: 'player', id: '2' })
    expect(host.lastState('anna').world.players.map(({ lives }) => lives)).toEqual([2, 3, 3])
    const again = await challenged(world, ANNA, 'BBB')
    await defend(world, 'bas', again.id)
    session.report('BCDG', { kind: 'over', round: 0, winner: null, gameId: 'game000000000002' })
    const after = host.lastState('anna').world
    expect(after.players.map(({ lives }) => lives)).toEqual([2, 3, 3])
    expect(after.battles.map(({ result }) => result)).toEqual(['defender', 'draw'])
    expect(after.fights).toEqual([])
  })

  it('takes a battle lost by being away, with no game kept', async () => {
    const { host, session } = await inRoom()
    // The room reports it so: Anna was there, Bas was away for a minute.
    session.report('BCDF', { kind: 'over', round: 0, winner: 'cross' })
    expect(host.lastState('anna').world.battles).toMatchObject([
      { result: 'attacker', gameId: null },
    ])
  })

  it('lets a battle in a room that never reports lapse, changing nothing, so that nobody stays busy', async () => {
    const { host, session } = await inRoom()
    const since = host.time
    host.time = since + DUEL_MS - 1
    session.wake()
    expect(host.lastState('anna').room).toBe('BCDF')
    host.time = since + DUEL_MS
    session.wake()
    const { world } = host.lastState('bas')
    expect(host.lastState('anna').room).toBeUndefined()
    expect(world.fights).toEqual([])
    expect(world.battles).toEqual([])
    expect(world.owners.BBB).toEqual({ kind: 'player', id: '2' })
    expect(world.players.map(({ lives }) => lives)).toEqual([3, 3, 3])
    expect(host.wake).toBeNull()
    // A report that comes after all changes nothing.
    session.report('BCDF', { kind: 'over', round: 0, winner: 'cross', gameId: 'game000000000001' })
    expect(host.lastState('bas').world.owners.BBB).toEqual({ kind: 'player', id: '2' })
  })

  it('ignores a report of a room it has no battle in, and a round that started', async () => {
    const { host, session } = await inRoom()
    const before = host.data
    session.report('ZZZZ', { kind: 'over', round: 0, winner: 'cross', gameId: 'game000000000001' })
    session.report('BCDF', { kind: 'started', round: 1, playing: [] })
    expect(host.data).toEqual(before)
  })

  it('gives all the countries of a player who loses their last life to the player who took it, and the world goes on', async () => {
    const world = await annaAndBas()
    const { host, session } = world
    await join(world, 'cees', CEES)
    for (const round of [1, 2, 3]) {
      const challenge = await challenged(world, ANNA, 'BBB')
      await defend(world, 'bas', challenge.id)
      session.report(`BCD${'FGH'[round - 1] ?? ''}`, {
        kind: 'over',
        round: 0,
        winner: 'heart',
        gameId: `game00000000000${String(round)}`,
      })
    }
    const { world: after } = host.lastState('cees')
    expect(after.players.map(({ lives }) => lives)).toEqual([0, 3, 3])
    expect(after.owners).toMatchObject({ AAA: { kind: 'player', id: '2' } })
    expect(after.endedAt).toBeNull()
    // Anna is out but can still look; Bas and Cees play on.
    expect(host.lastState('anna').world.you).toBe('1')
    expect(await session.attack(ANNA, 'DDD')).toEqual({ ok: false, error: 'out' })
    const next = await challenged(world, CEES, 'BBB')
    expect(next).toMatchObject({ attacker: '3', defender: '2' })
  })
})

describe('the summary of a shared world for the archive', () => {
  it('names every player with the hash of their token, so each of them finds the world', async () => {
    const { host } = await sharedApart()
    expect(host.summaries).toHaveLength(1)
    expect(host.summaries[0]?.owners).toEqual([
      { token: `hash-of-${ANNA}`, player: '1' },
      { token: `hash-of-${BAS}`, player: '2' },
      { token: `hash-of-${CEES}`, player: '3' },
    ])
    expect(host.summaries[0]?.summary.players).toEqual([
      { id: '1', name: 'Anna', shape: 'cross', country: 'ZZA', lives: 3, countries: 1 },
      { id: '2', name: 'Bas', shape: 'heart', country: 'ZZB', lives: 3, countries: 1 },
      { id: '3', name: 'Cees', shape: 'circle', country: 'ZZC', lives: 3, countries: 1 },
    ])
  })

  it('is not handed over when somebody comes or goes, or is challenged: no card changes', async () => {
    const world = await annaAndBas()
    await challenged(world, ANNA, 'BBB')
    leave(world, 'bas')
    expect(world.host.summaries).toHaveLength(1)
  })

  it('is handed over when a battle between two players changes who holds a country', async () => {
    const world = await annaAndBas()
    const challenge = await challenged(world, ANNA, 'BBB')
    await defend(world, 'bas', challenge.id)
    world.session.report('BCDF', {
      kind: 'over',
      round: 0,
      winner: 'cross',
      gameId: 'game000000000001',
    })
    expect(world.host.summaries).toHaveLength(2)
    expect(world.host.summaries[1]?.summary).toMatchObject({
      status: 'going',
      players: [{ countries: 2 }, { countries: 0 }, { countries: 1 }],
      owners: { BBB: { kind: 'player', id: '1' } },
    })
  })
})

describe('squires in a shared world', () => {
  it('sends every socket the new name, whoever named it', async () => {
    const world = await annaAndBas()
    const { host, session } = world
    await join(world, 'look', STRANGER)
    expect(host.lastState('bas').world.squires).toEqual([])
    // Anna holds BBB, which she took from nobody here: make it hers by hand, as a won battle would.
    const data = host.data
    if (data === null) throw new Error('no world')
    host.data = {
      ...data,
      world: { ...data.world, owners: { ...data.world.owners, DDD: { kind: 'player', id: '1' } } },
    }
    const named = await session.nameSquire(ANNA, 'DDD')
    expect(named.ok).toBe(true)
    for (const socket of ['anna', 'bas', 'look']) {
      expect(host.lastState(socket).world.squires).toEqual(['DDD'])
    }
    // Bas cannot name Anna's country, and the refusal changes nothing for anybody.
    expect(await session.nameSquire(BAS, 'AAA')).toEqual({ ok: false, error: 'not-yours' })
    expect(host.lastState('bas').world.squires).toEqual(['DDD'])
  })

  it('refuses a helper against the country of a player, and lets the bot stand in alone', async () => {
    const world = await annaAndBas()
    const { host, session } = world
    expect(await session.attack(ANNA, 'BBB', 'AAA')).toEqual({ ok: false, error: 'helper' })
    expect(host.data?.world.fights).toEqual([])
    const begun = await session.attack(ANNA, 'BBB', null)
    if (!begun.ok) throw new Error(begun.error)
    const answer = attackAnswerSchema.parse(begun.answer)
    if (!('challenge' in answer)) throw new Error('no challenge')
    host.time = answer.challenge.until
    session.wake()
    const attack = host.lastState('anna').attack
    expect(attack).toMatchObject({ country: 'BBB', defender: { country: 'BBB' } })
    expect(attack).not.toHaveProperty('helpers')
    expect(host.data?.world.fights[0]).not.toHaveProperty('helpers')
  })

  it('sends the open attack over the socket as it was answered, with both helpers', async () => {
    const world = await annaAndBas()
    const { host, session } = world
    const data = host.data
    if (data === null) throw new Error('no world')
    // By hand, as won battles would have it: Anna holds DDD, her squire, and the bot country BBB
    // holds CCC, which makes CCC its squire.
    host.data = {
      ...data,
      world: {
        ...data.world,
        owners: {
          ...data.world.owners,
          BBB: { kind: 'bot', country: 'BBB' },
          CCC: { kind: 'bot', country: 'BBB' },
          DDD: { kind: 'player', id: '1' },
        },
        squires: ['DDD'],
      },
    }
    const begun = await session.attack(ANNA, 'BBB', 'DDD')
    if (!begun.ok) throw new Error(begun.error)
    const answer = attackSchema.parse(begun.answer)
    expect(answer.helpers).toMatchObject({
      attacker: { country: 'DDD' },
      defender: { country: 'CCC' },
    })
    expect(host.lastState('anna').attack).toStrictEqual(answer)
    // The same after loading the page again, on a new socket.
    await join(world, 'again', ANNA)
    expect(host.lastState('again').attack).toStrictEqual(answer)
    // Bas is not attacking: nothing of it is his.
    expect(host.lastState('bas')).not.toHaveProperty('attack')
  })
})
